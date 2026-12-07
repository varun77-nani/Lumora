import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { publicSearchFilter, searchSchema } from "../src/modules/internships/search.js";

test("search validates and combines filters, escaping literal input", () => {
  const input = searchSchema.parse({
    q: "engineer", search: "C++", domain: "Software", location: "New (York)",
    mode: "hybrid", durationMonths: "6", minimumStipend: "0", skill: "C++",
    page: "3", limit: "20", sort: "stipend",
  });
  const now = new Date("2026-01-01T00:00:00Z");
  assert.deepEqual(publicSearchFilter(input, now), {
    status: "published", deadline: { $gt: now },
    $text: { $search: "engineer" },
    $expr: { $regexMatch: {
      input: { $concat: [
        { $ifNull: ["$title", ""] }, " ", { $ifNull: ["$domain", ""] }, " ",
        { $ifNull: ["$description", ""] }, " ",
        { $reduce: { input: { $ifNull: ["$requiredSkills", []] }, initialValue: "",
          in: { $concat: ["$$value", { $cond: [{ $eq: ["$$value", ""] }, "", " "] }, "$$this"] } } },
      ] },
      regex: "C\\+\\+", options: "i",
    } },
    domain: "Software", location: { $regex: "New \\(York\\)", $options: "i" },
    mode: "hybrid", durationMonths: 6, stipendAmount: { $gte: 0 },
    requiredSkills: { $regex: "C\\+\\+", $options: "i" },
  });
});

test("search rejects invalid pagination, durations, stipends and sorts", () => {
  for (const query of [
    { page: "0" }, { limit: "101" }, { durationMonths: "37" },
    { durationMonths: "1.5" }, { minimumStipend: "-1" },
    { minimumStipend: "NaN" }, { sort: "unknown" },
  ]) {
    assert.equal(searchSchema.safeParse(query).success, false);
  }
});

test("internship education requirements are optional and validated", async () => {
  const { createInternshipSchema } = await import("@lumora/shared-validation");
  const listing = {
    title: "Developer", domain: "Software", description: "Software internship description",
    deadline: "2099-01-01",
  };
  assert.equal(createInternshipSchema.safeParse(listing).success, true);
  assert.equal(createInternshipSchema.safeParse({
    ...listing, eligibility: { degrees: ["B.Tech"], branches: ["Computing"], minCGPA: 8 },
  }).success, true);
  assert.equal(createInternshipSchema.safeParse({
    ...listing, eligibility: { minCGPA: 11 },
  }).success, false);
});

test("listing applies the same filters to results and count before paging and sorting", async () => {
  process.env.LUMORA_MONGO_URI = "mongodb://localhost/test";
  process.env.LUMORA_JWT_ACCESS_SECRET = "a".repeat(32);
  process.env.LUMORA_JWT_REFRESH_SECRET = "b".repeat(32);
  const { Internship } = await import("../src/modules/internships/model.js");
  const { listPublic } = await import("../src/modules/internships/service.js");
  const originalFind = Internship.find;
  const originalCount = Internship.countDocuments;
  let findFilter: unknown;
  let countFilter: unknown;
  const calls: unknown[] = [];
  try {
    Internship.find = ((filter: unknown) => {
      findFilter = filter;
      const chain = {
        sort(value: unknown) { calls.push(["sort", value]); return chain; },
        skip(value: unknown) { calls.push(["skip", value]); return chain; },
        limit(value: unknown) { calls.push(["limit", value]); return chain; },
        lean() { return Promise.resolve([{ title: "Match after first 100" }]); },
      };
      return chain;
    }) as typeof Internship.find;
    Internship.countDocuments = ((filter: unknown) => {
      countFilter = filter;
      return Promise.resolve(101);
    }) as typeof Internship.countDocuments;
    const result = await listPublic(searchSchema.parse({
      skill: "React", durationMonths: "6", minimumStipend: "5000",
      page: "6", limit: "20", sort: "stipend",
    }));
    assert.deepEqual(findFilter, countFilter);
    assert.deepEqual(calls, [
      ["sort", { stipendAmount: -1, createdAt: -1, _id: -1 }],
      ["skip", 100], ["limit", 20],
    ]);
    assert.equal(result.items[0]?.title, "Match after first 100");
    assert.equal(result.meta.total, 101);
  } finally {
    Internship.find = originalFind;
    Internship.countDocuments = originalCount;
  }
});

