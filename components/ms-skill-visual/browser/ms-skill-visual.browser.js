/*! ms-skill-visual classic browser entry. Generated; edit src/. */
(function(){
"use strict";
/** Logical FSDB path of content/[FSDB]adventure. The container root is the content directory. */
const ADVENTURE_DATABASE_PATH = "adventure";

/** Shared immutable Content read pool (8 concurrent reads per resource client). */
const RESOURCE_READ_CONCURRENCY = 8;
// Both classic component bundles include this small module. Store the pool on
// the Window under a global symbol so ms-field and ms-avatar still share one
// client-scoped concurrency/deduplication boundary regardless of script order.
const RESOURCE_POOLS_SYMBOL = Symbol.for("adventure-island.resource-read-pools.v1");
const resourcePools = globalThis[RESOURCE_POOLS_SYMBOL] instanceof WeakMap
  ? globalThis[RESOURCE_POOLS_SYMBOL]
  : new WeakMap();
if (globalThis[RESOURCE_POOLS_SYMBOL] === undefined) {
  Object.defineProperty(globalThis, RESOURCE_POOLS_SYMBOL, {
    value: resourcePools,
    configurable: false,
    enumerable: false,
    writable: false,
  });
}

function resourcePool(client) {
  let pool = resourcePools.get(client);
  if (pool !== undefined) return pool;
  pool = { active: 0, queue: [], entries: new Map() };
  resourcePools.set(client, pool);
  return pool;
}

function pumpResourcePool(pool) {
  while (pool.active < RESOURCE_READ_CONCURRENCY && pool.queue.length > 0) {
    const task = pool.queue.shift();
    pool.active += 1;
    void task().finally(() => {
      pool.active -= 1;
      pumpResourcePool(pool);
    });
  }
}

function cancelledResourceRead() {
  return Object.assign(new Error("content request cancelled"), {
    code: "CONTENT_CANCELLED",
    name: "AbortError",
  });
}

function waitForSharedResource(promise, signal) {
  if (signal?.aborted) return Promise.reject(cancelledResourceRead());
  if (signal === undefined) return promise;
  return new Promise((resolve, reject) => {
    const abort = () => reject(cancelledResourceRead());
    signal.addEventListener("abort", abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

function readSharedResource(client, namespace, key, contentVersion, signal) {
  if (client === null || typeof client !== "object" || typeof client.resource !== "function") {
    return Promise.reject(Object.assign(new Error("missing resource client"), { code: "CONTENT_UNAVAILABLE" }));
  }
  const pool = resourcePool(client);
  const identity = `${ADVENTURE_DATABASE_PATH}\0${namespace}\0${key}\0${contentVersion}`;
  let entry = pool.entries.get(identity);
  if (entry === undefined) {
    let resolveEntry;
    let rejectEntry;
    const promise = new Promise((resolve, reject) => {
      resolveEntry = resolve;
      rejectEntry = reject;
    });
    entry = { promise };
    pool.entries.set(identity, entry);
    pool.queue.push(async () => {
      try {
        resolveEntry(await client.resource(ADVENTURE_DATABASE_PATH, namespace, key, contentVersion));
      } catch (error) {
        if (pool.entries.get(identity) === entry) pool.entries.delete(identity);
        rejectEntry(error);
      }
    });
    pumpResourcePool(pool);
  }
  return waitForSharedResource(entry.promise, signal);
}

const SKILL_VISUAL_LIMITS = Object.freeze({
  maxActions: 40,
  maxFramesPerClip: 64,
  maxDimension: 2048,
  maxDecodedPixelsPerFrame: 4_194_304,
  maxPlanBytes: 262_144,
  maxIdentifierLength: 255,
});

const CONTENT_VERSION = /^sha256:[0-9a-f]{64}$/u;
const MODES = new Set(["loop", "hold"]);

function object(value, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
  return value;
}

function exactKeys(value, allowed, label) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new TypeError(`${label}.${key} is not allowed`);
  }
}

function identifier(value, label) {
  if (typeof value !== "string" || value.length === 0 || value.length > SKILL_VISUAL_LIMITS.maxIdentifierLength) {
    throw new TypeError(`${label} must be a bounded non-empty string`);
  }
  return value;
}

function pair(value, label) {
  if (!Array.isArray(value) || value.length !== 2
    || value.some((part) => !Number.isInteger(part))) {
    throw new TypeError(`${label} must be an integer pair`);
  }
  return value;
}

function frame(value, label) {
  object(value, label);
  exactKeys(value, ["durationMs", "width", "height", "origin", "resource"], label);
  if (!Number.isInteger(value.durationMs) || value.durationMs <= 0 || value.durationMs > 600_000) {
    throw new TypeError(`${label}.durationMs is invalid`);
  }
  for (const key of ["width", "height"]) {
    if (!Number.isInteger(value[key]) || value[key] <= 0 || value[key] > SKILL_VISUAL_LIMITS.maxDimension) {
      throw new TypeError(`${label}.${key} is invalid`);
    }
  }
  if (value.width * value.height > SKILL_VISUAL_LIMITS.maxDecodedPixelsPerFrame) {
    throw new TypeError(`${label} exceeds the decoded-pixel budget`);
  }
  pair(value.origin, `${label}.origin`);
  object(value.resource, `${label}.resource`);
  exactKeys(value.resource, ["namespace", "key", "contentVersion"], `${label}.resource`);
  identifier(value.resource.namespace, `${label}.resource.namespace`);
  identifier(value.resource.key, `${label}.resource.key`);
  if (!CONTENT_VERSION.test(value.resource.contentVersion ?? "")) {
    throw new TypeError(`${label}.resource.contentVersion is invalid`);
  }
  return value;
}

function validateVisualClip(value, label = "clip") {
  object(value, label);
  exactKeys(value, ["sourceFacing", "playback", "frames"], label);
  if (value.sourceFacing !== "left") throw new TypeError(`${label}.sourceFacing must be left`);
  object(value.playback, `${label}.playback`);
  exactKeys(value.playback, ["mode"], `${label}.playback`);
  if (!MODES.has(value.playback.mode)) throw new TypeError(`${label}.playback.mode is invalid`);
  if (!Array.isArray(value.frames) || value.frames.length === 0
    || value.frames.length > SKILL_VISUAL_LIMITS.maxFramesPerClip) {
    throw new TypeError(`${label}.frames is outside the frame budget`);
  }
  value.frames.forEach((item, index) => frame(item, `${label}.frames[${index}]`));
  return value;
}

function validateMorphRenderData(value) {
  object(value, "ms-morph data");
  exactKeys(value, ["actions"], "ms-morph data");
  object(value.actions, "ms-morph data.actions");
  const actions = Object.entries(value.actions);
  if (actions.length === 0 || actions.length > SKILL_VISUAL_LIMITS.maxActions) {
    throw new TypeError("ms-morph data.actions is outside the action budget");
  }
  for (const [name, clip] of actions) {
    identifier(name, "ms-morph action name");
    validateVisualClip(clip, `ms-morph data.actions.${name}`);
  }
  return value;
}

function validateEffectRenderData(value) {
  object(value, "ms-effect data");
  exactKeys(value, ["clip"], "ms-effect data");
  validateVisualClip(value.clip, "ms-effect data.clip");
  return value;
}

function integerAttr(attrs, name, { min = Number.MIN_SAFE_INTEGER } = {}) {
  if (typeof attrs[name] !== "string" || !/^-?(?:0|[1-9]\d*)$/u.test(attrs[name])) {
    throw new TypeError(`${name} must be a canonical integer string`);
  }
  const value = Number(attrs[name]);
  if (!Number.isSafeInteger(value) || value < min) throw new TypeError(`${name} is outside its integer range`);
}

function decimalAttr(attrs, name) {
  if (typeof attrs[name] !== "string" || !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(attrs[name])
    || !Number.isFinite(Number(attrs[name]))) {
    throw new TypeError(`${name} must be a canonical finite decimal string`);
  }
}

function commonVisualAttrs(attrs, label) {
  if (attrs.facing !== "left" && attrs.facing !== "right") throw new TypeError(`${label}.facing is invalid`);
  integerAttr(attrs, "frame-index", { min: 0 });
  integerAttr(attrs, "elapsed-ms", { min: 0 });
  if (attrs.visible !== "true" && attrs.visible !== "false") throw new TypeError(`${label}.visible is invalid`);
}

function validateMorphAttrs(attrs) {
  object(attrs, "ms-morph attrs");
  exactKeys(attrs, ["action", "facing", "frame-index", "elapsed-ms", "visible"], "ms-morph attrs");
  identifier(attrs.action, "ms-morph attrs.action");
  commonVisualAttrs(attrs, "ms-morph attrs");
  return attrs;
}

function validateEffectAttrs(attrs) {
  object(attrs, "ms-effect attrs");
  exactKeys(attrs, ["world-x", "world-y", "stack-rank", "visible", "facing", "frame-index", "elapsed-ms"], "ms-effect attrs");
  decimalAttr(attrs, "world-x");
  decimalAttr(attrs, "world-y");
  integerAttr(attrs, "stack-rank");
  commonVisualAttrs(attrs, "ms-effect attrs");
  return attrs;
}

function validateSkillPresentationPlan(value) {
  object(value, "SkillPresentationPlan");
  exactKeys(value, ["schemaVersion", "contentHash", "form", "skills"], "SkillPresentationPlan");
  if (value.schemaVersion !== 1) throw new TypeError("SkillPresentationPlan.schemaVersion must be 1");
  if (!CONTENT_VERSION.test(value.contentHash ?? "")) throw new TypeError("SkillPresentationPlan.contentHash is invalid");
  object(value.form, "SkillPresentationPlan.form");
  exactKeys(value.form, ["skillId", "morphId", "body"], "SkillPresentationPlan.form");
  if (value.form.skillId !== "5121003" || value.form.morphId !== "1001") {
    throw new TypeError("SkillPresentationPlan.form identity is invalid");
  }
  validateMorphRenderData(value.form.body);
  object(value.skills, "SkillPresentationPlan.skills");
  const expected = new Set(["5121001", "5121004"]);
  if (Object.keys(value.skills).length !== expected.size
    || Object.keys(value.skills).some((key) => !expected.has(key))) {
    throw new TypeError("SkillPresentationPlan.skills must contain exactly 5121001 and 5121004");
  }
  for (const [skillId, skill] of Object.entries(value.skills)) {
    object(skill, `SkillPresentationPlan.skills.${skillId}`);
    exactKeys(skill, ["requiresForm", "bodyAction", "effect"], `SkillPresentationPlan.skills.${skillId}`);
    if (skillId === "5121004" && skill.requiresForm !== "1001") {
      throw new TypeError("5121004.requiresForm must be 1001");
    }
    if (skillId === "5121001" && skill.requiresForm !== undefined) {
      throw new TypeError("5121001 must not require a form");
    }
    identifier(skill.bodyAction, `${skillId}.bodyAction`);
    if (!value.form.body.actions[skill.bodyAction]) {
      throw new TypeError(`${skillId}.bodyAction is missing from the morph body`);
    }
    object(skill.effect, `${skillId}.effect`);
    exactKeys(skill.effect, ["branch", "follow", "paintRelation", "clip"], `${skillId}.effect`);
    if (skill.effect.branch !== "effect" || skill.effect.follow !== "player") {
      throw new TypeError(`${skillId}.effect branch/follow is invalid`);
    }
    const expectedRelation = skillId === "5121001" ? "before-player" : "after-player";
    if (skill.effect.paintRelation !== expectedRelation) {
      throw new TypeError(`${skillId}.effect.paintRelation must be ${expectedRelation}`);
    }
    validateVisualClip(skill.effect.clip, `${skillId}.effect.clip`);
  }
  const bytes = new TextEncoder().encode(JSON.stringify(value)).length;
  if (bytes > SKILL_VISUAL_LIMITS.maxPlanBytes) throw new TypeError("SkillPresentationPlan exceeds its byte budget");
  return value;
}

const BaseHTMLElement = globalThis.HTMLElement ?? class {};

function numberAttribute(element, name, fallback = 0) {
  const value = Number(element.getAttribute(name));
  return Number.isFinite(value) ? value : fallback;
}

class MsFrameVisual extends BaseHTMLElement {
  constructor() {
    super();
    this._context = null;
    this._data = null;
    this._connected = false;
    this._epoch = 0;
    this._abort = null;
    this._bitmap = null;
    if (typeof this.attachShadow === "function") {
      const shadow = this.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = `
        :host { position:absolute; display:block; width:0; height:0; overflow:visible; pointer-events:none; visibility:hidden; }
        .stage { position:absolute; left:0; top:0; width:0; height:0; transform-origin:0 0; }
        canvas { position:absolute; display:block; image-rendering:pixelated; image-rendering:crisp-edges; }
      `;
      this._stage = document.createElement("div");
      this._stage.className = "stage";
      this._canvas = document.createElement("canvas");
      this._canvas.setAttribute("aria-hidden", "true");
      this._stage.append(this._canvas);
      shadow.append(style, this._stage);
    }
  }

  connectedCallback() {
    this._connected = true;
    this._syncPlacement();
    this._requestPaint();
  }

  disconnectedCallback() {
    this._connected = false;
    this._cancelPaint();
    this._disposeBitmap();
  }

  attributeChangedCallback(_name, oldValue, newValue) {
    if (oldValue === newValue) return;
    this._syncPlacement();
    this._requestPaint();
  }

  receiveRenderContext(context) {
    if (this._context && this._context !== context) return;
    this._context = context;
    this._requestPaint();
  }

  receiveRenderData(data) {
    try {
      this._data = this._validateData(data);
      this.removeAttribute("data-render-error");
      this._requestPaint();
    } catch (error) {
      this._data = null;
      this._cancelPaint();
      this._clear();
      this.setAttribute("data-render-state", "invalid");
      this.setAttribute("data-render-error", error instanceof Error ? error.message : String(error));
    }
  }

  _validateData(data) { return data; }
  _validateAttrs() { return null; }
  _clip() { return null; }

  _syncPlacement() {
    if (!this.style) return;
    const isEffect = this.localName === "ms-effect";
    if (isEffect) {
      this.style.left = `${numberAttribute(this, "world-x")}px`;
      this.style.top = `${numberAttribute(this, "world-y")}px`;
      this.style.zIndex = String(Math.trunc(numberAttribute(this, "stack-rank", 1)));
    }
    this.style.visibility = this.getAttribute("visible") === "true" ? "visible" : "hidden";
  }

  _cancelPaint() {
    this._epoch += 1;
    this._abort?.abort();
    this._abort = null;
  }

  _disposeBitmap() {
    this._bitmap?.close?.();
    this._bitmap = null;
  }

  _clear() {
    if (!this._canvas) return;
    this._canvas.width = 1;
    this._canvas.height = 1;
    this._canvas.getContext("2d")?.clearRect(0, 0, 1, 1);
    this._disposeBitmap();
  }

  _requestPaint() {
    if (!this._connected || !this._canvas || !this._context || !this._data) return;
    try {
      this._validateAttrs();
    } catch (error) {
      this._cancelPaint();
      this._clear();
      this.setAttribute("data-render-state", "invalid");
      this.setAttribute("data-render-error", error instanceof Error ? error.message : String(error));
      return;
    }
    const clip = this._clip();
    if (!clip) { this._clear(); return; }
    const index = Math.trunc(numberAttribute(this, "frame-index", 0));
    if (index < 0 || index >= clip.frames.length) {
      this._clear();
      this.setAttribute("data-render-state", "invalid");
      this.setAttribute("data-render-error", "frame-index is outside the active clip");
      return;
    }
    const frame = clip.frames[index];
    this._cancelPaint();
    const epoch = this._epoch;
    const abort = new AbortController();
    this._abort = abort;
    queueMicrotask(() => void this._paintFrame(clip, frame, index, epoch, abort));
  }

  async _paintFrame(clip, frame, index, epoch, abort) {
    let bitmap = null;
    try {
      const resource = await readSharedResource(
        this._context.resources,
        frame.resource.namespace,
        frame.resource.key,
        frame.resource.contentVersion,
        abort.signal,
      );
      if (abort.signal.aborted || epoch !== this._epoch || !this._connected) return;
      const mime = typeof resource.mime === "string" ? resource.mime : "image/png";
      bitmap = await createImageBitmap(new Blob([resource.bytes], { type: mime }));
      if (abort.signal.aborted || epoch !== this._epoch || !this._connected) return;
      if (bitmap.width !== frame.width || bitmap.height !== frame.height) {
        throw new Error(`decoded frame is ${bitmap.width}x${bitmap.height}, expected ${frame.width}x${frame.height}`);
      }
      const context = this._canvas.getContext("2d", { alpha: true });
      this._canvas.width = frame.width;
      this._canvas.height = frame.height;
      this._canvas.style.left = `${-frame.origin[0]}px`;
      this._canvas.style.top = `${-frame.origin[1]}px`;
      const facing = this.getAttribute("facing") ?? "left";
      this._stage.style.transform = facing === clip.sourceFacing ? "" : "scaleX(-1)";
      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, frame.width, frame.height);
      context.drawImage(bitmap, 0, 0);
      this._disposeBitmap();
      this._bitmap = bitmap;
      bitmap = null;
      this.setAttribute("data-render-state", "ready");
      this.setAttribute("data-frame", String(index));
      this.removeAttribute("data-render-error");
    } catch (error) {
      if (abort.signal.aborted || epoch !== this._epoch) return;
      this._clear();
      this.setAttribute("data-render-state", "error");
      this.setAttribute("data-render-error", error instanceof Error ? error.message : String(error));
    } finally {
      bitmap?.close?.();
      if (this._abort === abort) this._abort = null;
    }
  }
}

class MsMorph extends MsFrameVisual {
  static get observedAttributes() { return ["action", "facing", "frame-index", "elapsed-ms", "visible"]; }
  _validateData(data) { return validateMorphRenderData(data); }
  _validateAttrs() { return validateMorphAttrs(Object.fromEntries(this.constructor.observedAttributes.map((name) => [name, this.getAttribute(name)]))); }
  _clip() { return this._data?.actions[this.getAttribute("action") ?? "stand"] ?? null; }
}

class MsEffect extends MsFrameVisual {
  static get observedAttributes() {
    return ["world-x", "world-y", "stack-rank", "visible", "facing", "frame-index", "elapsed-ms"];
  }
  _validateData(data) { return validateEffectRenderData(data); }
  _validateAttrs() { return validateEffectAttrs(Object.fromEntries(this.constructor.observedAttributes.map((name) => [name, this.getAttribute(name)]))); }
  _clip() { return this._data?.clip ?? null; }
}

if (globalThis.customElements) {
  if (!customElements.get("ms-morph")) customElements.define("ms-morph", MsMorph);
  if (!customElements.get("ms-effect")) customElements.define("ms-effect", MsEffect);
}
})();
