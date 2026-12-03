import { getRenderResourceService } from "../../ms-field/src/render-resource-service.mjs";
import { ScenePreparation } from "./scene-preparation.mjs";
import {
  resolveViewportFrame,
  VIEWPORT_RESOLUTION_CHANNEL,
  VIEWPORT_RESOLUTION_EVENT,
  viewportRangeAttributeNames,
  viewportRangeFromAttributes,
} from "./layout.mjs";

const HOST_STYLE = `
:host {
  position: fixed;
  inset: 0;
  display: block;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  margin: 0;
  overflow: hidden;
}
.stage {
  position: absolute;
  left: 0;
  top: 0;
  transform-origin: 0 0;
  overflow: hidden;
}
.stage ::slotted(*) {
  display: block;
  width: 100%;
  height: 100%;
}
.loading {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  flex-direction: column; gap: 12px; background: #111; color: #eee; font: 16px sans-serif;
}
.loading[hidden] { display: none; }
`;

function cssNumber(value) {
  if (Object.is(value, -0) || value === 0) return "0";
  return String(value);
}

export class MsViewportFrame extends HTMLElement {
  static get observedAttributes() {
    return viewportRangeAttributeNames();
  }

  constructor() {
    super();
    this._context = null;
    this._layout = null;
    this._screenWidth = 0;
    this._screenHeight = 0;
    this._state = "pending";
    this._emittedWidth = null;
    this._emittedHeight = null;
    this._observer = null;
    const shadow = this.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = HOST_STYLE;
    this._stage = document.createElement("div");
    this._stage.className = "stage";
    this._stage.style.opacity = "0";
    this._stage.append(document.createElement("slot"));
    this._loading = document.createElement("div");
    this._loading.className = "loading";
    this._loading.setAttribute("role", "status");
    this._loadingText = document.createElement("span");
    this._loadingText.textContent = "Loading…";
    this._retry = document.createElement("button");
    this._retry.textContent = "Retry";
    this._retry.hidden = true;
    this._retry.addEventListener("click", () => this._preparation.retry());
    this._loading.append(this._loadingText, this._retry);
    shadow.append(style, this._stage, this._loading);
    this._preparation = new ScenePreparation(this, (state) => {
      this._stage.style.opacity = state === "ready" ? "1" : "0";
      this._loading.hidden = state === "ready";
      this._loadingText.textContent = state === "error" ? "Unable to load this scene." : "Loading…";
      this._retry.hidden = state !== "error";
    });
  }

  getRenderResourceService() { return getRenderResourceService(this._context.resources); }

  getScenePreparationStatus(root) {
    return root && root === this.firstElementChild && root === this._preparation.root
      ? { state: this._preparation.state, token: this._preparation.token } : null;
  }

  configureResources(options) { this.getRenderResourceService().configure(options); }

  receiveRenderContext(context) {
    if (context === null || typeof context !== "object" || typeof context.emitCustomEvent !== "function") {
      throw new TypeError("Invalid WebPresentationContext");
    }
    this._context = context;
    this._preparation.schedule();
    this._publish();
  }

  connectedCallback() {
    this._preparation.connect();
    if (this._observer === null && typeof ResizeObserver === "function") {
      this._observer = new ResizeObserver(() => this._apply());
      this._observer.observe(this);
    }
    this._apply();
  }

  disconnectedCallback() {
    this._preparation.disconnect();
    this._observer?.disconnect();
    this._observer = null;
  }

  attributeChangedCallback() {
    this._apply();
  }

  diagnostics({ includeResources = false } = {}) {
    return {
      state: this._state,
      mode: this._layout?.mode ?? null,
      width: this._layout?.width ?? null,
      height: this._layout?.height ?? null,
      scaleX: this._layout?.scaleX ?? null,
      scaleY: this._layout?.scaleY ?? null,
      screenWidth: this._screenWidth,
      screenHeight: this._screenHeight,
      preparation: this._preparation.diagnostics(),
      ...(includeResources ? { resources: this._context?.resources ? this.getRenderResourceService().diagnostics() : null } : {}),
    };
  }

  _apply() {
    if (!this.isConnected) return;
    const range = viewportRangeFromAttributes({
      "min-width": this.getAttribute("min-width"),
      "max-width": this.getAttribute("max-width"),
      "min-height": this.getAttribute("min-height"),
      "max-height": this.getAttribute("max-height"),
    });
    this._screenWidth = this.clientWidth;
    this._screenHeight = this.clientHeight;
    if (range === null) {
      this._layout = null;
      this._state = "invalid";
      this._stage.hidden = true;
      this._writeDiagnostics();
      return;
    }
    if (this._screenWidth <= 0 || this._screenHeight <= 0) {
      this._layout = null;
      this._state = "pending";
      this._stage.hidden = true;
      this._writeDiagnostics();
      return;
    }
    const layout = resolveViewportFrame(this._screenWidth, this._screenHeight, range);
    if (layout === null) {
      this._layout = null;
      this._state = "invalid";
      this._stage.hidden = true;
      this._writeDiagnostics();
      return;
    }
    this._layout = layout;
    this._state = "ready";
    this._stage.hidden = false;
    const offsetX = (this._screenWidth - layout.width * layout.scaleX) / 2;
    const offsetY = (this._screenHeight - layout.height * layout.scaleY) / 2;
    this._stage.style.width = `${layout.width}px`;
    this._stage.style.height = `${layout.height}px`;
    this._stage.style.transform = `translate(${cssNumber(offsetX)}px, ${cssNumber(offsetY)}px) scale(${cssNumber(layout.scaleX)}, ${cssNumber(layout.scaleY)})`;
    this._writeDiagnostics();
    this._publish();
  }

  _writeDiagnostics() {
    this.setAttribute("data-viewport-state", this._state);
    if (this._layout === null) {
      this.removeAttribute("data-viewport-mode");
      this.removeAttribute("data-viewport-width");
      this.removeAttribute("data-viewport-height");
      return;
    }
    this.setAttribute("data-viewport-mode", this._layout.mode);
    this.setAttribute("data-viewport-width", String(this._layout.width));
    this.setAttribute("data-viewport-height", String(this._layout.height));
  }

  _publish() {
    const layout = this._layout;
    if (this._context === null || layout === null) return;
    if (layout.width === this._emittedWidth && layout.height === this._emittedHeight) return;
    this._context.emitCustomEvent(
      VIEWPORT_RESOLUTION_EVENT,
      { width: layout.width, height: layout.height },
      { broadcast: false, channel: VIEWPORT_RESOLUTION_CHANNEL },
    );
    this._emittedWidth = layout.width;
    this._emittedHeight = layout.height;
  }
}

if (globalThis.customElements?.get("ms-viewport-frame") === undefined) {
  globalThis.customElements.define("ms-viewport-frame", MsViewportFrame);
}
