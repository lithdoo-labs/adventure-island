import { readSharedResource } from "../../ms-field/src/resource-read-pool.mjs";
import { DecodedResourceOwner } from "../../ms-avatar/src/decoded-resource-owner.mjs";
import { createPaintCoordinator } from "../../ms-avatar/src/paint-coordinator.mjs";
import { validateEffectAttrs, validateEffectData, validateMorphAttrs, validateMorphData } from "./validate.mjs";

const HTMLElementBase = globalThis.HTMLElement ?? class {};

function covers(declared, bitmap) {
  return bitmap.width === declared.width && bitmap.height === declared.height;
}

function placement(frame, facing, sourceFacing) {
  const mirror = facing !== sourceFacing;
  const originX = frame.origin[0];
  const originY = frame.origin[1];
  const left = mirror ? -(frame.width - originX) : -originX;
  return { left, top: -originY, width: frame.width, height: frame.height, mirror };
}

class SkillSprite extends HTMLElementBase {
  constructor(kind) {
    super();
    this._kind = kind;
    this._context = null;
    this._data = null;
    this._connected = false;
    this._coordinator = createPaintCoordinator();
    this._owner = new DecodedResourceOwner({
      isConnected: () => this._connected === true && this._context !== null,
      readResource: (resource, signal) => readSharedResource(
        this._context.resources,
        resource.namespace,
        resource.key,
        resource.contentVersion,
        signal,
        true,
      ),
      covers,
      rememberFailures: true,
    });
    this._leaseToken = null;
    this._leaseHost = null;
    this._hasPaint = false;
    if (typeof this.attachShadow === "function") {
      const shadow = this.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = ":host{display:block;position:absolute;width:0;height:0;overflow:visible;pointer-events:none}canvas{position:absolute;image-rendering:pixelated}";
      this._canvas = document.createElement("canvas");
      this._stage = document.createElement("canvas");
      shadow.append(style, this._canvas);
    }
  }

  connectedCallback() {
    this._connected = true;
    this._schedule();
  }

  disconnectedCallback() {
    this._connected = false;
    this._coordinator.invalidate();
    if (this._kind === "morph" && this._leaseToken !== null) {
      const snapshot = this._hasPaint ? { canvas: this._canvas, facing: this.getAttribute("facing") } : null;
      const host = this._leaseHost ?? this.parentElement;
      host?.releaseBodyVisualLease?.(this._leaseToken, snapshot);
      this._leaseToken = null;
      this._leaseHost = null;
    }
    this._owner.dispose();
  }

  receiveRenderContext(context) {
    if (this._context && this._context !== context) return;
    this._context = context;
    this._schedule();
  }

