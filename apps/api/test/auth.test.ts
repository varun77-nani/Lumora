import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { generateSync } from "otplib";

test("mandatory authenticator enrollment, login and session revocation", {
  skip: !process.env.LUMORA_TEST_MONGO_URI,
}, async () => {
  process.env.LUMORA_MONGO_URI = process.env.LUMORA_TEST_MONGO_URI;
  process.env.LUMORA_JWT_ACCESS_SECRET = "test-access-secret-for-authentication-only";
  process.env.LUMORA_JWT_REFRESH_SECRET = "test-refresh-secret-for-authentication-only";
  const { User } = await import("../src/modules/users/model.js");
  const auth = await import("../src/modules/auth/service.js");
  const dbName = `lumora_auth_test_${randomUUID().replace(/-/g, "")}`;
  await mongoose.connect(process.env.LUMORA_TEST_MONGO_URI!, { dbName });

  try {
    const user = await User.create({
      name: "Test Student",
      email: "student@example.test",
      passwordHash: await bcrypt.hash("test-password", 4),
      role: "student",
    });
    const credentials = { email: user.email, password: "test-password" };
    const first = await auth.login(credentials);
    assert.ok("twoFactorSetupRequired" in first);
    const setup = await auth.beginTwoFactorEnrollment(first.challengeToken);
    assert.match(setup.qrCodeDataUrl, /^data:image\/png;base64,/);

    const previousStep = Math.floor(Date.now() / 30_000) * 30 - 30;
    const enrollment = await auth.completeTwoFactorEnrollment(
      first.challengeToken,
      generateSync({ secret: setup.secret, epoch: previousStep }),
    );
    assert.equal(enrollment.user.id, String(user._id));
    const refreshed = await auth.refresh(enrollment.refreshToken);
    assert.equal(refreshed.user.id, String(user._id));
    await assert.rejects(() => auth.completeTwoFactorEnrollment(first.challengeToken, "000000"));

    const next = await auth.login(credentials);
    assert.ok("twoFactorRequired" in next);
    const code = generateSync({ secret: setup.secret });
    const session = await auth.completeTwoFactorLogin(next.challengeToken, code);
    assert.equal(session.user.id, String(user._id));
    await assert.rejects(() => auth.completeTwoFactorLogin(next.challengeToken, code));

    await User.updateOne({ _id: user._id }, { $inc: { credentialVersion: 1 } });
    await assert.rejects(() => auth.refresh(session.refreshToken));
    await assert.rejects(() => auth.completeTwoFactorLogin(next.challengeToken, code));
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
