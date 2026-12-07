import assert from "node:assert/strict";
import test from "node:test";

process.env.LUMORA_MONGO_URI = "mongodb://localhost/test";
process.env.LUMORA_JWT_ACCESS_SECRET = "a".repeat(32);
process.env.LUMORA_JWT_REFRESH_SECRET = "b".repeat(32);

const { closeCertificateQueue } = await import("../src/jobs/certificates.js");
const { closeNotificationQueue } = await import("../src/jobs/notifications.js");
const { redis } = await import("../src/config/redis.js");

test.after(async () => {
  await closeCertificateQueue();
  await closeNotificationQueue();
  if (redis.status !== "wait") redis.disconnect();
});

test("certificate generation requires a completed allocation and a final evaluation", async (t) => {
  process.env.LUMORA_MONGO_URI = "mongodb://localhost/test";
  process.env.LUMORA_JWT_ACCESS_SECRET = "a".repeat(32);
  process.env.LUMORA_JWT_REFRESH_SECRET = "b".repeat(32);
  const { Allocation } = await import("../src/modules/allocations/model.js");
  const { Evaluation } = await import("../src/modules/evaluations/model.js");
  const { generate, generateIfEligible } = await import("../src/modules/certificates/service.js");
  const allocation = {
    _id: "allocation-id",
    status: "completed",
    companyId: "company-id",
  };
  t.mock.method(Allocation, "findById", async () => allocation as never);
  t.mock.method(Evaluation, "exists", async () => null);

  assert.equal(await generateIfEligible("allocation-id"), null);
  await assert.rejects(
    generate("allocation-id", "admin-id", "admin"),
    /final evaluation is required/,
  );
});

test("automatic certificate generation reuses an existing certificate once eligible", async (t) => {
  process.env.LUMORA_MONGO_URI = "mongodb://localhost/test";
  process.env.LUMORA_JWT_ACCESS_SECRET = "a".repeat(32);
  process.env.LUMORA_JWT_REFRESH_SECRET = "b".repeat(32);
  const { Allocation } = await import("../src/modules/allocations/model.js");
  const { Evaluation } = await import("../src/modules/evaluations/model.js");
  const { Certificate } = await import("../src/modules/certificates/model.js");
  const { generateIfEligible } = await import("../src/modules/certificates/service.js");
  const allocation = {
    _id: "allocation-id",
    status: "completed",
    companyId: "company-id",
  };
  const existing = { _id: "certificate-id", status: "ready" };
  t.mock.method(Allocation, "findById", async () => allocation as never);
  t.mock.method(Evaluation, "exists", async () => ({ _id: "evaluation-id" }) as never);
  t.mock.method(Certificate, "findOne", (() => ({
    select: async () => existing,
  })) as never);

  assert.equal(await generateIfEligible("allocation-id"), existing);
});
