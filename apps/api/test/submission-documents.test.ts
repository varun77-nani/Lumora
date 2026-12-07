import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { v2 as cloudinary } from "cloudinary";
import { Queue } from "bullmq";

process.env.LUMORA_MONGO_URI = "mongodb://localhost:27017/lumora-test";
process.env.LUMORA_JWT_ACCESS_SECRET = "a".repeat(32);
process.env.LUMORA_JWT_REFRESH_SECRET = "b".repeat(32);
process.env.LUMORA_CLOUDINARY_URL = "cloudinary://fake:fake@example";

const { submissionRouter } = await import("../src/modules/submissions/routes.js");
const { Submission } = await import("../src/modules/submissions/model.js");
const { Task } = await import("../src/modules/tasks/model.js");
const { Allocation } = await import("../src/modules/allocations/model.js");
const { User } = await import("../src/modules/users/model.js");
const { closeNotificationQueue } = await import("../src/jobs/notifications.js");
const { redis } = await import("../src/config/redis.js");

const student = "000000000000000000000001";
const mentor = "000000000000000000000002";
const outsider = "000000000000000000000003";
const taskId = "000000000000000000000004";
const submissionId = "000000000000000000000005";
const token = (id: string, role: string) => jwt.sign({ sub: id, role }, "a".repeat(32));

