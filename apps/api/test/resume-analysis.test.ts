import assert from "node:assert/strict";
import test from "node:test";

process.env.LUMORA_MONGO_URI = "mongodb://localhost/test";
process.env.LUMORA_JWT_ACCESS_SECRET = "a".repeat(32);
process.env.LUMORA_JWT_REFRESH_SECRET = "b".repeat(32);
process.env.LUMORA_CLOUDINARY_URL = "cloudinary://fake:fake@example";

const { processResume } = await import("../src/jobs/aiReindex.js");
const { StudentProfile } = await import("../src/modules/students/model.js");
const { Document } = await import("../src/modules/documents/model.js");
const { aiClient } = await import("../src/integrations/aiClient.js");
const job = { data: { documentId: "document-id", studentId: "student-id" }, opts: { attempts: 3 }, attemptsMade: 0 };

test("analysis stores validated output only for the current owner's resume", async (t) => {
  const updates: Array<{ filter: unknown; update: unknown }> = [];
  t.mock.method(StudentProfile, "findOneAndUpdate", ((filter: unknown) => ({
    select: async () => {
      assert.deepEqual(filter, { userId: "student-id", resumeDocumentId: "document-id", resumeAnalysisStatus: { $in: ["pending", "processing"] } });
      return { _id: "profile" };
    },
  })) as never);
  t.mock.method(Document, "findOne", ((filter: unknown) => ({
    select: async () => {
      assert.deepEqual(filter, { _id: "document-id", ownerId: "student-id", type: "resume" });
      return { _id: "document-id", publicId: "resume", originalName: "resume.pdf" };
    },
  })) as never);
  t.mock.method(StudentProfile, "updateOne", (async (filter: unknown, update: unknown) => {
    updates.push({ filter, update });
  }) as never);
  t.mock.method(aiClient, "parseResume", async () => ({
    skills: ["python"], interests: [], achievements: [], education: [], experience: [], projects: [], certifications: [],
    keywords: [], confidence: 0.1, analysis_version: "test", analysis_method: "rules", analysis_warnings: [],
  }));
  await processResume(job);
  assert.deepEqual(updates[0]?.filter, { userId: "student-id", resumeDocumentId: "document-id" });
  const update = updates[0]?.update as { $set: { resumeAnalysisStatus: string; resumeParsed: { skills: string[] } } };
  assert.equal(update.$set.resumeAnalysisStatus, "completed");
  assert.deepEqual(update.$set.resumeParsed.skills, ["python"]);
});

test("final failure marks the current resume failed; replaced resumes are skipped", async (t) => {
  let current = true;
  t.mock.method(StudentProfile, "findOneAndUpdate", (() => ({
    select: async () => current ? { _id: "profile" } : null,
  })) as never);
  t.mock.method(Document, "findOne", (() => ({
    select: async () => ({ _id: "document-id", publicId: "resume", originalName: "resume.pdf" }),
  })) as never);
  const update = t.mock.method(StudentProfile, "updateOne", (async () => {}) as never);
  const parse = t.mock.method(aiClient, "parseResume", async () => { throw new Error("unavailable"); });
  await assert.rejects(processResume(job), /unavailable/);
  assert.equal(update.mock.callCount(), 0);
  await assert.rejects(processResume({ ...job, attemptsMade: 2 }), /unavailable/);
  assert.deepEqual(update.mock.calls[0]?.arguments, [
    { userId: "student-id", resumeDocumentId: "document-id" },
    { $set: { resumeAnalysisStatus: "failed", resumeAnalysisError: "Resume analysis failed unexpectedly. Please retry." } },
  ]);
  current = false;
  await processResume(job);
  assert.equal(parse.mock.callCount(), 2);
});
