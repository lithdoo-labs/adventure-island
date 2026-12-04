import assert from "node:assert/strict";

// Desktop qualification gates. Installation readiness uses the PWA fixture deadline;
// scene readiness separately uses ScenePreparation's existing 30-second budget.
// heap growth is a finite-session budget, not a claim of unlimited bounded memory.
export const MOB_RELEASE_BUDGETS = Object.freeze({ coldReadyMs: 60000, sceneReadyMs: 30000, p95FrameMs: 34,
  slowFrameFraction: 0.05, pageHeapGrowthBytes: 64 * 1024 * 1024,
  workerHeapGrowthBytes: 64 * 1024 * 1024, minQualificationMs: 30 * 60 * 1000 });

export async function sampleCadence(page, durationMs = 3000) {
  return page.evaluate((durationMs) => new Promise((resolve) => {
    const frames = [], tasks = []; let start, last;
    const observer = new PerformanceObserver((list) => tasks.push(...list.getEntries().map((e) => e.duration)));
    observer.observe({ type: "longtask" });
    function tick(now) {
      start ??= now; if (last !== undefined) frames.push(now - last); last = now;
      if (now - start < durationMs) { requestAnimationFrame(tick); return; }
      observer.disconnect(); frames.sort((a, b) => a - b);
      resolve({ durationMs: now - start, frames: frames.length, p95FrameMs: frames[Math.floor(frames.length * .95)],
        maxFrameMs: frames.at(-1), framesOver50Ms: frames.filter((n) => n > 50).length,
        longTasks: tasks.length, maxLongTaskMs: Math.max(0, ...tasks) });
    }
    requestAnimationFrame(tick);
  }), durationMs);
}

export function assertCadence(sample) {
  assert.ok(sample.p95FrameMs <= MOB_RELEASE_BUDGETS.p95FrameMs, `p95 frame interval ${sample.p95FrameMs}`);
  assert.ok(sample.framesOver50Ms / sample.frames <= MOB_RELEASE_BUDGETS.slowFrameFraction,
    `slow frame fraction ${sample.framesOver50Ms}/${sample.frames}`);
}

// V8 snapshot edges establish the actual ownership path, rather than attributing
// every byte of heap growth to the protocol from a source-code observation.
function identityHistory(snapshot) {
  const { nodes, edges, strings } = snapshot, meta = snapshot.snapshot.meta;
  const nf = meta.node_fields, ef = meta.edge_fields, nw = nf.length, ew = ef.length;
  const name = nf.indexOf("name"), type = nf.indexOf("type"), count = nf.indexOf("edge_count");
  const et = ef.indexOf("type"), en = ef.indexOf("name_or_index"), to = ef.indexOf("to_node");
  const edgeTypes = meta.edge_types[et], nodeTypes = meta.node_types[type];
  const starts = new Map(); let offset = 0;
  for (let n = 0; n < nodes.length; n += nw) { starts.set(n, offset); offset += nodes[n + count] * ew; }
  function children(n) {
    const result = [], start = starts.get(n);
    for (let e = start; e < start + nodes[n + count] * ew; e += ew) {
      result.push({ kind: edgeTypes[edges[e + et]], name: strings[edges[e + en]], node: edges[e + to] });
    }
    return result;
  }
  const sets = [];
  for (let n = 0; n < nodes.length; n += nw) {
    for (const edge of children(n)) {
      if (edge.kind !== "property" || edge.name !== "consumedKeys") continue;
      if (strings[nodes[edge.node + name]] !== "Set") continue;
      const table = children(edge.node).find((e) => e.kind === "internal" && e.name === "table");
      const keys = table ? children(table.node).filter((e) => nodeTypes[nodes[e.node + type]].includes("string")) : [];
      sets.push({ owner: strings[nodes[n + name]], path: "consumedKeys → Set → table", entries: keys.length });
    }
  }
  return { sets, totalEntries: sets.reduce((n, s) => n + s.entries, 0) };
}

