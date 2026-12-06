import assert from "node:assert/strict";
import { test } from "node:test";

process.env.LUMORA_MONGO_URI = "mongodb://localhost:27017/lumora-test";
process.env.LUMORA_JWT_ACCESS_SECRET = "test-access-secret-with-at-least-32-characters";
process.env.LUMORA_JWT_REFRESH_SECRET = "test-refresh-secret-with-at-least-32-characters";
process.env.LUMORA_CLOUDINARY_URL = "cloudinary://test-key:test-secret@test-cloud";

const [{ v2: cloudinary }, { privateDownloadUrl }, { sanitizeFileName }] = await Promise.all([
  import("cloudinary"),
  import("../src/integrations/storage.js"),
  import("../src/utils/privateFileValidation.js"),
]);

test("sanitizeFileName preserves and normalizes a supported extension", () => {
  assert.equal(sanitizeFileName("My resume.DOCX", ".docx"), "My resume.docx");
  assert.equal(sanitizeFileName(`${"a".repeat(260)}.pdf`, ".pdf").slice(-4), ".pdf");
});

test("privateDownloadUrl signs a temporary attachment with its original filename", () => {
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
  assert.equal(url.searchParams.get("target_filename"), fileName);
  assert.ok(timestamp >= generatedAt && timestamp <= generatedAt + 1);
  assert.equal(expiresAt, timestamp + 600);
  assert.ok(url.searchParams.get("signature"));

  const expectedSignature = cloudinary.utils.api_sign_request({
    timestamp,
    public_id: "document-id",
    format: "docx",
    type: "authenticated",
    attachment: true,
    target_filename: fileName,
    expires_at: expiresAt,
  }, "test-secret");
  assert.equal(url.searchParams.get("signature"), expectedSignature);
});
