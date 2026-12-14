
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { generateSync } from "otplib";
import { CURRENT_TERMS_VERSION } from "@lumora/shared-types";

test("Google provisioning, authenticator enrollment, login and session revocation", {
  skip: !process.env.LUMORA_MONGO_URI,
}, async () => {
  const mongoUri = process.env.LUMORA_MONGO_URI!;

  process.env.LUMORA_JWT_ACCESS_SECRET =
    "test-access-secret-for-authentication-only";
  process.env.LUMORA_JWT_REFRESH_SECRET =
    "test-refresh-secret-for-authentication-only";

  const { User } = await import("../src/modules/users/model.js");
  const { RoleAssignmentAudit } = await import("../src/modules/users/role-audit.model.js");
  const { StudentProfile } = await import("../src/modules/students/model.js");
  const auth = await import("../src/modules/auth/service.js");

  // Use an isolated temporary database in the same MongoDB cluster.
  const dbName = `la_${randomUUID().replace(/-/g, "").slice(0, 24)}`;

  await mongoose.connect(mongoUri, { dbName });

  try {
    await User.init();
    const googleEmail = `google-${randomUUID()}@example.test`;
    const [googleUser, concurrentGoogleUser] = await Promise.all([
      auth.provisionGoogleUser(googleEmail, "Google Student", CURRENT_TERMS_VERSION),
      auth.provisionGoogleUser(googleEmail, "Google Student", CURRENT_TERMS_VERSION),
    ]);

    assert.ok(googleUser && concurrentGoogleUser);
    assert.equal(String(googleUser._id), String(concurrentGoogleUser._id));
    assert.equal(googleUser.role, "student");
    assert.equal(googleUser.isVerified, true);
    assert.equal(await StudentProfile.countDocuments({ userId: googleUser._id }), 1);
    assert.equal(await RoleAssignmentAudit.countDocuments({
      userId: googleUser._id,
      source: "google-signin",
    }), 1);

    const user = await User.create({
      name: "Test Student",
      email: `student-${randomUUID()}@example.test`,
      passwordHash: await bcrypt.hash("test-password", 4),
      role: "student",
    });

    const credentials = {
      email: user.email,
      password: "test-password",
    };

    // First login returns a normal session before 2FA is enabled.
    const first = await auth.login(credentials);

    assert.ok(
      "accessToken" in first && "refreshToken" in first,
      "Expected a normal session before 2FA enrollment",
    );

    // Start enrollment using the authenticated user's ID and password.
    const setup = await auth.beginTwoFactorEnrollment(
      user.id,
      { password: credentials.password },
    );

    assert.match(
      setup.qrCodeDataUrl,
      /^data:image\/png;base64,/,
    );

    // Complete enrollment with a valid current TOTP code.
    const enrollmentTime = Date.now();

    const enrollmentCode = generateSync({
      secret: setup.secret,
      epoch: enrollmentTime,
    });

    const enrollment = await auth.completeTwoFactorEnrollment(
      user.id,
      "student",
      enrollmentCode,
    );

    assert.equal(enrollment.enabled, true);
    assert.equal(enrollment.user.id, String(user._id));

    // Reusing enrollment must fail.
    await assert.rejects(() =>
      auth.completeTwoFactorEnrollment(
        user.id,
        "student",
        "000000",
      ),
    );

    // Verify refresh token rotation.
    const refreshed = await auth.refresh(enrollment.refreshToken);

    assert.equal(refreshed.user.id, String(user._id));

    // Login after enrollment must require 2FA.
    const next = await auth.login(credentials);

    assert.ok(
      "twoFactorRequired" in next,
      "Expected subsequent login to require two-factor authentication",
    );

    // Wait until the next TOTP time window so the code is not replayed.
    const nextStepAt =
      (Math.floor(enrollmentTime / 30_000) + 1) * 30_000 + 100;

    const waitTime = nextStepAt - Date.now();

    if (waitTime > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitTime));
    }

    const loginCode = generateSync({
      secret: setup.secret,
    });

    const session = await auth.completeTwoFactorLogin(
      next.challengeToken,
      loginCode,
    );

    assert.equal(session.user.id, String(user._id));

    // Reusing the same login challenge/code must fail.
    await assert.rejects(() =>
      auth.completeTwoFactorLogin(
        next.challengeToken,
        loginCode,
      ),
    );

    // Changing credentialVersion revokes existing sessions.
    await User.updateOne(
      { _id: user._id },
      { $inc: { credentialVersion: 1 } },
    );

    await assert.rejects(() =>
      auth.refresh(session.refreshToken),
    );

    await assert.rejects(() =>
      auth.completeTwoFactorLogin(
        next.challengeToken,
        loginCode,
      ),
    );
  } finally {
    try {
      await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  }
});
