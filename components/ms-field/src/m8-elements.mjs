/** M8 retained visual components. Business authority stays in Subsystem. */
import { readSharedResource } from "./resource-read-pool.mjs";
import { viewportPaintRatio } from "./elements.mjs";

const Base = globalThis.HTMLElement ?? class {};

function shadow(element, css, child) {
  const root = element.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = css;
  root.append(style, child);
  return root;
}

function numberAttr(element, name, fallback = 0) {
  const value = Number(element.getAttribute(name));
  return Number.isFinite(value) ? value : fallback;
}

function closeBitmap(bitmap) {
  try { bitmap?.close?.(); } catch { /* presentation cleanup is best effort */ }
}

const mobPackCache = new WeakMap();

function mobPackMember(bytes, memberKey) {
  let cached = mobPackCache.get(bytes);
  if (!cached) {
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (value?.formatVersion !== 1 || !Array.isArray(value.members)) throw new TypeError("Mob pack format is invalid");
    cached = {
      members: new Map(value.members.map((member) => [member?.key, member?.body])),
      decoded: new Map(),
    };
    mobPackCache.set(bytes, cached);
  }
  const previous = cached.decoded.get(memberKey);
  if (previous) return previous;
  const body = cached.members.get(memberKey);
  if (typeof body !== "string") throw new TypeError("Mob pack member is missing");
  const binary = atob(body);
  const png = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) png[index] = binary.charCodeAt(index);
  if (png.length < 8 || png[0] !== 0x89 || png[1] !== 0x50 || png[2] !== 0x4e || png[3] !== 0x47) {
    throw new TypeError("Mob pack member is not PNG");
  }
  cached.decoded.set(memberKey, png);
  return png;
}

export class MsMob extends Base {
  static get observedAttributes() { return ["action", "facing", "frame-index", "elapsed-ms", "state"]; }

  constructor() {
    super();
    this._context = null;
    this._data = null;
    this._epoch = 0;
    this._bitmap = null;
    this._signature = null;
    this._abort = null;
    this._resourceReads = 0;
    this._paintCommits = 0;
    this._canvas = document.createElement("canvas");
    this._canvas.setAttribute("aria-hidden", "true");
    shadow(this, `:host{display:block;position:absolute;width:0;height:0;overflow:visible;pointer-events:none}
      canvas{display:block;position:absolute;image-rendering:pixelated;transform-origin:0 0}`, this._canvas);
  }

  receiveRenderContext(context) { this._context = context ?? null; }
  receiveRenderData(data) { this._data = data; this._render(); }
  connectedCallback() { this._render(); }
  attributeChangedCallback() { this._render(); }
  disconnectedCallback() {
    this._epoch += 1;
    this._abort?.abort();
    this._abort = null;
    closeBitmap(this._bitmap);
    this._bitmap = null;
    this._canvas.width = 0;
    this._canvas.height = 0;
    // A detached retained node may later be reattached after viewport culling.
    // Force an authoritative resource reload while preserving its business
    // action/frame attributes.
    this._signature = null;
  }
  diagnostics() {
    return Object.freeze({
      state: this._bitmap ? "ready" : "pending",
      signature: this._signature,
      resourceReads: this._resourceReads,
      paintCommits: this._paintCommits,
    });
  }

  _render() {
    if (!this.isConnected || !this._data?.clip?.frames?.length) return;
    const frames = this._data.clip.frames;
    const frameIndex = Math.max(0, Math.min(frames.length - 1, Math.floor(numberAttr(this, "frame-index"))));
    const frame = frames[frameIndex];
    const ref = frame?.resource;
    if (!ref || ref.namespace !== "resource.MobPack" || typeof frame.resourceMember !== "string") return;
    const signature = `${ref.contentVersion}\0${ref.key}\0${frame.resourceMember}\0${this.getAttribute("facing")}\0${this.getAttribute("state")}`;
    if (signature === this._signature) return;
    this._signature = signature;
    this._epoch += 1;
    const epoch = this._epoch;
    this._abort?.abort();
    const controller = new AbortController();
    this._abort = controller;
    void this._load(frame, signature, epoch, controller);
  }