test("submission attachments are validated, persisted privately, and restricted to their student and task mentor", async (t) => {
  const app = express();
  app.use(express.json(), submissionRouter);
  app.use((err: { status?: number; message: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(err.status ?? 500).json({ success: false, message: err.message });
  });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test server address");
  const base = `http://127.0.0.1:${address.port}`;

  t.mock.method(User, "findById", ((id: string) => ({
    select: () => ({ lean: async () => ({
      _id: id, role: id === student ? "student" : "mentor",
      roles: id === outsider ? ["student", "mentor"] : [id === student ? "student" : "mentor"],
      status: "active", twoFactorEnabled: true,
    }) }),
  })) as never);
  t.mock.method(Task, "findById", (() => ({
    select: () => ({ lean: async () => ({ allocationId: "allocation", status: "assigned", title: "Work", mentorId: mentor }) }),
  })) as never);
  t.mock.method(Allocation, "findOne", ((query: { studentId: string }) => ({
    select: async () => query.studentId === student ? { _id: "allocation" } : null,
  })) as never);
  t.mock.method(Task, "updateOne", (async () => ({})) as never);
  t.mock.method(Queue.prototype, "add", (async () => ({})) as never);
  let saved: Record<string, unknown> | undefined;
  const create = t.mock.method(Submission, "create", (async (data: Record<string, unknown>) => {
    saved = data;
    return { _id: data._id, toObject: () => ({ ...data }) };
  }) as never);
  let uploads = 0;
  t.mock.method(cloudinary.uploader, "upload_stream", ((_options: unknown, callback: (error: null, result: unknown) => void) => ({
    end: () => { uploads++; callback(null, { public_id: "private/id", secure_url: "private-url" }); },
  })) as never);
  t.mock.method(cloudinary.utils, "private_download_url", (() => "https://example.test/signed") as never);
  t.mock.method(Submission, "findById", (() => ({
    select: () => ({ lean: async () => saved ? { ...saved, studentId: student, taskId } : null }),
  })) as never);
  t.mock.method(Task, "exists", (async (query: { mentorId: string }) => query.mentorId === mentor ? { _id: taskId } : null) as never);

  async function submit(content: string, mime: string, name = "work.pdf") {
    const form = new FormData();
    form.append("repoUrl", "https://example.test/repo");
    form.append("file", new Blob([content], { type: mime }), name);
    return fetch(`${base}/task/${taskId}`, {
      method: "POST", headers: { Authorization: `Bearer ${token(student, "student")}` }, body: form,
    });
  }
  const invalid = await submit("not a pdf", "application/pdf");
  assert.equal(invalid.status, 422);
  assert.equal(uploads, 0);

  const tooLarge = new FormData();
  tooLarge.append("file", new Blob([new Uint8Array(10 * 1024 * 1024 + 1)], { type: "application/pdf" }), "large.pdf");
  const oversized = await fetch(`${base}/task/${taskId}`, {
    method: "POST", headers: { Authorization: `Bearer ${token(student, "student")}` }, body: tooLarge,
  });
  assert.equal(oversized.status, 413);
  assert.equal(uploads, 0);

  const unauthorizedForm = new FormData();
  unauthorizedForm.append("file", new Blob(["%PDF-test"], { type: "application/pdf" }), "work.pdf");
  const unauthorized = await fetch(`${base}/task/${taskId}`, {
    method: "POST", headers: { Authorization: `Bearer ${token(outsider, "student")}` }, body: unauthorizedForm,
  });
  assert.equal(unauthorized.status, 403);
  assert.equal(uploads, 0);

  const valid = await submit("%PDF-test", "application/pdf", "../work.pdf");
  assert.equal(valid.status, 201);
  const body = await valid.json() as { data: Record<string, unknown> };
  assert.equal(body.data.attachmentPublicId, undefined);
  assert.equal((body.data.attachment as { originalName: string }).originalName, "work.pdf");
  assert.equal(body.data.repoUrl, "https://example.test/repo");
  assert.equal(uploads, 1);
  assert.equal(create.mock.callCount(), 1);

  async function download(id: string, role: string) {
    return fetch(`${base}/${submissionId}/attachment/download`, {
      headers: { Authorization: `Bearer ${token(id, role)}` },
    });
  }
  assert.equal((await download(student, "student")).status, 200);
  assert.equal((await download(mentor, "mentor")).status, 200);
  assert.equal((await download(outsider, "mentor")).status, 403);
  assert.equal((await download(outsider, "student")).status, 403);
  assert.equal((await fetch(`${base}/${submissionId}/attachment/download`)).status, 401);

  const legacy = await fetch(`${base}/task/${taskId}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token(student, "student")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ notes: "Text-only work" }),
  });
  assert.equal(legacy.status, 201);
  assert.equal(uploads, 1);
  assert.equal((await legacy.json() as { data: { notes: string } }).data.notes, "Text-only work");

  saved = { studentId: student, taskId };
  assert.equal((await download(student, "student")).status, 404);
});

test("failed persistence removes the private upload; oversized uploads are rejected", async (t) => {
  const { create } = await import("../src/modules/submissions/service.js");
  t.mock.method(Task, "findById", (() => ({
    select: () => ({ lean: async () => ({ allocationId: "allocation", status: "assigned" }) }),
  })) as never);
  t.mock.method(Allocation, "findOne", (() => ({ select: async () => ({}) })) as never);
  t.mock.method(Submission, "create", (async () => { throw new Error("database failed"); }) as never);
  t.mock.method(cloudinary.uploader, "upload_stream", ((_options: unknown, callback: (error: null, result: unknown) => void) => ({
    end: () => callback(null, { public_id: "private/id", secure_url: "private-url" }),
  })) as never);
  const destroy = t.mock.method(cloudinary.uploader, "destroy", (async () => ({ result: "ok" })) as never);
  const file = {
    originalname: "work.pdf", mimetype: "application/pdf", size: 9, buffer: Buffer.from("%PDF-test"),
  } as Express.Multer.File;
  await assert.rejects(create(student, taskId, {}, file), /database failed/);
  assert.equal(destroy.mock.callCount(), 1);
  assert.equal(destroy.mock.calls[0].arguments[0], "private/id");
  await assert.rejects(create(student, taskId, {}, { ...file, size: 10 * 1024 * 1024 + 1 }), /10 MB/);
});

test("DOCX attachments must match the private document signature checks", async () => {
  const { assertPdf, assertPdfOrDocx } = await import("../src/utils/privateFileValidation.js");
  const file = {
    originalname: "work.docx",
    mimetype: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: Buffer.concat([Buffer.from([0x50, 0x4b]), Buffer.from("word/document.xml")]),
  } as Express.Multer.File;
  assert.doesNotThrow(() => assertPdfOrDocx(file));
  assert.throws(() => assertPdfOrDocx({ ...file, buffer: Buffer.from("not docx") }), /valid PDF or DOCX/);
  assert.throws(() => assertPdf(file), /valid PDF file/);
  assert.throws(() => assertPdfOrDocx({ ...file, originalname: "work.pdf" }), /valid PDF or DOCX/);
});

test.after(async () => {
  await closeNotificationQueue().catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 100));
  if (redis.status === "ready" || redis.status === "connecting") {
    await redis.quit().catch(() => redis.disconnect());
  } else if (redis.status !== "wait" && redis.status !== "end") {
    redis.disconnect();
  }
});
