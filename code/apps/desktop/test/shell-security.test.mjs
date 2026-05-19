import test from "node:test";
import assert from "node:assert/strict";
import {
  DESKTOP_SESSION_PARTITION,
  createDesktopWebPreferences,
  hasShellOriginChanged,
  isAllowedShellNavigation,
  isSafeExternalUrl,
  shouldExposeDesktopBridge
} from "../main/shell-security.mjs";

test("desktop web preferences isolate the web UI in a persistent secure partition", () => {
  const preferences = createDesktopWebPreferences("/absolute/preload.cjs");
  assert.equal(preferences.preload, "/absolute/preload.cjs");
  assert.equal(preferences.partition, DESKTOP_SESSION_PARTITION);
  assert.equal(preferences.partition, "persist:liner31-crm-desktop-shell");
  assert.equal(preferences.partition.startsWith("persist:"), true);
  assert.equal(preferences.contextIsolation, true);
  assert.equal(preferences.nodeIntegration, false);
  assert.equal(preferences.sandbox, true);
  assert.equal(preferences.webSecurity, true);
  assert.equal(preferences.allowRunningInsecureContent, false);
});

test("desktop bridge is exposed only to the local connection screen", () => {
  assert.equal(shouldExposeDesktopBridge({ protocol: "file:" }), true);
  assert.equal(shouldExposeDesktopBridge({ protocol: "http:" }), false);
  assert.equal(shouldExposeDesktopBridge({ protocol: "https:" }), false);
});

test("desktop navigation stays inside configured web shell origin", () => {
  const serverUrl = "http://192.168.1.10:4200";
  assert.equal(isAllowedShellNavigation("file:///app/connect.html", serverUrl), true);
  assert.equal(isAllowedShellNavigation("http://192.168.1.10:4200/orders", serverUrl), true);
  assert.equal(isAllowedShellNavigation("http://192.168.1.10:4100/api/v1/version", serverUrl), false);
  assert.equal(isAllowedShellNavigation("http://evil.example/orders", serverUrl), false);
  assert.equal(isAllowedShellNavigation("javascript:alert(1)", serverUrl), false);
});

test("external URL opening is restricted to browser-safe schemes", () => {
  assert.equal(isSafeExternalUrl("https://docs.example"), true);
  assert.equal(isSafeExternalUrl("http://docs.example"), true);
  assert.equal(isSafeExternalUrl("mailto:support@example.test"), true);
  assert.equal(isSafeExternalUrl("file:///etc/passwd"), false);
  assert.equal(isSafeExternalUrl("javascript:alert(1)"), false);
});

test("desktop shell detects server origin changes before opening web UI", () => {
  assert.equal(hasShellOriginChanged(null, "http://192.168.1.10:4200"), false);
  assert.equal(hasShellOriginChanged("http://192.168.1.10:4200/orders", "http://192.168.1.10:4200"), false);
  assert.equal(hasShellOriginChanged("http://192.168.1.10:4200", "http://192.168.1.11:4200"), true);
  assert.equal(hasShellOriginChanged("http://192.168.1.10:4200", "http://192.168.1.10:4300"), true);
});
