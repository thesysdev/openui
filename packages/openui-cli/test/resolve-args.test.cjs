const assert = require("node:assert/strict");
const { test } = require("node:test");

const { CreateError } = require("../dist/lib/errors.js");
const { resolveArgs } = require("../dist/lib/resolve-args.js");

test("resolveArgs returns supplied values in non-interactive mode", async () => {
  const result = await resolveArgs({ a: { value: 1 }, b: { value: "x" } }, false);

  assert.deepEqual(result, { a: 1, b: "x" });
});

test("resolveArgs rejects a missing required value in non-interactive mode", async () => {
  await assert.rejects(
    () =>
      resolveArgs(
        { need: { prompt: { type: "input", message: "?" }, required: true } },
        false,
      ),
    (err) => {
      assert.ok(err instanceof CreateError);
      assert.equal(err.errorCode, "MISSING_REQUIRED_ARG");
      assert.equal(err.errorClass, "invalid_input");
      assert.match(err.message, /--need/);
      return true;
    },
  );
});
