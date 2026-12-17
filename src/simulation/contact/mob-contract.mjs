/** Shared, browser-safe assertions for the private M8.2 business contracts. */
export class MobContractError extends TypeError {}
export function requireMob(condition, message) {
  if (!condition) throw new MobContractError(message);
}
export function record(value, keys, optional = []) {
  requireMob(value !== null && typeof value === "object"
    && [Object.prototype, null].includes(Object.getPrototypeOf(value)), "expected plain record");
  for (const key of keys) {
    if (!Object.hasOwn(value, key)) throw new MobContractError(`missing field: ${keys.join(",")}`);
  }
  for (const key of Object.keys(value)) {
    if (!keys.includes(key) && !optional.includes(key)) throw new MobContractError("unknown field");
  }
  return value;
}
export function number(value, low = 0, high = Number.MAX_SAFE_INTEGER, integer = false) {
  requireMob(Number.isFinite(value) && value >= low && value <= high
    && (!integer || Number.isSafeInteger(value)), "number outside contract range");
  return value;
}
export function id(value) {
  requireMob(typeof value === "string" && value.length > 0 && value.length <= 256
    && !["__proto__", "constructor", "prototype"].includes(value), "invalid identity");
  return value;
}
export function stamp(value) {
  requireMob(typeof value === "string" && /^sha256:[0-9a-f]{64}$/u.test(value), "invalid SHA-256 identity");
  return value;
}
export function oneOf(value, allowed) {
  if (!allowed.includes(value)) throw new MobContractError(`expected one of ${allowed.join(",")}`);
  return value;
}
export function list(value, max) {
  requireMob(Array.isArray(value) && value.length <= max, "collection exceeds contract limit");
  return value;
}
export function rect(value) {
  record(value, ["left", "top", "right", "bottom"]);
  for (const edge of Object.values(value)) number(edge, -1_000_000, 1_000_000);
  requireMob(value.left <= value.right && value.top <= value.bottom, "inverted bounds");
  return value;
}
export function contains(bounds, x, y) {
  return Number.isFinite(x) && Number.isFinite(y) && x >= bounds.left && x <= bounds.right
    && y >= bounds.top && y <= bounds.bottom;
}
export function uniqueBy(values, key) {
  const result = new Map();
  for (const value of values) {
    requireMob(value !== null && typeof value === "object" && Object.hasOwn(value, key), `missing ${key}`);
    if (result.has(value[key])) throw new MobContractError(`duplicate ${key}`);
    result.set(value[key], value);
  }
  return result;
}
// Only remember graphs we have walked to completion. A caller may have
// shallow-frozen a record that still contains mutable children.
const deeplyFrozen = new WeakSet();
export function isDeeplyFrozen(value) {
  return deeplyFrozen.has(value);
}
export function freezeDeep(value) {
  if (value && typeof value === "object" && !deeplyFrozen.has(value)) {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
    deeplyFrozen.add(value);
  }
  return value;
}