  async _load(frame, signature, epoch, controller) {
    let bitmap = null;
    try {
      const client = this._context?.resources;
      if (!client?.resource) return;
      const resource = await readSharedResource(client, frame.resource.namespace, frame.resource.key, frame.resource.contentVersion, controller.signal);
      this._resourceReads += 1;
      if (epoch !== this._epoch || resource.contentVersion !== frame.resource.contentVersion) return;
      const png = mobPackMember(resource.bytes, frame.resourceMember);
      bitmap = await createImageBitmap(new Blob([png], { type: "image/png" }));
      if (epoch !== this._epoch || !this.isConnected || signature !== this._signature) return;
      const ratio = viewportPaintRatio(this) ?? 1;
      const width = frame.width;
      const height = frame.height;
      this._canvas.width = Math.max(1, Math.round(width * ratio));
      this._canvas.height = Math.max(1, Math.round(height * ratio));
      this._canvas.style.width = `${width}px`;
      this._canvas.style.height = `${height}px`;
      const facing = this.getAttribute("facing") ?? "right";
      const ox = Number(frame.origin?.[0] ?? 0);
      const oy = Number(frame.origin?.[1] ?? height);
      this._canvas.style.left = `${facing === "left" ? ox - width : -ox}px`;
      this._canvas.style.top = `${-oy}px`;
      const context = this._canvas.getContext("2d");
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, width, height);
      if (facing === "left") {
        context.translate(width, 0);
        context.scale(-1, 1);
      }
      context.globalAlpha = this.getAttribute("state") === "dying" ? 0.72 : 1;
      context.drawImage(bitmap, 0, 0, width, height);
      context.setTransform(1, 0, 0, 1, 0, 0);
      closeBitmap(this._bitmap);
      this._bitmap = bitmap;
      this._paintCommits += 1;
      bitmap = null;
    } catch (error) {
      if (error?.name !== "AbortError" && error?.code !== "CONTENT_CANCELLED") this.dataset.error = error?.code ?? "RESOURCE_INVALID";
    } finally {
      closeBitmap(bitmap);
      if (this._abort === controller) this._abort = null;
    }
  }
}

