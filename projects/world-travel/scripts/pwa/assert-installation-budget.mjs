import { MAX_CONTENT_ENTRIES, MAX_EXECUTABLE_MODULES, MAX_OBJECT_BYTES, MAX_INSTALLATION_BYTES } from '../../../../frameworks/loom-realm/apps/pwa/src/installation-limits.mjs';

/** Product-side gate, shared installer constants; no builder execution or output writes. */
export function assertInstallationBudget(payload) {
  if (!Array.isArray(payload.content) || payload.content.length > MAX_CONTENT_ENTRIES) throw new TypeError('PWA Content entry limit exceeded');
  if (!Array.isArray(payload.executables) || payload.executables.length > MAX_EXECUTABLE_MODULES) throw new TypeError('PWA executable entry limit exceeded');
  let total = 0;
  const add = bytes => {
    if (bytes > MAX_OBJECT_BYTES) throw new TypeError('PWA object exceeds deployment limit');
    total += bytes;
    if (total > MAX_INSTALLATION_BYTES) throw new TypeError('PWA installation exceeds deployment limit');
  };
  add(Buffer.byteLength(payload.gameEntryText)); add(Buffer.byteLength(payload.launchManifestText));
  for (const e of payload.executables) add(Buffer.byteLength(e.source));
  for (const e of payload.content) add(Buffer.byteLength(e.body, 'base64'));
  return {contentCount: payload.content.length, executableCount: payload.executables.length, conservativeInstallationBytes: total};
}
