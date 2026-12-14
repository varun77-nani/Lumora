import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";

process.env.LUMORA_MONGO_URI ??= "mongodb://127.0.0.1:27017/lumora-auth-http-test";
process.env.LUMORA_JWT_ACCESS_SECRET ??= "test-access-secret-for-auth-http-only";
process.env.LUMORA_JWT_REFRESH_SECRET ??= "test-refresh-secret-for-auth-http-only";

const [{ default: express }, { default: cookieParser }, { authRouter }, { errorHandler }] =
  await Promise.all([
    import("express"),
    import("cookie-parser"),
    import("../src/modules/auth/routes.js"),
    import("../src/middleware/error.js"),
  ]);

test("auth endpoints are not cacheable and return fresh responses for conditional requests", async () => {
  authRouter.get("/cache-test", (_req, res) => {
    res.json({ success: true, data: { authenticated: true } });
  });

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/v1/auth", authRouter);
  app.use(errorHandler);

  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/v1/auth/cache-test`, {
      headers: {
        "If-None-Match": "*",
      },
    });

    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    assert.match(response.headers.get("cache-control") ?? "", /no-cache/);
    assert.equal(response.headers.get("pragma"), "no-cache");

    const unauthenticated = await fetch(`http://127.0.0.1:${address.port}/api/v1/auth/me`, {
      headers: { Authorization: "Bearer invalid" },
    });
    assert.equal(unauthenticated.status, 401);
    assert.match(unauthenticated.headers.get("cache-control") ?? "", /no-store/);

    for (const termsVersion of [undefined, "outdated"]) {
      const registration = await fetch(`http://127.0.0.1:${address.port}/api/v1/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test Student", email: "student@example.test",
          password: "example-password", role: "student", termsVersion,
        }),
      });
      assert.equal(registration.status, 422);
      assert.match((await registration.json() as { message: string }).message, /Terms and Conditions/);
    }
  } finally {
    server.close();
    await once(server, "close");
  }
});
