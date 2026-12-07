import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";

// These checks load the addon in this test process, not in Obsidian. A null
// handle never creates an NSWindow/NSApplication or touches a live user view.
const supported = process.platform === "darwin" && process.arch === "arm64";
const addon = supported ? createRequire(import.meta.url)("../vibrancy_hud.node") : null;
const nilHandle = Buffer.alloc(8);

test("v4 native addon loads and identifies the current test process", { skip: !supported }, () => {
  assert.equal(addon.stateVersion(), 4);
  assert.equal(addon.processId(), process.pid);
});

test("native state setter rejects malformed values before touching a view", { skip: !supported }, () => {
  const validBase = {
    alpha: 1,
    material: 13,
    activeState: true,
  };
  for (const invalid of [
    null,
    {},
    { ...validBase, alpha: NaN },
    { ...validBase, alpha: Infinity },
    { ...validBase, alpha: -0.1 },
    { ...validBase, alpha: 1.1 },
    { ...validBase, material: 20 },
    { ...validBase, material: 7.5 },
    { ...validBase, material: "13" },
    { ...validBase, activeState: "yes" },
  ]) {
    assert.throws(() => addon.setState(nilHandle, invalid));
  }
  assert.throws(() => addon.getState("not a buffer"));
  assert.throws(() => addon.getState(Buffer.alloc(1)));
  assert.throws(() => addon.restoreBaseline("not a buffer"));
});

test("missing native view fails closed without changing a window", { skip: !supported }, () => {
  assert.equal(addon.getState(nilHandle), null);
  assert.equal(addon.restoreBaseline(nilHandle), false);
  assert.equal(
    addon.setState(nilHandle, {
      alpha: 1,
      material: 13,
      activeState: true,
    }),
    false,
  );
});
