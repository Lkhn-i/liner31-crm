import test from "node:test";
import assert from "node:assert/strict";
import { canTransitionOrder, corePermissions, isFixedRoleCode, orderStatuses, permissionBlockCatalog, roleCodes } from "../src/contracts.ts";

test("order statuses include MVP lifecycle", () => {
  assert.deepEqual(orderStatuses.slice(0, 3), ["draft", "ready", "in_work"]);
  assert.equal(orderStatuses.at(-1), "cancelled");
});

test("order transitions block invalid jumps", () => {
  assert.equal(canTransitionOrder("draft", "ready"), true);
  assert.equal(canTransitionOrder("draft", "completed"), false);
  assert.equal(canTransitionOrder("completed", "draft"), false);
});

test("roles include integration and support boundaries", () => {
  assert.equal(roleCodes.includes("integration_user"), true);
  assert.equal(roleCodes.includes("support"), true);
  assert.equal(isFixedRoleCode("driver"), true);
  assert.equal(isFixedRoleCode("custom_dispatcher"), false);
});

test("finance permissions cover first-release money workflow", () => {
  assert.equal(corePermissions.includes("finance.read"), true);
  assert.equal(corePermissions.includes("finance.manage_prices"), true);
  assert.equal(corePermissions.includes("finance.manage_expenses"), true);
  assert.equal(corePermissions.includes("finance.manage_payments"), true);
  assert.equal(corePermissions.includes("finance.export"), true);
});

test("permission blocks cover every core permission exactly once", () => {
  const covered = permissionBlockCatalog.flatMap((block) => [
    ...block.viewPermissions,
    ...block.managePermissions
  ]);
  assert.deepEqual([...new Set(covered)].sort(), [...corePermissions].sort());
});
