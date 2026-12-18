import assert from 'node:assert/strict';

import {loadRelease} from '../../../../tools/pwa/offline-release.mjs';

// Inspect the served package without issuing an extra download in the game.
export async function readServedInstallation(url) {
  const {bytes} = await loadRelease({
    appId: 'adventure-island', basePath: new URL(url).pathname,
    read: async name => {
      const response = await fetch(new URL(name, url));
      assert.equal(response.status, 200, name);
      return Buffer.from(await response.arrayBuffer());
    },
  });
  return JSON.parse(bytes);
}

// Chromium can report ERR_ABORTED after the installer has consumed a full
// streamed response. Reconcile just that first GET against the uncompressed
// loopback response and the running installation. Never exempt a retry.
export function trackInstallationTransfer(page, base) {
  const url = new URL('installation-bundle.json', base).href;
  let aborted, checked = false;
  return {
    defer(request) {
      if (checked || aborted || request.url() !== url || request.method() !== 'GET'
          || request.failure()?.errorText !== 'net::ERR_ABORTED') return false;
      aborted = request;
      return true;
    },
    async verify() {
      checked = true;
      if (!aborted) return;
      const response = await aborted.response();
      assert.equal(response?.status(), 200, 'Installation request aborted before HTTP success');
      const bytes = Number(response.headers()['content-length']);
      assert.ok(Number.isSafeInteger(bytes) && bytes > 0, 'Missing installation response length');
      const result = await page.evaluate(url => ({
        ready: window.__loomrealmPwa?.ready,
        installation: window.__loomrealmPwa?.installationId,
        transfers: performance.getEntriesByName(url, 'resource').map(r => [r.responseStatus, r.decodedBodySize]),
      }), url);
      assert.deepEqual(result.transfers, [[200, bytes]], 'Incomplete or repeated installation download');
      assert.ok(result.ready && result.installation, 'No running installation after bundle transfer');
    },
  };
}
