import { canonicalJson } from "./canonical-json.mjs";
export { canonicalJson };
import { createHash } from "node:crypto";

export function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function contentVersionOf(bytes) {
  return `sha256:${sha256Hex(bytes)}`;
}

export function projectionHash(value) {
  return contentVersionOf(Buffer.from(canonicalJson(value), "utf8"));
}
