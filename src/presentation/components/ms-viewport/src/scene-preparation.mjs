import { preflightRenderResources } from "../../../rendering/render-preparation.mjs";
import { reserveNpcTasks,releaseNpcTasks } from '../../ms-npc/src/admission.mjs';
/** Renderer-local barrier. The projector inserts a complete domain synchronously.
 * MutationObserver sees that final tree before paint; it is not a network-idle heuristic.
 * Independent preparation domains must be published before their consuming scene.
 */
export class ScenePreparation {
  constructor(host, show) {
    this.host = host;
    this.show = show;
    this.root = null;
    this.generation = 0;
    this.leases = new Map();
    this.state = "loading";
    this.pending = 0;
    this.error = null;
    this.timer = null;
    this.waitSerial = 0;
    this.scheduled = false;
    this.observer = null;
    this.changed = (event) => {
      if (!this.waitingForLeases() || event?.target?._state !== "ready") this.schedule();
    };
  }

  waitingForLeases() {
    return this.state === "loading" && this.pending > 0 && this.host.firstElementChild === this.root;
  }

  connect() {
    if (this.observer) return;
    // setAttribute emits records even when an animation rewrites the same state.
    // Only an actual preparation-state change needs another scene-wide check.
    this.observer = new MutationObserver((records) => {
      if (records.some((record) => {
        if (record.type !== "attributes") return true;
        const state = record.target.getAttribute(record.attributeName);
        return record.oldValue !== state && !(state === "ready" && this.waitingForLeases());
      })) this.schedule();
    });
    this.observer.observe(this.host.ownerDocument.body, { childList: true, subtree: true,
      attributes: true, attributeOldValue: true, attributeFilter: ["data-render-state", "data-resource-state"] });
    this.host.addEventListener("ms-render-progress", this.changed);
    this.schedule();
  }

  disconnect() {
    this.observer?.disconnect(); this.observer = null;
    this.host.removeEventListener("ms-render-progress", this.changed);
    this.reset(null);
  }

  reset(root) {
    if(this.npcClient)releaseNpcTasks(this.npcClient,this);
    this.npcClient=null;this.npcTask=null;
    clearTimeout(this.timer);
    this.timer = null;
    this.generation++;
    this.token = Object.freeze({ owner: this, generation: this.generation });
    for (const { lease } of this.leases.values()) lease.release();
    this.leases.clear();
    this.root = root;
    this.state = "loading";
    this.error = null;
    this.pending = 0;
    this.show("loading", {restart:true});
    if (root) {
      const generation = this.generation, waitSerial = ++this.waitSerial;
      this.timer = setTimeout(() => {
        if (generation === this.generation && waitSerial === this.waitSerial && this.host.firstElementChild === root && this.state === "loading") this.fail("Scene preparation timed out");
      }, this.host.getRenderResourceService().config.prepareTimeoutMs);
    }
  }