export class MsMorph extends Base {
  static get observedAttributes() { return ["action", "facing", "frame-index", "elapsed-ms", "state"]; }
  constructor() {
    super();
    this._data = null;
    this._canvas = document.createElement("canvas");
    this._canvas.width = 96;
    this._canvas.height = 112;
    this._canvas.style.cssText = "position:absolute;left:-48px;top:-112px;width:96px;height:112px;image-rendering:pixelated";
    shadow(this, ":host{display:block;position:absolute;width:0;height:0;overflow:visible;pointer-events:none}", this._canvas);
  }
  receiveRenderData(data) { this._data = data; this._paint(); }
  connectedCallback() { this._paint(); }
  attributeChangedCallback() { this._paint(); }
  _paint() {
    if (!this.isConnected) return;
    const ctx = this._canvas.getContext("2d");
    const elapsed = numberAttr(this, "elapsed-ms");
    const pulse = 0.75 + 0.25 * Math.sin(elapsed / 90);
    const attack = String(this.getAttribute("action") ?? "").startsWith("attack");
    ctx.clearRect(0, 0, 96, 112);
    ctx.save();
    if (this.getAttribute("facing") === "left") { ctx.translate(96, 0); ctx.scale(-1, 1); }
    ctx.globalAlpha = 0.28 * pulse;
    ctx.fillStyle = "#6ee7ff";
    ctx.beginPath(); ctx.ellipse(48, 65, attack ? 44 : 34, 46, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#d9fbff"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(48, 35, 15, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(48, 50); ctx.lineTo(48, 82); ctx.lineTo(31, 105); ctx.moveTo(48, 82); ctx.lineTo(65, 105);
    ctx.moveTo(48, 59); ctx.lineTo(attack ? 92 : 71, attack ? 44 : 70); ctx.moveTo(48, 59); ctx.lineTo(25, 72); ctx.stroke();
    ctx.restore();
  }
}

export class MsEffect extends Base {
  static get observedAttributes() { return ["kind", "age-ms", "duration-ms", "facing"]; }
  constructor() {
    super();
    this._data = null;
    this._canvas = document.createElement("canvas");
    this._canvas.width = 180; this._canvas.height = 120;
    this._canvas.style.cssText = "position:absolute;left:-90px;top:-90px;width:180px;height:120px";
    shadow(this, ":host{display:block;position:absolute;width:0;height:0;overflow:visible;pointer-events:none}canvas{image-rendering:pixelated}", this._canvas);
  }
  receiveRenderData(data) { this._data = data; this._paint(); }
  connectedCallback() { this._paint(); }
  attributeChangedCallback() { this._paint(); }
  _paint() {
    if (!this.isConnected) return;
    const ctx = this._canvas.getContext("2d");
    const age = Math.max(0, numberAttr(this, "age-ms"));
    const duration = Math.max(1, numberAttr(this, "duration-ms", 600));
    const t = Math.min(1, age / duration);
    const kind = this.getAttribute("kind") ?? "hit";
    ctx.clearRect(0, 0, 180, 120); ctx.save();
    ctx.globalAlpha = 1 - t;
    ctx.translate(90, 70);
    if (this.getAttribute("facing") === "left") ctx.scale(-1, 1);
    ctx.strokeStyle = kind === "dragon-strike" ? "#38bdf8" : kind === "gold-finger" ? "#facc15" : "#ffffff";
    ctx.lineWidth = Math.max(2, 9 * (1 - t));
    if (kind === "dragon-strike") {
      ctx.beginPath(); ctx.moveTo(-75, 20); ctx.bezierCurveTo(-25, -65, 30, 35, 80, -25); ctx.stroke();
      ctx.beginPath(); ctx.arc(70, -27, 12 + t * 8, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(0, 0, 18 + 58 * t, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-70, 0); ctx.lineTo(70, 0); ctx.moveTo(0, -45); ctx.lineTo(0, 45); ctx.stroke();
    }
    ctx.restore();
  }
}

export class MsCombatNumber extends Base {
  static get observedAttributes() { return ["kind", "age-ms", "duration-ms"]; }
  constructor() {
    super();
    this._data = null;
    this._label = document.createElement("span");
    shadow(this, `:host{display:block;position:absolute;width:0;height:0;overflow:visible;pointer-events:none}
      span{position:absolute;left:0;top:0;transform:translate(-50%,-50%);white-space:nowrap;font:900 22px/1 monospace;
      color:#fff;text-shadow:-2px 0 #111,0 2px #111,2px 0 #111,0 -2px #111}`, this._label);
  }
  receiveRenderData(data) { this._data = data; this._paint(); }
  connectedCallback() { this._paint(); }
  attributeChangedCallback() { this._paint(); }
  _paint() {
    if (!this.isConnected || !this._data) return;
    const age = Math.max(0, numberAttr(this, "age-ms"));
    const duration = Math.max(1, numberAttr(this, "duration-ms", 1000));
    const t = Math.min(1, age / duration);
    this._label.textContent = this.getAttribute("kind") === "miss" ? "MISS" : String(this._data.amount);
    this._label.style.color = this.getAttribute("kind") === "miss" ? "#e5e7eb" : "#ffef67";
    this._label.style.opacity = String(t < 0.4 ? 1 : Math.max(0, (1 - t) / 0.6));
    this._label.style.transform = `translate(-50%,${-50 - 34 * t}%)`;
  }
}

export class MsNameplate extends Base {
  static get observedAttributes() { return ["state"]; }
  constructor() {
    super();
    this._data = null;
    this._box = document.createElement("div");
    this._name = document.createElement("span");
    this._bar = document.createElement("i");
    this._fill = document.createElement("b");
    this._label = document.createElement("em");
    this._bar.append(this._fill);
    this._box.append(this._name, this._bar, this._label);
    shadow(this, `:host{display:block;position:absolute;width:0;height:0;overflow:visible;pointer-events:none;color:#fff;font:12px sans-serif}
      div{position:absolute;left:0;top:8px;transform:translateX(-50%);text-align:center;white-space:nowrap;text-shadow:1px 1px #000}
      i{display:inline-block;width:56px;height:5px;border:1px solid #111;background:#350b0b;vertical-align:middle}b{display:block;height:100%;background:#ef4444}
      em{font-style:normal;margin-left:4px;font-size:10px}`, this._box);
  }
  receiveRenderData(data) { this._data = data; this._paint(); }
  connectedCallback() { this._paint(); }
  attributeChangedCallback() { this._paint(); }
  _paint() {
    if (!this.isConnected || !this._data) return;
    this._name.textContent = `${this._data.text} `;
    const gauge = Math.max(0, Math.min(1, Number(this._data.gauge)));
    this._fill.style.width = `${gauge * 100}%`;
    this._label.textContent = this._data.label ?? "";
    this._box.style.opacity = this.getAttribute("state") === "dying" ? "0.6" : "1";
  }
}

function defineM8Elements() {
  if (typeof customElements === "undefined") return;
  for (const [tag, ctor] of [
    ["ms-mob", MsMob], ["ms-morph", MsMorph], ["ms-effect", MsEffect],
    ["ms-combat-number", MsCombatNumber], ["ms-nameplate", MsNameplate],
  ]) if (customElements.get(tag) === undefined) customElements.define(tag, ctor);
}

defineM8Elements();
