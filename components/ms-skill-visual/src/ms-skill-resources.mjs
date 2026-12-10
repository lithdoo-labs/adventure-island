import { acquireManifest } from './handoff-cache.mjs';
import { collectRenderResources } from "../../ms-field/src/render-preparation.mjs";
import { validateSkillResources } from "./skill-resource-cache.mjs";

const SkillResourcesHTMLElement = globalThis.HTMLElement ?? class {};

/** Invisible preparation owner; no action clock, body readiness or skill rules. */
export class MsSkillResources extends SkillResourcesHTMLElement {
  constructor() {
    super();
    this._context = null;
    this._data = null;
    this._lease = null;
    this._connected = false;
    this._generation = 0;
    this._signature = null;
  }
  getRenderPreparation() {
    return { state: this.getAttribute("data-resource-state"), resources: collectRenderResources(this._data),
      error: this.getAttribute("data-render-error") ?? this.getAttribute("data-resource-error") };
  }

  cancelRenderPreparation() {
    this._generation++;
    this._lease?.close(); this._lease = null; this._signature = null;
  }

  retryRenderPreparation() {
    if (this.getAttribute("data-resource-state") !== "error") return;
    this.cancelRenderPreparation(); this._prepare();
  }

  connectedCallback() { this._connected = true; this._prepare(); }
  disconnectedCallback() {
    this._connected = false;
    this._generation += 1;
    this._lease?.close();
    this._lease = null;
    this._signature = null;
  }
  receiveRenderContext(context) {
    if (this._context && this._context !== context) return;
    this._context = context;
    this._prepare();
  }
  receiveRenderData(data) {
    try { validateSkillResources(data); this._data = data; this._prepare(); }
    catch (error) {
      this._generation += 1;
      this._lease?.close(); this._lease = null; this._signature = null; this._data = null;
      this.setAttribute("data-resource-state", "error");
      this.setAttribute("data-resource-error", error.message);
    }
  }
  _prepare() {
    try { this._startPreparation(); }
    catch (error) {
      this._generation += 1;
      this._lease?.close(); this._lease = null; this._signature = null;
      this.setAttribute("data-resource-state", "error");
      this.setAttribute("data-resource-error", error.message);
    }
  }
  _startPreparation() {
    if (!this._connected || !this._context || !this._data) return;
    const signature = JSON.stringify(this._data);
    if (signature === this._signature) return;
    this._lease ??= acquireManifest(this._context.resources, this);
    this._lease.retain(this._data.resources);
    this._signature = signature;
    const generation = ++this._generation;
    this.setAttribute("data-resource-state", "loading");
    this.removeAttribute("data-resource-error");
    this._lease.prepare().then(() => {
      if (generation === this._generation && this._connected) this.setAttribute("data-resource-state", "ready");
    }).catch((error) => {
      if (generation !== this._generation || !this._connected) return;
      this._lease?.close(); this._lease = null;
      this.setAttribute("data-resource-state", "error");
      this.setAttribute("data-resource-error", error.message);
    });
  }
  diagnostics() { return { state: this.getAttribute("data-resource-state"), cache: this._lease?.diagnostics() ?? null }; }
}

if (globalThis.customElements && !customElements.get("ms-skill-resources")) customElements.define("ms-skill-resources", MsSkillResources);
