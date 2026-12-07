import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer, request } from "node:http";
import express from "express";
import jwt from "jsonwebtoken";
import { Writable } from "node:stream";

process.env.LUMORA_MONGO_URI = "mongodb://localhost:27017/lumora-test";
process.env.LUMORA_JWT_ACCESS_SECRET = "test-access-secret-with-at-least-32-characters";
process.env.LUMORA_JWT_REFRESH_SECRET = "test-refresh-secret-with-at-least-32-characters";
process.env.LUMORA_CLOUDINARY_URL = "cloudinary://test-key:test-secret@test-cloud";

const [{ privateDownloadUrl }, { sanitizeFileName }] = await Promise.all([
  import("../src/integrations/storage.js"),
  import("../src/utils/privateFileValidation.js"),
]);

test("sanitizeFileName preserves and normalizes a supported extension", () => {
  assert.equal(sanitizeFileName("My resume.DOCX", ".docx"), "My resume.docx");
  assert.equal(sanitizeFileName(`${"a".repeat(260)}.pdf`, ".pdf").slice(-4), ".pdf");
  assert.equal(sanitizeFileName("résumé.pdf", ".pdf"), "résumé.pdf");
  assert.equal(sanitizeFileName("resume\r\n.pdf", ".pdf"), "resume__.pdf");
});

test("privateDownloadUrl signs a temporary authenticated attachment", () => {
  const generatedAt = Math.floor(Date.now() / 1000);
  const fileName = "My resume.docx";
  const url = new URL(privateDownloadUrl("document-id", fileName));
  const timestamp = Number(url.searchParams.get("timestamp"));
  const expiresAt = Number(url.searchParams.get("expires_at"));

  assert.equal(url.pathname, "/v1_1/test-cloud/raw/download");
  assert.equal(url.searchParams.get("public_id"), "document-id");
  assert.equal(url.searchParams.get("format"), "docx");
  assert.equal(url.searchParams.get("type"), "authenticated");
  assert.equal(url.searchParams.get("attachment"), "true");
  assert.ok(timestamp >= generatedAt && timestamp <= generatedAt + 1);
  assert.equal(expiresAt, timestamp + 600);
  assert.ok(url.searchParams.get("signature"));

  assert.equal(url.searchParams.get("api_key"), "test-key");
});

test("privateDownloadUrl preserves a PDF attachment extension", () => {
  const url = new URL(privateDownloadUrl("document-id", "Resume.pdf"));
  assert.equal(url.searchParams.get("format"), "pdf");
  assert.equal(url.searchParams.get("attachment"), "true");
});

test("resume download selects its MIME type and remains owner-authorized", async (t) => {
  const { Document } = await import("../src/modules/documents/model.js");
  const { getDownloadUrl } = await import("../src/modules/documents/service.js");
  t.mock.method(Document, "findById", (() => ({
    select: async (fields: string) => {
      assert.ok(fields.split(" ").includes("mimeType"));
      return { ownerId: "owner", type: "resume", mimeType: "application/pdf", publicId: "document-id", originalName: "Resume.pdf" };
    },
  })) as never);
  const result = await getDownloadUrl("document-id", "owner", "student");
  assert.equal(result.mimeType, "application/pdf");
  await assert.rejects(getDownloadUrl("document-id", "other", "student"), /cannot access/);
});

