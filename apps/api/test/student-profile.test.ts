import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";

process.env.LUMORA_MONGO_URI = "mongodb://localhost:27017/lumora-test";
process.env.LUMORA_JWT_ACCESS_SECRET = "a".repeat(32);
process.env.LUMORA_JWT_REFRESH_SECRET = "b".repeat(32);

const { studentRouter } = await import("../src/modules/students/routes.js");
const { StudentProfile } = await import("../src/modules/students/model.js");
const { User } = await import("../src/modules/users/model.js");
const userId = "000000000000000000000001";

test("profile updates persist editable fields, preserve resume, and enforce access and validation", async (t) => {
  const stored: Record<string, unknown> = {
    userId, college: "Old college", skills: [{ name: "JS", level: "advanced" }],
    resumeDocumentId: "000000000000000000000002", resumeParsed: { skills: ["JS"] },
  };
  t.mock.method(User, "findById", (() => ({
    select: () => ({ lean: async () => ({
      _id: userId, email: "student@example.com", role: "student",
      roles: ["student", "company"], status: "active", twoFactorEnabled: true,
    }) }),
  })) as never);
  t.mock.method(StudentProfile, "findOne", (() => ({ lean: async () => ({ ...stored }) })) as never);
  const update = t.mock.method(StudentProfile, "findOneAndUpdate", ((filter: unknown, change: { $set: Record<string, unknown> }) => ({
    lean: async () => {
      assert.deepEqual(filter, { userId });
      Object.assign(stored, change.$set);
      return { ...stored };
    },
  })) as never);
  const app = express();
  app.use(express.json(), studentRouter);
  app.use((err: { status?: number; message: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(err.status ?? 500).json({ message: err.message });
  });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/me`;
  const token = (role: string) => jwt.sign({ role }, process.env.LUMORA_JWT_ACCESS_SECRET!, { subject: userId });
  const request = (method: string, body?: unknown, role = "student") => fetch(url, {
    method, headers: { authorization: `Bearer ${token(role)}`, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = {
    phone: "123", location: "Pune", bio: "Student", college: "College", degree: "BS",
    branch: "CS", graduationYear: 2028, cgpa: 8.5,
    skills: [{ name: "JS", level: "advanced" }, "TypeScript"], interests: ["Web"],
    preferredModes: ["remote", "hybrid"], preferredLocations: ["Pune"],
    ignoredResumeSkills: ["Incorrect"],
    experience: [{ company: "Example", role: "Developer", startMonth: "2025-01", endMonth: "2025-06", summary: "Built apps" }],
    certifications: [{ name: "Cloud", issuer: "Example", issueMonth: "2025-05", credentialUrl: "https://example.com/cert" }],
    resumeDocumentId: "attacker-controlled",
  };
  assert.equal((await request("PUT", payload)).status, 200);
  const response = await (await request("GET")).json() as { data: typeof stored };
  assert.equal(response.data.college, "College");
  assert.deepEqual(response.data.experience, payload.experience);
  assert.deepEqual(response.data.certifications, payload.certifications);
  assert.deepEqual(response.data.skills, [{ name: "JS", level: "advanced" }, { name: "TypeScript", level: "intermediate" }]);
  assert.deepEqual(response.data.preferredModes, ["remote", "hybrid"]);
  assert.deepEqual(response.data.ignoredResumeSkills, ["Incorrect"]);
  assert.equal(response.data.resumeDocumentId, "000000000000000000000002");
  assert.equal((await request("PUT", { cgpa: null, graduationYear: null })).status, 200);
  assert.equal(stored.cgpa, null);
  const before = update.mock.callCount();
  for (const invalid of [
    { cgpa: 11 },
    { experience: [{ company: "A", role: "B", startMonth: "2025-12", endMonth: "2025-01" }] },
    { certifications: [{ name: "Cert", credentialUrl: "javascript:alert(1)" }] },
    { skills: Array.from({ length: 101 }, () => "JS") },
    { preferredModes: ["invalid"] },
  ]) {
    const result = await request("PUT", invalid);
    assert.equal(result.status, 422);
    assert.ok((await result.json() as { message: string }).message);
  }
  assert.equal((await request("PUT", { college: "Unauthorized" }, "company")).status, 403);
  assert.equal(update.mock.callCount(), before);
});

test("the student profile model stores the new structured fields with legacy fields", async () => {
  const profile = new StudentProfile({
    userId, college: "College", skills: [{ name: "JS", level: "advanced" }],
    phone: "123", experience: [{ company: "Example", role: "Developer" }],
    certifications: [{ name: "Cloud", issuer: "Example" }],
    resumeDocumentId: "000000000000000000000002",
  });
  await profile.validate();
  const saved = profile.toObject();
  assert.equal(saved.experience[0].role, "Developer");
  assert.equal(saved.certifications[0].issuer, "Example");
  assert.equal(saved.skills[0].level, "advanced");
  assert.equal(String(saved.resumeDocumentId), "000000000000000000000002");
});

test("retry is student-only and targets only the current student's failed resume", async (t) => {
  t.mock.method(User, "findById", (() => ({
    select: () => ({ lean: async () => ({
      _id: userId, email: "student@example.com", role: "student",
      roles: ["student", "company"], status: "active",
    }) }),
  })) as never);
  const update = t.mock.method(StudentProfile, "findOneAndUpdate", ((filter: unknown) => ({
    select: async () => {
      assert.deepEqual(filter, {
        userId, resumeAnalysisStatus: "failed", resumeDocumentId: { $exists: true, $ne: null },
      });
      return null;
    },
  })) as never);
  const app = express();
  app.use(studentRouter);
  app.use((err: { status?: number; message: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(err.status ?? 500).json({ message: err.message });
  });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/me/resume-analysis/retry`;
  const token = (role: string) => jwt.sign({ role }, process.env.LUMORA_JWT_ACCESS_SECRET!, { subject: userId });
  assert.equal((await fetch(url, { method: "POST" })).status, 401);
  assert.equal((await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token("company")}` } })).status, 403);
  assert.equal((await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token("student")}` } })).status, 409);
  assert.equal(update.mock.callCount(), 1);
});
