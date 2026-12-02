import { readSharedResource } from "../../ms-field/src/resource-read-pool.mjs";
import {
  validateEffectAttrs,
  validateEffectRenderData,
  validateMorphAttrs,
  validateMorphRenderData,
} from "./validate.mjs";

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

export class MsMorph extends MsFrameVisual {
  static get observedAttributes() { return ["action", "facing", "frame-index", "elapsed-ms", "visible"]; }
  _validateData(data) { return validateMorphRenderData(data); }
  _validateAttrs() { return validateMorphAttrs(Object.fromEntries(this.constructor.observedAttributes.map((name) => [name, this.getAttribute(name)]))); }
  _clip() { return this._data?.actions[this.getAttribute("action") ?? "stand"] ?? null; }
}

export class MsEffect extends MsFrameVisual {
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
