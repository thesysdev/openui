const assert = require("node:assert/strict");
const test = require("node:test");

const { hasLocalBrowser } = require("../dist/commands/generate-api-key/run.js");

test("a configured BROWSER opener counts, even over SSH or without a display", () => {
  assert.equal(hasLocalBrowser({ BROWSER: "/vscode/bin/helpers/browser.sh" }, "linux"), true);
  assert.equal(hasLocalBrowser({ BROWSER: "wslview", SSH_CONNECTION: "1 2 3 4" }, "linux"), true);
});

test("an SSH session has no local browser on any platform", () => {
  for (const platform of ["darwin", "win32", "linux"]) {
    assert.equal(hasLocalBrowser({ SSH_CONNECTION: "1 2 3 4" }, platform), false);
    assert.equal(hasLocalBrowser({ SSH_CLIENT: "1 2 3" }, platform), false);
    assert.equal(hasLocalBrowser({ SSH_TTY: "/dev/ttys001", DISPLAY: ":0" }, platform), false);
  }
});

test("macOS and Windows have a browser; Linux and the BSDs need a display", () => {
  assert.equal(hasLocalBrowser({}, "darwin"), true);
  assert.equal(hasLocalBrowser({}, "win32"), true);
  for (const platform of ["linux", "freebsd", "openbsd"]) {
    assert.equal(hasLocalBrowser({}, platform), false);
    assert.equal(hasLocalBrowser({ DISPLAY: ":0" }, platform), true);
    assert.equal(hasLocalBrowser({ WAYLAND_DISPLAY: "wayland-0" }, platform), true);
  }
});