test("editing clears optional amounts and deletion still enforces ownership and applications", async () => {
  process.env.LUMORA_MONGO_URI = "mongodb://localhost/test";
  process.env.LUMORA_JWT_ACCESS_SECRET = "a".repeat(32);
  process.env.LUMORA_JWT_REFRESH_SECRET = "b".repeat(32);
  const { Internship } = await import("../src/modules/internships/model.js");
  const { CompanyProfile } = await import("../src/modules/companies/model.js");
  const { Application } = await import("../src/modules/applications/model.js");
  const { update, remove } = await import("../src/modules/internships/service.js");
  const originalCompany = CompanyProfile.findOne;
  const originalFind = Internship.findById;
  const originalExists = Application.exists;
  let deleted = false;
  const listing = {
    _id: "listing", companyId: "owner", durationMonths: 6 as number | undefined,
    stipendAmount: 100 as number | undefined,
    async save() {},
    async deleteOne() { deleted = true; },
  };
  try {
    CompanyProfile.findOne = (() => ({
      select: () => ({ lean: async () => ({ _id: "owner" }) }),
    })) as typeof CompanyProfile.findOne;
    Internship.findById = (() => Promise.resolve(listing)) as typeof Internship.findById;
    Application.exists = (() => Promise.resolve({ _id: "application" })) as typeof Application.exists;
    await update("user", "listing", { durationMonths: null, stipendAmount: null });
    assert.equal(listing.durationMonths, undefined);
    assert.equal(listing.stipendAmount, undefined);
    await assert.rejects(remove("user", "listing"), /with applications cannot be deleted/);
    assert.equal(deleted, false);
    listing.companyId = "other";
    await assert.rejects(remove("user", "listing"), /do not own/);
    assert.equal(deleted, false);
    listing.companyId = "owner";
    Application.exists = (() => Promise.resolve(null)) as typeof Application.exists;
    await remove("user", "listing");
    assert.equal(deleted, true);
  } finally {
    CompanyProfile.findOne = originalCompany;
    Internship.findById = originalFind;
    Application.exists = originalExists;
  }
});

test("recommendations and skill gaps include parsed resume skills without duplicating profile skills", async (t) => {
  process.env.LUMORA_MONGO_URI = "mongodb://localhost/test";
  process.env.LUMORA_JWT_ACCESS_SECRET = "a".repeat(32);
  process.env.LUMORA_JWT_REFRESH_SECRET = "b".repeat(32);
  const { Internship } = await import("../src/modules/internships/model.js");
  const { StudentProfile } = await import("../src/modules/students/model.js");
  const { CompanyProfile } = await import("../src/modules/companies/model.js");
  const { Application } = await import("../src/modules/applications/model.js");
  const { aiClient } = await import("../src/integrations/aiClient.js");
  const { recommendedForStudent, skillGapForStudent } = await import("../src/modules/internships/service.js");

  const profile = {
    degree: "B.Tech",
    skills: [{ name: "TypeScript", level: "advanced" }],
    resumeParsed: { skills: ["TypeScript", "React", "Incorrect"], education: [{ degree: "B.Tech" }] },
    ignoredResumeSkills: ["Incorrect"],
  };
  const internship = {
    _id: "internship-id",
    companyId: "company-id",
    requiredSkills: ["React"],
  };
  t.mock.method(Application, "find", (() => ({
    select: () => ({ lean: async () => [{ internshipId: "already-applied" }] }),
  })) as never);
  t.mock.method(CompanyProfile, "find", (() => ({
    select: () => ({ lean: async () => [{ _id: "company-id", companyName: "Example" }] }),
  })) as never);
  t.mock.method(StudentProfile, "findOne", (() => {
    const query = {
      select: () => query,
      lean: async () => profile,
    };
    return query;
  }) as never);
  t.mock.method(Internship, "find", (() => {
    const chain = {
      sort: () => chain,
      limit: () => chain,
      lean: async () => [internship, { ...internship, _id: "already-applied" }],
    };
    return chain;
  }) as never);
  t.mock.method(Internship, "findOne", (() => ({
    lean: async () => internship,
  })) as never);
  const match = t.mock.method(aiClient, "match", async (student, internships) => {
    assert.equal(Reflect.get(student, "degree"), "B.Tech");
    assert.deepEqual(Reflect.get(Reflect.get(student, "resumeParsed"), "education"), [{ degree: "B.Tech" }]);
    assert.deepEqual(student.skills, [
      { name: "TypeScript", level: "advanced" },
      { name: "React", level: "intermediate" },
    ]);
    assert.deepEqual(internships, [internship]);
    return [{
      internship_id: "internship-id",
      score: 100,
      matched_skills: ["React"],
      missing_skills: [],
      rationale: "match",
    }];
  });

  const skillGap = t.mock.method(aiClient, "skillGap", async (studentSkills) => {
    assert.deepEqual(studentSkills, ["TypeScript", "React"]);
    return { gaps: [], coverage_pct: 100 };
  });

  const recommendations = await recommendedForStudent("student-id");
  assert.equal(recommendations.length, 1);
  assert.equal(recommendations[0]?.companyName, "Example");
  assert.equal(match.mock.callCount(), 1);
  assert.equal((await skillGapForStudent("student-id", "internship-id")).coverage_pct, 100);
  assert.equal(skillGap.mock.callCount(), 1);
});

