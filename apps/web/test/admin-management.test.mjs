import assert from "node:assert/strict";
import test from "node:test";
import {
  formatAdminStatus,
  paginateItems,
  normalizeAdminSearch,
} from "../src/lib/admin-management.mjs";

test("normalizeAdminSearch trims and safely removes unsupported control characters", () => {
  assert.equal(normalizeAdminSearch("  Alice \n Smith  "), "Alice Smith");
  assert.equal(normalizeAdminSearch("   "), "");
});

test("paginateItems returns stable 25-item pages", () => {
  const items = Array.from({ length: 51 }, (_, index) => index);
  assert.deepEqual(paginateItems(items, 0, 25), items.slice(0, 25));
  assert.deepEqual(paginateItems(items, 2, 25), items.slice(50));
  assert.deepEqual(paginateItems(items, -1, 25), items.slice(0, 25));
});

test("formatAdminStatus returns human-readable stable labels", () => {
  assert.equal(formatAdminStatus("active"), "Active");
  assert.equal(formatAdminStatus("suspended"), "Suspended");
  assert.equal(formatAdminStatus("pending"), "Pending");
  assert.equal(formatAdminStatus("unknown"), "unknown");
});
