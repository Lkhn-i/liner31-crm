import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const startupHtml = await readFile(new URL("../renderer/connect.html", import.meta.url), "utf8");
const startupJs = await readFile(new URL("../renderer/connect.js", import.meta.url), "utf8");

test("desktop startup screen is user-facing and does not ask for a server address", () => {
  assert.match(startupHtml, /Открываем рабочий кабинет/);
  assert.doesNotMatch(startupHtml, /server-url|Адрес кабинета|127\.0\.0\.1|health|endpoint|API|web shell/i);
  assert.doesNotMatch(startupJs, /serverUrlInput|saveServerUrl|checkServer|openLogsFolder|runDiagnostics/);
});
