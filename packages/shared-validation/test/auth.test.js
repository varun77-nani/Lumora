import assert from "node:assert/strict";
import test from "node:test";
import {
  twoFactorDisableSchema,
  twoFactorEnrollmentSchema,
} from "../dist/index.js";

test("2FA enrollment requires exactly one supported identity method", () => {
  assert.equal(twoFactorEnrollmentSchema.safeParse({ password: "correct horse" }).success, true);
  assert.equal(twoFactorEnrollmentSchema.safeParse({ idToken: "firebase-id-token" }).success, true);
  assert.equal(twoFactorEnrollmentSchema.safeParse({}).success, false);
  assert.equal(
    twoFactorEnrollmentSchema.safeParse({ password: "correct horse", idToken: "firebase-id-token" }).success,
    false,
  );
  assert.equal(
    twoFactorEnrollmentSchema.safeParse({ password: "correct horse", userId: "another-user" }).success,
    false,
  );
});

test("2FA disable requires identity verification and a six-digit code", () => {
  assert.equal(
    twoFactorDisableSchema.safeParse({ password: "correct horse", code: "123456" }).success,
    true,
  );
  assert.equal(
    twoFactorDisableSchema.safeParse({ idToken: "firebase-id-token", code: "12345" }).success,
    false,
  );
  assert.equal(
    twoFactorDisableSchema.safeParse({ code: "123456" }).success,
    false,
  );
});
