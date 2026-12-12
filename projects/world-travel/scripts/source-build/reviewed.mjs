/**
 * Reviewed byte identities.
 *
 * Milestone records pin the SHA-256 of text files as they existed on the
 * machine that produced them. Some of those checkouts used CRLF line endings
 * and some LF, while Git stores LF. A reviewed identity therefore matches
 * either the exact bytes or the LF/CRLF variant of the *same* text. Nothing
 * else is accepted: any other difference is a real change and is rejected.
 */

import { createHash } from "node:crypto";

/** sha256 hex of bytes. */
export const sha256Hex = bytes => createHash("sha256").update(bytes).digest("hex");

const TEXT_FILE = /\.(?:json|jsonl|txt|meta|mjs|cjs|js|ts|py|md|csv|yml|yaml|html|css|map)$/u;

/** Repository text suffixes whose bytes may be restored modulo line endings. */
export function isReviewedTextPath(path) {
  return TEXT_FILE.test(path);
}

/** Exact UTF-8 validation for bytes whose line endings will be rewritten. */
function requireUtf8(bytes, label) {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new TypeError(`not UTF-8 text: ${label}`);
  }
}

/** LF form of UTF-8 text bytes (every CRLF becomes LF; nothing else changes). */
export function lfBytes(bytes) {
  return Buffer.from(bytes.toString("latin1").replace(/\r\n/gu, "\n"), "latin1");
}

/** CRLF form of UTF-8 text bytes (every LF becomes CRLF; nothing else changes). */
export function crlfBytes(bytes) {
  return Buffer.from(bytes.toString("latin1").replace(/\r\n/gu, "\n").replace(/\n/gu, "\r\n"), "latin1");
}

/**
 * Return the reviewed bytes for `bytes`: the exact bytes when they already
 * hash to `expected`, otherwise the LF or CRLF variant that does.
 *
 * @throws {TypeError} when neither variant reproduces the reviewed identity.
 */
export function reviewedBytes(bytes, expected, label) {
  const digest = expected.replace(/^sha256:/u, "");
  if (sha256Hex(bytes) === digest) return Buffer.from(bytes);
  requireUtf8(bytes, label);
  const lf = lfBytes(bytes);
  if (sha256Hex(lf) === digest) return lf;
  const crlf = crlfBytes(bytes);
  if (sha256Hex(crlf) === digest) return crlf;
  throw new TypeError(`Reviewed source bytes changed: ${label}`);
}

/** True when `bytes` is the exact reviewed identity or one of its EOL variants. */
export function matchesReviewedIdentity(bytes, expected) {
  const digest = expected.replace(/^sha256:/u, "");
  return sha256Hex(bytes) === digest
    || sha256Hex(lfBytes(bytes)) === digest
    || sha256Hex(crlfBytes(bytes)) === digest;
}

/**
 * Platform-independent bytes of a repository file: text is stored LF so every
 * checkout yields the same build input; everything else is copied as is.
 */
export function repositoryBytes(bytes, path) {
  if (!isReviewedTextPath(path)) return Buffer.from(bytes);
  requireUtf8(bytes, path);
  return lfBytes(bytes);
}

/** Path/identity list digest used for quick equality of whole trees. */
export function treeStamp(entries) {
  const hash = createHash("sha256");
  for (const [path, digest] of [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    hash.update(path).update("\0").update(digest).update("\n");
  }
  return hash.digest("hex");
}
