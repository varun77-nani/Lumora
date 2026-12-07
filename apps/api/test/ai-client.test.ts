import assert from "node:assert/strict";
import test from "node:test";

process.env.LUMORA_MONGO_URI = "mongodb://localhost/test";
process.env.LUMORA_JWT_ACCESS_SECRET = "a".repeat(32);
process.env.LUMORA_JWT_REFRESH_SECRET = "b".repeat(32);
process.env.LUMORA_AI_INTERNAL_API_KEY = "test-key";

const { aiClient } = await import("../src/integrations/aiClient.js");

test("AI responses are validated before use", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", async () =>
    new Response(JSON.stringify([{ internship_id: "role", score: 101, matched_skills: [], missing_skills: [], rationale: "" }]), { status: 200 }));
  await assert.rejects(aiClient.match({}, []), /invalid response/);
  fetchMock.mock.mockImplementation(async () => new Response("{", { status: 200 }));
  await assert.rejects(aiClient.match({}, []), /invalid JSON/);
});