test("recommendations batch all available listings, respect resume exclusions and reject invalid results", async (t) => {
    process.env.LUMORA_MONGO_URI = "mongodb://localhost/test";
    process.env.LUMORA_JWT_ACCESS_SECRET = "a".repeat(32);
    process.env.LUMORA_JWT_REFRESH_SECRET = "b".repeat(32);
    const { Internship } = await import("../src/modules/internships/model.js");
    const { StudentProfile } = await import("../src/modules/students/model.js");
    const { CompanyProfile } = await import("../src/modules/companies/model.js");
    const { Application } = await import("../src/modules/applications/model.js");
    const { aiClient } = await import("../src/integrations/aiClient.js");
    const { recommendedForStudent } = await import("../src/modules/internships/service.js");
    const profile = {
      resumeAnalysisStatus: "completed", skills: [{ name: "NodeJS", level: "advanced" }],
      ignoredResumeSkills: ["React.js", "node.js"], resumeParsed: {
        skills: ["react", "node.js", "Python"], interests: ["Climate"],
      },
    };
    const listings = Array.from({ length: 101 }, (_, i) => ({ _id: String(i), companyId: "company" }));
    t.mock.method(StudentProfile, "findOne", ((filter: unknown) => {
      assert.deepEqual(filter, { userId: "owner" });
      return { lean: async () => profile };
    }) as never);
    t.mock.method(Internship, "find", (() => ({
      sort: () => ({ lean: async () => listings }),
    })) as never);
    t.mock.method(Application, "find", (() => ({ select: () => ({ lean: async () => [] }) })) as never);
    t.mock.method(CompanyProfile, "find", (() => ({ select: () => ({ lean: async () => [] }) })) as never);
    let response: "valid" | "invalid" | "omitted" = "valid";
    const match = t.mock.method(aiClient, "match", async (student, batch) => {
      const skills = Reflect.get(student, "skills");
      if (profile.resumeAnalysisStatus === "completed") {
        assert.deepEqual(skills, [{ name: "NodeJS", level: "advanced" }, { name: "Python", level: "intermediate" }]);
        assert.deepEqual(Reflect.get(student, "interests"), ["Climate"]);
      } else {
        assert.deepEqual(skills, [{ name: "NodeJS", level: "advanced" }]);
      }
      if (response === "invalid") return [{ internship_id: "unexpected", score: 0, matched_skills: [], missing_skills: [], rationale: "" }];
      if (response === "omitted") return [];
      return batch.map((item) => ({
        internship_id: String(Reflect.get(item, "_id")), score: 50, matched_skills: [], missing_skills: [], rationale: "",
      }));
    });
    assert.equal((await recommendedForStudent("owner")).length, 101);
    assert.equal(match.mock.callCount(), 2);
    profile.resumeAnalysisStatus = "failed";
    assert.equal((await recommendedForStudent("owner")).length, 101);
    response = "invalid";
    await assert.rejects(recommendedForStudent("owner"), /inconsistent internship results/);
    response = "omitted";
    await assert.rejects(recommendedForStudent("owner"), /omitted an unrestricted internship/);
});