  receiveRenderData(data) {
    try {
      this._data = this._kind === "morph" ? validateMorphData(data) : validateEffectData(data);
      const used = new Set();
      const frames = this._kind === "morph"
        ? Object.values(this._data.actions).flatMap((action) => action.frames)
        : this._data.clip.frames;
      for (const frame of frames) used.add(this._owner.resourceKey(frame.resource));
      this._owner.retain(used);
      this.removeAttribute("data-render-error");
      this._schedule();
    } catch (error) {
      this._coordinator.invalidate();
      this._data = null;
      this.setAttribute("data-render-state", "invalid");
      this.setAttribute("data-render-error", error instanceof Error ? error.message : "invalid");
    }
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue === newValue) return;
    if (name === "elapsed-ms") {
      this.setAttribute("data-elapsed-ms", newValue ?? "");
      return;
    }
    if (name === "world-x" || name === "world-y" || name === "stack-rank" || name === "visible") {
      this._placeHost();
      return;
    }
    this._coordinator.invalidate();
    this._schedule();
  }

  diagnostics() {
    return Object.freeze({
      state: this.getAttribute("data-render-state"),
      paintRequests: this._coordinator.requests,
      cache: this._owner.stats(),
    });
  }

  _placeHost() {
    if (!this._canvas || this._kind !== "effect") return;
    const visible = this.getAttribute("visible") !== "false";
    this._canvas.style.display = visible ? "block" : "none";
  }

  _schedule() {
    if (!this._connected) return;
    this._coordinator.request((epoch) => this._paint(epoch));
  }

  _selection() {
    if (!this._data) return null;
    if (this._kind === "morph") {
      const attrs = validateMorphAttrs({
        action: this.getAttribute("action"),
        facing: this.getAttribute("facing"),
        "frame-index": this.getAttribute("frame-index"),
        "elapsed-ms": this.getAttribute("elapsed-ms"),
      }, this._data);
      const action = this._data.actions[attrs.action];
      return { frame: action.frames[attrs.frameIndex], facing: attrs.facing, sourceFacing: action.sourceFacing, action: attrs.action };
    }
    const attrs = validateEffectAttrs({
      "world-x": this.getAttribute("world-x"),
      "world-y": this.getAttribute("world-y"),
      "stack-rank": this.getAttribute("stack-rank"),
      visible: this.getAttribute("visible"),
      facing: this.getAttribute("facing"),
      "frame-index": this.getAttribute("frame-index"),
      "elapsed-ms": this.getAttribute("elapsed-ms"),
    }, this._data);
    return { frame: this._data.clip.frames[attrs.frameIndex], facing: attrs.facing, sourceFacing: this._data.clip.sourceFacing };
  }

  _paint(epoch) {
    let selection;
    try {
      selection = this._selection();
    } catch (error) {
      if (!this._coordinator.matches(epoch)) return;
      this.setAttribute("data-render-state", this._hasPaint ? "stale" : "error");
      this.setAttribute("data-render-error", error instanceof Error ? error.message : "invalid");
      return;
    }
    if (!selection || !this._context) {
      this.setAttribute("data-render-state", "loading");
      return;
    }
    if (this._kind === "morph") this._ensureLease();
    const entry = this._owner.acquire(selection.frame);
    this.setAttribute("data-render-state", this._hasPaint ? "loading" : "loading");
    entry.promise.then((bitmap) => {
      this._owner.unpin(entry);
      if (!this._coordinator.matches(epoch) || !this._connected) return;
      this._draw(selection, bitmap);
      this._hasPaint = true;
      this.setAttribute("data-render-state", "ready");
      this.removeAttribute("data-render-error");
      if (this._kind === "morph" && this._leaseToken !== null) {
        this.parentElement?.commitBodyVisualLease?.(this._leaseToken);
      }
    }).catch((error) => {
      this._owner.unpin(entry);
      if (!this._coordinator.matches(epoch) || !this._connected) return;
      this.setAttribute("data-render-state", this._hasPaint ? "stale" : "error");
      this.setAttribute("data-render-error", error instanceof Error ? error.message : "resource");
      if (this._kind === "morph" && this._leaseToken !== null) {
        this.parentElement?.failBodyVisualLease?.(this._leaseToken);
      }
    });
  }

  _draw(selection, bitmap) {
    const box = placement(selection.frame, selection.facing, selection.sourceFacing);
    const stage = this._stage;
    stage.width = box.width;
    stage.height = box.height;
    const staging = stage.getContext("2d");
    staging.imageSmoothingEnabled = false;
    staging.clearRect(0, 0, box.width, box.height);
    if (box.mirror) {
      staging.translate(box.width, 0);
      staging.scale(-1, 1);
    }
    staging.drawImage(bitmap, 0, 0);
    const canvas = this._canvas;
    canvas.width = box.width;
    canvas.height = box.height;
    canvas.style.left = `${box.left}px`;
    canvas.style.top = `${box.top}px`;
    canvas.style.width = `${box.width}px`;
    canvas.style.height = `${box.height}px`;
    const context = canvas.getContext("2d");
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, box.width, box.height);
    context.drawImage(stage, 0, 0);
  }

  _ensureLease() {
    const presentation = this._data?.presentation;
    if (!presentation || this._leaseToken !== null) return;
    const host = this.parentElement;
    const token = host?.acquireBodyVisualLease?.(this, presentation);
    if (typeof token === "number") {
      this._leaseToken = token;
      this._leaseHost = host;
    }
  }
}

export class MsMorph extends SkillSprite {
  static get observedAttributes() {
    return ["action", "facing", "frame-index", "elapsed-ms"];
  }

  constructor() {
    super("morph");
  }
}

export class MsEffect extends SkillSprite {
  static get observedAttributes() {
    return ["world-x", "world-y", "stack-rank", "visible", "facing", "frame-index", "elapsed-ms"];
  }

  constructor() {
    super("effect");
  }
}

if (globalThis.customElements) {
  if (!customElements.get("ms-morph")) customElements.define("ms-morph", MsMorph);
  if (!customElements.get("ms-effect")) customElements.define("ms-effect", MsEffect);
}
