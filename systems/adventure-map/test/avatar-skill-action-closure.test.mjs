import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { buildCanonicalAdventureAvatarContent } from "../../../scripts/pwa/read-adventure-fsdb.mjs";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

test("canonical Avatar plan publishes sit and the normal-form dragonstrike clip", async () => {
  const { plan } = await buildCanonicalAdventureAvatarContent({ gameRoot: repoRoot });

  assert.equal(plan.locomotionActions.sit, "sit");
  assert.equal(plan.actions.sit.frames.length, 1);
  assert.equal(plan.actions.dragonstrike.frames.length, 12);
  assert.equal(
    plan.actions.dragonstrike.frames.reduce((sum, frame) => sum + (frame.delay ?? 0), 0),
    1440,
  );
});
