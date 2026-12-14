// The mixer outlives scene players. Only the enclosing mixer owns the audio graph.
export function level(value) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}

export async function soundBytes(resources, ref) {
  if (ref?.namespace !== 'resource.Sound' || !ref.key || !/^sha256:[0-9a-f]{64}$/.test(ref.contentVersion))
    throw new TypeError('Invalid sound reference');
  const entry = await resources.resource(ref.databasePath ?? 'adventure', ref.namespace, ref.key, ref.contentVersion);
  if (entry.contentVersion !== ref.contentVersion || entry.mime !== 'audio/mpeg') throw Error('Invalid sound resource');
  return entry.bytes;
}

// WaveShaper clamps its input to [-1, 1]. Reserve 4x headroom for coincident
// sources and restore unity gain below the knee, without adding look-ahead latency.
function connectOutput(audio, master) {
  const scale = audio.createGain(), limiter = audio.createWaveShaper();
  scale.gain.value = 0.25;
  limiter.curve = Float32Array.from({length: 4097}, (_, i) => {
    const x = (i - 2048) / 512;
    const peak = Math.abs(x);
    return peak <= 0.8 ? x : Math.sign(x) * (0.8 + 0.2 * Math.tanh((peak - 0.8) / 0.2));
  });
  master.connect(scale);
  scale.connect(limiter);
  limiter.connect(audio.destination);
  return limiter;
}

export class MsAudioMixer extends (globalThis.HTMLElement ?? class {}) {
  groups = new Map();
  buffers = new Map();
  settings = {};

  receiveRenderContext(context) { this.context = context; }
  receiveRenderData(settings) {
    this.settings = settings;
    if (this.master) this.master.gain.value = level(settings.volume);
    for (const [name, node] of this.groups) node.gain.value = level(settings.groups?.[name]);
  }

  report(state, key) {
    this.context?.emitCustomEvent('audio.' + state, {key});
  }

  connectedCallback() {
    if (this.audio) return;
    const doc = this.ownerDocument;
    try {
      const audio = this.audio = new AudioContext();
      this.master = audio.createGain();
      this.master.gain.value = level(this.settings.volume);
      this.output = connectOutput(audio, this.master);
      this.controller = new AbortController();
      const {signal} = this.controller;
      const update = () => {
        this.dataset.state = audio.state;
        if (audio.state === 'running' && !doc.hidden) this.retryMusic();
      };
      audio.addEventListener('statechange', update, {signal});
      const unlock = () => {
        this.resume(true);
        this.retryMusic();
      };
      for (const type of ['pointerdown', 'pointerup', 'keydown', 'gamepadconnected'])
        doc.defaultView.addEventListener(type, unlock, {signal, capture: true});
      doc.addEventListener('visibilitychange', () => {
        if (doc.hidden) {
          for (const child of this.children) child.suspend?.();
          audio.suspend().catch(() => {});
        } else unlock();
      }, {signal});
      update();
    } catch {
      this.dataset.state = 'error';
      this.report('error', 'context');
    }
  }

  resume(gesture = false) {
    const audio = this.audio;
    if (!audio || this.ownerDocument.hidden || audio.state === 'running') return;
    // Browsers can keep resume() pending until a real gesture. Never queue voices behind it.
    if (this.pending && !gesture) return;
    this.pending = audio.resume().catch(() => {}).finally(() => { this.pending = null; });
  }

  retryMusic() {
    for (const child of this.children) child.playMusic?.();
  }

  group(name) {
    if (!this.groups.has(name)) {
      const node = this.audio.createGain();
      node.gain.value = level(this.settings.groups?.[name]);
      node.connect(this.master);
      this.groups.set(name, node);
    }
    return this.groups.get(name);
  }

  acquire(ref, resources) {
    const id = ref?.contentVersion;
    let record = this.buffers.get(id);
    if (!record) {
      const audio = this.audio;
      const promise = soundBytes(resources, ref).then(bytes => audio.decodeAudioData(new Uint8Array(bytes).buffer));
      record = {users: 0, promise};
      this.buffers.set(id, record);
    }
    record.users++;
    return {promise: record.promise, release: () => {
      if (!--record.users && this.buffers.get(id) === record) this.buffers.delete(id);
    }};
  }

  disconnectedCallback() {
    // Projector reordering can disconnect and reconnect the same DOM node in one turn.
    queueMicrotask(() => {
      if (this.isConnected) return;
      this.controller?.abort();
      this.audio?.close().catch(() => {});
      this.audio = this.master = this.output = this.pending = null;
      this.groups.clear();
      this.buffers.clear();
    });
  }
}
