import { test } from "node:test";
import assert from "node:assert/strict";

import { copyText } from "./clipboard";

function useClipboard(clipboard: unknown) {
  Object.defineProperty(globalThis, "navigator", {
    value: { clipboard },
    configurable: true,
  });
}

test("copyText writes the text and reports success", async () => {
  const written: string[] = [];
  useClipboard({ writeText: async (text: string) => void written.push(text) });
  assert.equal(await copyText("a link"), true);
  assert.deepEqual(written, ["a link"]);
});

test("copyText reports a refused write", async () => {
  useClipboard({
    writeText: () => Promise.reject(new Error("Write permission denied.")),
  });
  assert.equal(await copyText("a link"), false);
});

test("copyText reports a browser without a clipboard", async () => {
  useClipboard(undefined);
  assert.equal(await copyText("a link"), false);
});