  schedule() {
    if (this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (this.host.isConnected && this.host._context?.resources) {
        try { this.check(); } catch (error) { this.fail(error.message); }
      }
    });
  }

  ownedParticipants() {
    const nodes = this.root ? [this.root, ...this.root.querySelectorAll("*")] : [];
    return nodes.filter((node) => typeof node.getRenderPreparation === "function");
  }

  participants() {
    const nodes = this.ownedParticipants();
    // Same client is the capability boundary, not a page-wide singleton.
    for (const node of this.host.ownerDocument.querySelectorAll("ms-skill-resources")) {
      if (node._context?.resources === this.host._context.resources) nodes.push(node);
    }
    return [...new Set(nodes)].filter((node) => typeof node.getRenderPreparation === "function");
  }

  check() {
    const root = this.host.firstElementChild;
    if (root !== this.root) this.reset(root);
    if (!root) return;
    if (this.state === "error") { this.suspend(); return; }
    if (root.localName !== "ms-scene-view") { this.fail("Missing scene root"); return; }
    const generation = this.generation;
    const service = this.host.getRenderResourceService();
    const participants = this.participants();
    if (!participants.length) return;
    const snapshots = participants.map((node) => node.getRenderPreparation());
    const npcTasks=[...snapshots.flatMap(s=>s.tasks??[]),...(this.host.getNpcSourceTask?.()??[])];
    this.npcClient=service.client;
    this.npcTask=reserveNpcTasks(service.client,this,npcTasks,root._data?.mapId);
    snapshots.push({state:'ready',resources:this.npcTask.resources});
    this.admission = preflightRenderResources(snapshots.flatMap((s) => s.resources), service.config.maxDecodedBytes);
    let ready = true;
    const wanted = new Set();
    for (const snapshot of snapshots) {
      if (["invalid", "failed", "error", "stale"].includes(snapshot.state)) { this.fail(snapshot.error ?? "Scene resource failed"); return; }
      if (snapshot.state !== "ready") ready = false;
      for (const declared of snapshot.resources) {
        const ref = declared.resource;
        // The physical image is shared, but each distinct size/crop contract must be checked.
        const key = `${ref.namespace}\0${ref.key}\0${ref.contentVersion}\0${declared.width}\0${declared.height}\0${declared.exactSize !== false}\0${declared.minSize === true}\0${declared.mime ?? ""}`;
        wanted.add(key);
        if (this.leases.has(key)) continue;
        const lease = service.acquire(ref, { width: declared.width, height: declared.height,
          exactSize: declared.exactSize !== false, minSize: declared.minSize === true, mime: declared.mime });
        const record = { lease, ready: false };
        this.leases.set(key, record);
        lease.ready.then(() => {
          if (this.generation !== generation || this.leases.get(key) !== record || this.host.firstElementChild !== root) return;
          // Structural changes and failures still invalidate immediately. The last
          // success re-reads all participant states and declarations before reveal.
          record.ready = true;
          if (--this.pending === 0) this.schedule();
        }, (error) => {
          if (this.generation !== generation || this.leases.get(key) !== record || this.host.firstElementChild !== root) return;
          record.error = error.message; this.schedule();
        });
      }
    }
    for (const [key, record] of this.leases) if (!wanted.has(key)) {
      record.lease.release(); this.leases.delete(key);
    }
    const failed = [...this.leases.values()].find(record => record.error);
    if (failed) { this.fail(failed.error); return; }
    this.pending = [...this.leases.values()].filter((record) => !record.ready).length;
    if (ready && this.pending === 0) {
      clearTimeout(this.timer); this.timer = null; this.waitSerial++;
      this.state = "ready";
      this.show("ready");
    } else if (this.state === "ready") {
      this.state = "loading"; this.show("loading");
      const attempt = this.generation, waitSerial = ++this.waitSerial;
      this.timer = setTimeout(() => { if (attempt === this.generation && waitSerial === this.waitSerial && this.host.firstElementChild === root && this.state === "loading") this.fail("Scene preparation timed out"); }, service.config.prepareTimeoutMs);
    }
  }

  suspend() {
    for (const node of this.ownedParticipants()) if (node._renderSuspension !== this.token) {
      node.cancelRenderPreparation?.({ suspend: true, token: this.token });
    }
  }

  fail(message) {
    if (this.state === "error") return;
    clearTimeout(this.timer); this.timer = null; this.waitSerial++;
    this.state = "error";
    this.error = message;
    this.suspend();
    if(this.npcClient)releaseNpcTasks(this.npcClient,this);
    for (const { lease } of this.leases.values()) lease.release();
    this.leases.clear();
    this.show("error");
  }

  retry() {
    if (this.state !== "error" || this.host.firstElementChild !== this.root) { this.schedule(); return; }
    const owned = this.ownedParticipants();
    const independent = this.participants().filter((node) => !owned.includes(node));
    this.reset(this.host.firstElementChild);
    for (const node of owned) node.retryRenderPreparation?.({ token: this.token });
    for (const node of independent) if (["error", "failed"].includes(node.getRenderPreparation().state)) node.retryRenderPreparation?.();
    this.schedule();
  }

  diagnostics() {
    return { state: this.state, generation: this.generation, pending: this.pending,
      retained: this.leases.size, error: this.error, admission: this.admission ?? null,
      npcTask:this.npcTask?{id:'npc-resources',images:this.npcTask.images,bytes:this.npcTask.bytes}:null };
  }
}
