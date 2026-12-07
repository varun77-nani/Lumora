import assert from "node:assert/strict";
import test from "node:test";

process.env.LUMORA_MONGO_URI = "mongodb://localhost:27017/lumora-test";
process.env.LUMORA_JWT_ACCESS_SECRET = "test-access-secret-with-at-least-32-characters";
process.env.LUMORA_JWT_REFRESH_SECRET = "test-refresh-secret-with-at-least-32-characters";

const { Application } = await import("../src/modules/applications/model.js");
const { Allocation } = await import("../src/modules/allocations/model.js");
const { CompanyProfile } = await import("../src/modules/companies/model.js");
const { Internship } = await import("../src/modules/internships/model.js");
const { create } = await import("../src/modules/allocations/service.js");

test("allocation creation rejects duplicate application allocation", async (t) => {
  t.mock.method(Application, "findById", (() => ({
    lean: async () => ({
      _id: "000000000000000000000001",
      internshipId: "000000000000000000000002",
      studentId: "000000000000000000000003",
      status: "Selected",
    }),
  })) as never);
  t.mock.method(Internship, "findById", (() => ({
    lean: async () => ({
      _id: "000000000000000000000002",
      companyId: "000000000000000000000004",
      title: "Engineering Intern",
    }),
  })) as never);
  t.mock.method(CompanyProfile, "exists", (async () => ({ _id: "000000000000000000000004" })) as never);
  t.mock.method(Allocation, "exists", (async () => ({ _id: "000000000000000000000005" })) as never);

  await assert.rejects(
    () => create("000000000000000000000006", {
      applicationId: "000000000000000000000001",
    }, "admin"),
    /already been allocated/,
  );
});