/** Read worker heaps through CDP, without adding a production diagnostic backdoor. */
export async function createHeapProbe(browser, page) {
  const root = await browser.newBrowserCDPSession(), pageSession = await page.context().newCDPSession(page);
  const pending = new Map(), workers = new Map(), chunks = new Map(); let serial = 0;
  root.on("Target.receivedMessageFromTarget", ({ sessionId, message }) => {
    const data = JSON.parse(message), entry = pending.get(`${sessionId}:${data.id}`);
    if (data.method === "HeapProfiler.addHeapSnapshotChunk") chunks.get(sessionId)?.push(data.params.chunk);
    if (!entry) return;
    pending.delete(`${sessionId}:${data.id}`); clearTimeout(entry.timer);
    if (data.error) entry.reject(new Error(data.error.message)); else entry.resolve(data.result);
  });
  async function send(sessionId, method, params = {}) {
    const id = ++serial, key = `${sessionId}:${id}`;
    const result = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(key); reject(new Error(`worker CDP timeout: ${method}`)); }, 15000);
      pending.set(key, { resolve, reject, timer });
    });
    await root.send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id, method, params }) });
    return result;
  }
  return {
    async sample() {
      const { targetInfos } = await root.send("Target.getTargets");
      for (const t of targetInfos.filter((t) => ["worker", "shared_worker", "service_worker"].includes(t.type))) {
        if (workers.has(t.targetId)) continue;
        const { sessionId } = await root.send("Target.attachToTarget", { targetId: t.targetId, flatten: false });
        workers.set(t.targetId, { sessionId, type: t.type, url: t.url });
      }
      await pageSession.send("HeapProfiler.collectGarbage");
      const pageHeap = await pageSession.send("Runtime.getHeapUsage"), workerHeaps = [];
      for (const [id, worker] of workers) {
        if (!targetInfos.some((t) => t.targetId === id)) { workers.delete(id); continue; }
        await send(worker.sessionId, "HeapProfiler.collectGarbage");
        workerHeaps.push({ type: worker.type, url: worker.url, ...await send(worker.sessionId, "Runtime.getHeapUsage") });
      }
      assert.ok(workerHeaps.some((w) => w.type === "worker"), "subsystem worker heap must be measured");
      return { page: pageHeap, workers: workerHeaps };
    },
    async identityHistory() {
      const pageChunks = [], onChunk = ({ chunk }) => pageChunks.push(chunk);
      pageSession.on("HeapProfiler.addHeapSnapshotChunk", onChunk);
      await pageSession.send("HeapProfiler.takeHeapSnapshot");
      pageSession.off("HeapProfiler.addHeapSnapshotChunk", onChunk);
      const page = identityHistory(JSON.parse(pageChunks.join(""))); pageChunks.length = 0;
      const result = [];
      for (const worker of workers.values()) {
        if (worker.type !== "worker") continue;
        const parts = []; chunks.set(worker.sessionId, parts);
        await send(worker.sessionId, "HeapProfiler.takeHeapSnapshot");
        chunks.delete(worker.sessionId);
        result.push({ type: worker.type, ...identityHistory(JSON.parse(parts.join(""))) });
      }
      return { page, workers: result };
    },
    async close() { await pageSession.detach(); await root.detach(); },
  };
}

export async function sceneMetrics(page) {
  return page.evaluate(() => {
    const canvases = [];
    function walk(root) {
      for (const n of root.querySelectorAll("*")) {
        if (n.tagName === "CANVAS") canvases.push(n);
        if (n.shadowRoot) walk(n.shadowRoot);
      }
    }
    walk(document);
    const resources = mobDiag().resources;
    return { mapId: document.querySelector("ms-scene-view")._data.mapId, mobs: document.querySelectorAll("ms-mob").length,
      lightDomNodes: document.querySelectorAll("*").length, canvases: canvases.length,
      canvasBytes: canvases.reduce((n, c) => n + c.width * c.height * 4, 0), resources,
      retainedTestHistory: mobEvidence.arrivals.length + mobEvidence.departures.length };
  });
}
