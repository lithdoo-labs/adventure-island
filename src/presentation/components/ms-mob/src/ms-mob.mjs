import { getRenderResourceService } from "../../../../../msc/components/ms-field/src/render-resource-service.mjs";
import { renderPreparationSuspended } from "../../../../../msc/components/ms-field/src/render-preparation.mjs";
import { createPaintCoordinator } from "../../../../../msc/components/ms-avatar/src/paint-coordinator.mjs";
import { validateMobData, validateMobAttrs, collectMobRenderResources } from "./validate.mjs";

const MobHTMLElement = globalThis.HTMLElement ?? class {};

/** Origin-anchored sprite. No simulation clock, player screenshot lease or body events. */
export class MsMob extends MobHTMLElement {
  static get observedAttributes() { return ["action", "facing", "frame-index", "elapsed-ms", "opacity"]; }
  constructor() {
    super();
    this._connected = false; this._context = null; this._data = null;
    this._signature = null; this._painted = null; this._lease = null;
    this._error = null; this._coordinator = createPaintCoordinator(); this._paints = 0;
    if (this.attachShadow) {
      const shadow = this.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = ":host{display:block;position:absolute;width:0;height:0;overflow:visible;pointer-events:none}canvas{position:absolute;image-rendering:pixelated}";
      this._canvas = document.createElement("canvas"); this._canvas.setAttribute("aria-hidden", "true");
      shadow.append(style, this._canvas);
    }
  }
  connectedCallback() { this._connected = true; this._schedule(); }
  disconnectedCallback() { this._connected = false; this.cancelRenderPreparation(); this._clear(); }
  receiveRenderContext(context) {
    if (this._context && this._context !== context) return;
    this._context = context; this._schedule();
  }
  receiveRenderData(data) {
    try {
      validateMobData(data);
      const signature = JSON.stringify(data);
      if (signature === this._signature) return;
      this.cancelRenderPreparation(); this._clear();
      this._data = structuredClone(data); this._preparationResources = collectMobRenderResources(this._data).map(d => ({ ...d, mime: 'image/png' }));
      this._signature = signature; this._error = null;
      this.removeAttribute("data-render-error"); this.setAttribute("data-render-state", "loading"); this._schedule();
    } catch (error) {
      this.cancelRenderPreparation(); this._data = null; this._signature = null; this._clear(); this._fail(error, "invalid");
    }
  }
  attributeChangedCallback(name, oldValue, value) {
    if (oldValue === value) return;
    if ((name === "elapsed-ms" || name === "opacity") && this._data) {
      if (!this._attrsQueued) {
        this._attrsQueued = true;
        queueMicrotask(() => {
          this._attrsQueued = false;
          if (!this._data || !this._connected || renderPreparationSuspended(this) || this._error) return;
          try { this._canvas.style.opacity = String(this._selection().attrs.opacity / 255); }
          catch (error) { this._fail(error, "invalid"); }
        });
      }
      return;
    }
    this._schedule();
  }
  getRenderPreparation() {
    return { state: this.getAttribute("data-render-state"), resources: this._data ? this._preparationResources : [], error: this._error };
  }
  cancelRenderPreparation({ suspend = false, token } = {}) {
    if (suspend) this._renderSuspension = token;
    this._coordinator.invalidate(); this._lease?.release(); this._lease = null; this._painted = null;
  }
  retryRenderPreparation() {
    this.cancelRenderPreparation(); this._renderSuspension = null; this._error = null;
    if (!this._data) { this._fail(new Error("missing valid Mob data"), "invalid"); return; }
    this.removeAttribute("data-render-error"); this.setAttribute("data-render-state", "loading"); this._schedule();
  }
  diagnostics() { return { state: this.getAttribute("data-render-state"), paints: this._paints, requests: this._coordinator.requests }; }
  _clear() { if (this._canvas) this._canvas.width = this._canvas.height = 0; }
  _selection() {
    const attrs = Object.fromEntries(MsMob.observedAttributes.filter((name) => this.hasAttribute(name)).map((name) => [name, this.getAttribute(name)]));
    const parsed = validateMobAttrs(attrs, this._data), action = this._data.actions[parsed.action];
    return { attrs: parsed, frame: action.frames[parsed.frameIndex],
      mirror: this._data.mirroring === "directional" && parsed.facing !== action.sourceFacing };
  }
  _fail(error, state = "error") {
    this.cancelRenderPreparation(); this._error = error.message ?? String(error);
    this.setAttribute("data-render-error", this._error); this.setAttribute("data-render-state", state);
  }
  _schedule() {
    if (!this._connected || renderPreparationSuspended(this) || this._error) return;
    if (!this._data || !this._context) { this.setAttribute("data-render-state", "loading"); return; }
    this._coordinator.request((epoch) => this._paint(epoch));
  }
  _paint(epoch) {
    if (!this._connected || renderPreparationSuspended(this) || this._error) return;
    let lease;
    try {
      const { attrs, frame, mirror } = this._selection();
      const signature = JSON.stringify([frame, mirror]);
      this._canvas.style.opacity = String(attrs.opacity / 255);
      if (signature === this._painted) return;
      this._lease?.release();
      lease = getRenderResourceService(this._context.resources).acquire(frame.resource,
        { width: frame.width, height: frame.height, exactSize: true, mime: "image/png", priority: true });
      this._lease = lease;
      if (!lease.bitmap) this.setAttribute("data-render-state", "loading");
      lease.ready.then((bitmap) => {
        if (!this._connected || !this._coordinator.matches(epoch) || this._lease !== lease) return;
        const canvas = this._canvas;
        canvas.width = frame.width; canvas.height = frame.height;
        canvas.style.left = `${mirror ? frame.origin[0] - frame.width : -frame.origin[0]}px`;
        canvas.style.top = `${-frame.origin[1]}px`;
        const ctx = canvas.getContext("2d"); ctx.imageSmoothingEnabled = false;
        if (mirror) { ctx.translate(frame.width, 0); ctx.scale(-1, 1); }
        ctx.drawImage(bitmap, 0, 0); this._paints++; this._painted = signature;
        this.removeAttribute("data-render-error"); this.setAttribute("data-render-state", "ready");
      }).catch((error) => {
        if (this._connected && this._coordinator.matches(epoch) && this._lease === lease) this._fail(error);
      });
    } catch (error) { if (this._coordinator.matches(epoch)) this._fail(error); }
  }
}

if (globalThis.customElements && !customElements.get("ms-mob")) customElements.define("ms-mob", MsMob);
