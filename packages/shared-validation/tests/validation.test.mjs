import assert from "node:assert/strict";
import test from "node:test";
import { CURRENT_TERMS_VERSION } from "@lumora/shared-types";
import {
  createInternshipSchema,
  documentUploadSchema,
  registerSchema,
} from "../dist/index.js";

test("registration accepts public roles and rejects admin self-registration", () => {
  const student = registerSchema.safeParse({
    name: "Sam Student",
    email: "sam@example.com",
    password: "123456",
    role: "student",
    termsVersion: CURRENT_TERMS_VERSION,
  });
  assert.equal(student.success, true);

  for (const password of ["12345"]) {
    const result = registerSchema.safeParse({
      name: "Sam Student",
      email: "sam@example.com",
      password,
      role: "student",
      termsVersion: CURRENT_TERMS_VERSION,
    });
    assert.equal(result.success, false);
    assert.match(result.error.issues[0].message, /at least six characters/);
  }
  assert.equal(registerSchema.safeParse({
    name: "Sam Student",
    email: "sam@example.com",
    password: "abcdef",
    role: "student",
    termsVersion: CURRENT_TERMS_VERSION,
  }).success, true);
  assert.equal(registerSchema.safeParse({
    name: "Sam Student",
    email: "sam@example.com",
    password: "A-longer1",
    role: "student",
    termsVersion: CURRENT_TERMS_VERSION,
  }).success, true);

  const admin = registerSchema.safeParse({
    name: "Platform Admin",
    email: "admin@example.com",
    password: "123456",
    role: "admin",
    termsVersion: CURRENT_TERMS_VERSION,
  });
  assert.equal(admin.success, false);
});

test("registration requires acceptance of the current terms", () => {
  const account = { name: "Sam Student", email: "sam@example.com", password: "example-password", role: "student" };
  assert.equal(registerSchema.safeParse(account).success, false);
  assert.equal(registerSchema.safeParse({ ...account, termsVersion: "outdated" }).success, false);
  assert.equal(registerSchema.safeParse({ ...account, termsVersion: CURRENT_TERMS_VERSION }).success, true);
});

test("internship validation rejects a missing deadline and applies defaults", () => {
  const missingDeadline = createInternshipSchema.safeParse({
    title: "Frontend engineering intern",
    domain: "Web development",
    description: "Build and test user-facing product features with the team.",
  });
  assert.equal(missingDeadline.success, false);

  const complete = createInternshipSchema.parse({
    title: "Frontend engineering intern",
    domain: "Web development",
    description: "Build and test user-facing product features with the team.",
    deadline: "2027-01-31",
  });
  assert.equal(complete.mode, "onsite");
  assert.deepEqual(complete.requiredSkills, []);
});

test("document uploads accept one valid related resource and reject conflicting resources", () => {
  const valid = documentUploadSchema.safeParse({
    type: "resume",
    relatedEntity: { allocationId: "0123456789abcdef01234567" },
  });
  assert.equal(valid.success, true);

  const conflicting = documentUploadSchema.safeParse({
    type: "resume",
    relatedEntity: {
      allocationId: "0123456789abcdef01234567",
      internshipId: "fedcba9876543210fedcba98",
    },
  });
  assert.equal(conflicting.success, false);
});