test("authorized resume content is a safely named PDF and another student cannot retrieve it", async (t) => {
  const { Document } = await import("../src/modules/documents/model.js");
  const { User } = await import("../src/modules/users/model.js");
  const { documentRouter } = await import("../src/modules/documents/routes.js");
  const owner = "000000000000000000000001";
  t.mock.method(User, "findById", ((id: string) => ({
    select: () => ({ lean: async () => ({ _id: id, email: "test@example.test", role: "student", roles: ["student"], status: "active" }) }),
  })) as never);
  t.mock.method(Document, "findById", (() => ({
    select: async () => ({ ownerId: owner, type: "resume", mimeType: "application/pdf", publicId: "id.pdf", originalName: "My resume.pdf" }),
  })) as never);
  const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response("%PDF-synthetic"));
  const app = express();
  app.use(documentRouter);
  app.use((err: { status?: number; message: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => res.status(err.status ?? 500).json({ message: err.message }));
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const get = (id: string) => new Promise<{ status: number | undefined; headers: import("node:http").IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    const token = jwt.sign({ role: "student" }, process.env.LUMORA_JWT_ACCESS_SECRET!, { subject: id });
    const req = request({ host: "127.0.0.1", port: address.port, path: "/doc/content", headers: { authorization: `Bearer ${token}` } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end();
  });
  const result = await get(owner);
  assert.equal(result.status, 200);
  assert.match(result.headers["content-type"] ?? "", /^application\/pdf/);
  assert.match(result.headers["content-disposition"] ?? "", /^attachment; filename="My resume\.pdf"/);
  assert.equal(result.headers["cache-control"], "private, no-store");
  assert.equal(result.body.toString(), "%PDF-synthetic");
  assert.equal((await get("000000000000000000000002")).status, 403);
  assert.equal(fetchMock.mock.callCount(), 1);
  let redirects = 0;
  fetchMock.mock.mockImplementation(async () => ++redirects === 1
    ? new Response(null, { status: 302, headers: { location: "https://res.cloudinary.com/signed" } })
    : new Response("%PDF-synthetic"));
  assert.equal((await get(owner)).status, 200);
  assert.equal(redirects, 2);
  fetchMock.mock.mockImplementation(async () => new Response("not a PDF"));
  assert.equal((await get(owner)).status, 422);
  fetchMock.mock.mockImplementation(async () => new Response(null, { status: 302, headers: { location: "https://evil.example/secret" } }));
  assert.equal((await get(owner)).status, 502);
});

test("PDF upload validation rejects fake content and renamed documents", async () => {
  const { assertPdf } = await import("../src/utils/privateFileValidation.js");
  const file = { originalname: "resume.pdf", mimetype: "application/pdf", buffer: Buffer.from("%PDF-1.7\n") } as Express.Multer.File;
  assert.doesNotThrow(() => assertPdf(file));
  assert.throws(() => assertPdf({ ...file, buffer: Buffer.from("PK fake") }), /valid PDF/);
  assert.throws(() => assertPdf({ ...file, originalname: "resume.docx" }), /valid PDF/);
  assert.throws(() => assertPdf({ ...file, mimetype: "application/octet-stream" }), /valid PDF/);
});

test("resume upload stores original metadata and an authenticated raw PDF ID", async (t) => {
  const { v2: cloudinary } = await import("cloudinary");
  const { Document } = await import("../src/modules/documents/model.js");
  const { StudentProfile } = await import("../src/modules/students/model.js");
  const { upload } = await import("../src/modules/documents/service.js");
  const stream = t.mock.method(cloudinary.uploader, "upload_stream", ((options: { public_id: string; resource_type: string; type: string }, callback: (error: null, result: { public_id: string; secure_url: string }) => void) => {
    assert.match(options.public_id, /^[0-9a-f]{24}\.pdf$/);
    assert.equal(options.resource_type, "raw");
    assert.equal(options.type, "authenticated");
    return new Writable({ write(_chunk, _encoding, done) { done(); }, final(done) {
      callback(null, { public_id: `private/${options.public_id}`, secure_url: "https://example.test/private" });
      done();
    } });
  }) as never);
  t.mock.method(Document, "create", (async (value: object) => ({ ...value, createdAt: new Date() })) as never);
  t.mock.method(StudentProfile, "updateOne", (async () => ({})) as never);
  const file = {
    originalname: "My resume.pdf", mimetype: "application/pdf",
    buffer: Buffer.from("%PDF-synthetic"), size: 14,
  } as Express.Multer.File;
  const result = await upload("000000000000000000000001", "student", file, "resume");
  assert.equal(result.originalName, "My resume.pdf");
  assert.equal(result.mimeType, "application/pdf");
  assert.equal(stream.mock.callCount(), 1);
  await assert.rejects(upload("000000000000000000000001", "student", { ...file, buffer: Buffer.from("fake") }, "resume"), /valid PDF/);
  assert.equal(stream.mock.callCount(), 1);
});