test("recommendation route uses the authenticated student and rejects other roles", async (t) => {
  process.env.LUMORA_MONGO_URI = "mongodb://localhost/test";
  process.env.LUMORA_JWT_ACCESS_SECRET = "a".repeat(32);
  process.env.LUMORA_JWT_REFRESH_SECRET = "b".repeat(32);
  const [{ default: express }, { default: jwt }, { createServer }, { internshipRouter }, { errorHandler },
    { User }, { StudentProfile }, { Internship }, { CompanyProfile }, { Application }, { aiClient }] = await Promise.all([
    import("express"), import("jsonwebtoken"), import("node:http"), import("../src/modules/internships/routes.js"),
    import("../src/middleware/error.js"), import("../src/modules/users/model.js"), import("../src/modules/students/model.js"),
    import("../src/modules/internships/model.js"), import("../src/modules/companies/model.js"),
    import("../src/modules/applications/model.js"), import("../src/integrations/aiClient.js"),
  ]);
  const first = "000000000000000000000001";
  const second = "000000000000000000000002";
  t.mock.method(User, "findById", ((id: string) => ({
    select: () => ({ lean: async () => ({
      _id: id, email: "student@example.test", role: "student", roles: ["student", "company"], status: "active",
    }) }),
  })) as never);
  t.mock.method(StudentProfile, "findOne", ((filter: { userId: string }) => ({
    lean: async () => ({ skills: [{ name: filter.userId === first ? "Python" : "React", level: "intermediate" }] }),
  })) as never);
  t.mock.method(Internship, "find", (() => ({
    sort: () => ({ lean: async () => [{ _id: "role", companyId: "company" }] }),
  })) as never);
  t.mock.method(Application, "find", (() => ({ select: () => ({ lean: async () => [] }) })) as never);
  t.mock.method(CompanyProfile, "find", (() => ({ select: () => ({ lean: async () => [] }) })) as never);
  t.mock.method(aiClient, "match", async (student) => [{
    internship_id: "role", score: 100, matched_skills: [student.skills[0].name], missing_skills: [], rationale: "match",
  }]);
  const app = express();
  app.use(internshipRouter);
  app.use(errorHandler);
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/recommended?userId=${second}`;
  const token = (id: string, role: string) => jwt.sign({ role }, process.env.LUMORA_JWT_ACCESS_SECRET!, { subject: id });
  const request = (id: string, role: string) => fetch(url, { headers: { authorization: `Bearer ${token(id, role)}` } });
  const one = await request(first, "student");
  assert.equal(one.status, 200);
  assert.match(one.headers.get("cache-control") ?? "", /no-store/);
  assert.deepEqual((await one.json() as { data: { match: { matched_skills: string[] } }[] }).data[0]?.match.matched_skills, ["Python"]);
  const two = await request(second, "student");
  assert.deepEqual((await two.json() as { data: { match: { matched_skills: string[] } }[] }).data[0]?.match.matched_skills, ["React"]);
  assert.equal((await request(first, "company")).status, 403);
  assert.equal((await fetch(url)).status, 401);
});

test("MongoDB filters the entire result set before pagination", { skip: !process.env.LUMORA_TEST_MONGO_URI }, async () => {
  const { default: mongoose } = await import("mongoose");
  const { Internship } = await import("../src/modules/internships/model.js");
  const { listPublic } = await import("../src/modules/internships/service.js");
  const dbName = `lumora_internship_test_${randomUUID().replace(/-/g, "")}`;
  await mongoose.connect(process.env.LUMORA_TEST_MONGO_URI!, { dbName });
  try {
    const companyId = new mongoose.Types.ObjectId();
    const common = {
      companyId, status: "published", mode: "hybrid", deadline: new Date("2099-01-01"),
      durationMonths: 6, stipendAmount: 12000, location: "New York",
    };
    await Internship.insertMany([
      ...Array.from({ length: 100 }, (_, index) => ({
        ...common, title: `Listing ${index}`, domain: "Other", description: "Other description",
        requiredSkills: ["Java"], createdAt: new Date("2025-01-01"),
      })),
      { ...common, title: "Hidden", domain: "Engineering", description: "Node.js developer",
        requiredSkills: ["C++"], createdAt: new Date("2020-01-01") },
    ]);
    const lastPage = await listPublic(searchSchema.parse({ page: 6, limit: 20 }));
    assert.equal(lastPage.meta.total, 101);
    assert.equal(lastPage.items[0]?.title, "Hidden");
    const filtered = await listPublic(searchSchema.parse({
      search: "engineering node.js", domain: "Engineering", location: "york",
      skill: "C++", durationMonths: 6, minimumStipend: 10000,
    }));
    assert.equal(filtered.meta.total, 1);
    assert.equal(filtered.items[0]?.title, "Hidden");
    const nonmatch = await listPublic(searchSchema.parse({ skill: "C++", minimumStipend: 13000 }));
    assert.equal(nonmatch.meta.total, 0);
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

test("real MongoDB listings and AI service update recommendations when skills change", {
  skip: !process.env.LUMORA_TEST_MONGO_URI || !process.env.LUMORA_TEST_AI_INTEGRATION,
}, async () => {
  const { default: mongoose } = await import("mongoose");
  const { StudentProfile } = await import("../src/modules/students/model.js");
  const { CompanyProfile } = await import("../src/modules/companies/model.js");
  const { Internship } = await import("../src/modules/internships/model.js");
  const { Application } = await import("../src/modules/applications/model.js");
  const { recommendedForStudent, skillGapForStudent, update } = await import("../src/modules/internships/service.js");
  const dbName = `lumora_matching_test_${randomUUID().replace(/-/g, "")}`;
  await mongoose.connect(process.env.LUMORA_TEST_MONGO_URI!, { dbName });
  try {
    const userId = new mongoose.Types.ObjectId();
    const companyUserId = new mongoose.Types.ObjectId();
    const company = await CompanyProfile.create({ userId: companyUserId, companyName: "Test company" });
    const profile = await StudentProfile.create({ userId, skills: [{ name: "React", level: "intermediate" }] });
    const common = {
      companyId: company._id, domain: "Web", description: "Web development",
      mode: "remote", deadline: new Date("2099-01-01"), status: "published",
    };
    const open = await Internship.create({ ...common, title: "Open role", requiredSkills: ["React", "Docker"] });
    const applied = await Internship.create({ ...common, title: "Applied role", requiredSkills: ["React"] });
    await Application.create({ studentId: userId, internshipId: applied._id });
    const before = await recommendedForStudent(String(userId));
    assert.equal(before.length, 1);
    assert.equal(String(before[0]?.internship._id), String(open._id));
    assert.equal(before[0]?.companyName, "Test company");
    assert.equal(before[0]?.match?.score, 50);
    assert.equal((await skillGapForStudent(String(userId), String(open._id))).gaps[0]?.name, "docker");
    profile.skills.push({ name: "Docker", level: "intermediate" });
    await profile.save();
    const after = await recommendedForStudent(String(userId));
    assert.equal(after[0]?.match?.score, 100);
    assert.deepEqual(after[0]?.match?.missing_skills, []);
    open.eligibility = { degrees: ["B.Tech"], branches: [], minCGPA: 7 };
    await open.save();
    profile.degree = "B.Sc";
    profile.cgpa = 8;
    await profile.save();
    const educationMismatch = await recommendedForStudent(String(userId));
    assert.equal(educationMismatch.length, 0);
    profile.degree = "B.Tech";
    await profile.save();
    const educationMatch = await recommendedForStudent(String(userId));
    assert.equal(educationMatch[0]?.match?.score, 100);
    assert.match(educationMatch[0]?.match?.rationale ?? "", /profile degree matches/);
    await update(String(companyUserId), String(open._id), { eligibility: { degrees: [], branches: [] } });
    const cleared = await Internship.findById(open._id).lean();
    assert.deepEqual(cleared?.eligibility?.degrees, []);
    assert.equal(cleared?.eligibility?.minCGPA, undefined);
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
