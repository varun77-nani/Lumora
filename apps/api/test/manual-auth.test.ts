import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";

test("manual registration creates a student, requests a role and supports login and refresh", {
  skip: !process.env.LUMORA_TEST_MONGO_URI,
}, async () => {
  process.env.LUMORA_MONGO_URI = process.env.LUMORA_TEST_MONGO_URI;
  process.env.LUMORA_JWT_ACCESS_SECRET = "test-access-secret-for-manual-auth-only";
  process.env.LUMORA_JWT_REFRESH_SECRET = "test-refresh-secret-for-manual-auth-only";

  const { User } = await import("../src/modules/users/model.js");
  const { RoleRequest } = await import("../src/modules/users/role-request.model.js");
  const auth = await import("../src/modules/auth/service.js");
  const dbName = `manual_auth_${randomUUID().replace(/-/g, "")}`;
  await mongoose.connect(process.env.LUMORA_TEST_MONGO_URI!, { dbName });

  try {
    const email = `manual-${randomUUID()}@example.test`;
    await auth.register({ name: "Manual Student", email, password: "example-password", role: "mentor" });
    const user = await User.findOne({ email }).select("+passwordHash");
    assert.ok(user?.passwordHash);
    assert.deepEqual(user.roles, ["student"]);
    assert.notEqual(user.passwordHash, "example-password");
    assert.equal(await bcrypt.compare("example-password", user.passwordHash), true);
    assert.ok(await RoleRequest.exists({ userId: user._id, role: "mentor", status: "pending" }));
    await assert.rejects(() => auth.login({ email, password: "incorrect" }), /Invalid email or password/);

    const login = await auth.login({ email, password: "example-password" });
    assert.ok("refreshToken" in login);
    const refreshed = await auth.refresh(login.refreshToken);
    assert.equal(refreshed.user.role, "student");
    await assert.rejects(() => auth.refresh(login.refreshToken), /revoked/);
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
