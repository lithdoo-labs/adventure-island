import assert from "node:assert/strict";
import test from "node:test";

import { readSharedResource } from "../src/resource-read-pool.mjs";

const version = `sha256:${"a".repeat(64)}`;

test("the picture on screen is read before decoration that is already waiting", async () => {
  const started = [];
  const gates = [];
  const client = {
    async resource(_database, _namespace, key) {
      started.push(key);
      await new Promise((resolve) => gates.push(resolve));
      return { bytes: new Uint8Array(), mime: "image/png", contentVersion: version };
    },
  };
  const pending = [];
  for (let index = 0; index < 8; index += 1) {
    pending.push(readSharedResource(client, "resource.Map", `busy/${index}`, version));
  }
  await Promise.resolve();
  assert.equal(started.length, 8);
  pending.push(readSharedResource(client, "resource.Map", "queued", version));
  pending.push(readSharedResource(client, "resource.Skill", "needed", version, undefined, true));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(started.includes("needed"), true);
  assert.equal(started.includes("queued"), false);
  while (gates.length > 0) {
    const waiting = gates.splice(0, gates.length);
    for (const release of waiting) release();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await Promise.all(pending);
});
