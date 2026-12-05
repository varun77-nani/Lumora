import assert from "node:assert/strict";
import test from "node:test";
import { approvedRolesFor, resolveActiveRole } from "../src/modules/users/roles.js";

test("legacy users retain their existing role when roles is absent", () => {
  assert.deepEqual(approvedRolesFor({ role: "mentor" }), ["mentor"]);
  assert.equal(resolveActiveRole({ role: "company" }), "company");
});

test("explicit role arrays are deduplicated and invalid entries are ignored", () => {
  assert.deepEqual(
    approvedRolesFor({ role: "student", roles: ["mentor", "mentor", "root"] }),
    ["mentor"],
  );
});

test("an explicitly empty roles array grants no role", () => {
  assert.deepEqual(approvedRolesFor({ role: "student", roles: [] }), []);
  assert.equal(resolveActiveRole({ role: "student", roles: [] }), null);
});

test("active role selection rejects roles not approved for the account", () => {
  const user = { role: "student", roles: ["student", "mentor"] };
  assert.equal(resolveActiveRole(user, "mentor"), "mentor");
  assert.equal(resolveActiveRole(user, "company"), null);
  assert.equal(resolveActiveRole(user, "admin"), null);
});

