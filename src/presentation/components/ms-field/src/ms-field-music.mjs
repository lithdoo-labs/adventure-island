// Scene-owned audio. A blocked autoplay retries on the next user gesture.
export class MsFieldMusic extends (globalThis.HTMLElement ?? class {}) {
  receiveRenderContext(context) {
    if (this.context !== context) this.stop();
    this.context = context;
    this.start();
  }
  receiveRenderData(track) {
    if (track?.namespace !== 'resource.Sound' || typeof track.key !== 'string' || !track.key ||
        !/^sha256:[a-f0-9]{64}$/.test(track.contentVersion)) throw new TypeError('Invalid field music');
    if (this.track?.contentVersion !== track.contentVersion || this.track?.key !== track.key) this.stop();
    this.track = track;
    this.start();
  }
  connectedCallback() { this.start(); }
  disconnectedCallback() { this.stop(); }
  stop() {
    this.cancel?.abort();
    this.cancel = null;
    if (!this.audio) return;
    this.audio.pause();
    URL.revokeObjectURL(this.audio.src);
    this.audio.removeAttribute('src');
    this.audio.load();
    this.audio = null;
  }
  async start() {
    if (!this.isConnected || !this.context || !this.track || this.cancel) return;
    const {namespace, key, contentVersion} = this.track;
    const {signal} = this.cancel = new AbortController();
    this.dataset.track = key;
    this.dataset.state = 'loading';
    try {
      const entry = await this.context.resources.resource('adventure', namespace, key, contentVersion);
      if (signal.aborted) return;
      if (entry.contentVersion !== contentVersion || entry.mime !== 'audio/mpeg') throw Error('Changed music resource');
      const audio = this.audio = new Audio(URL.createObjectURL(new Blob([entry.bytes], {type: 'audio/mpeg'})));
      audio.loop = true;
      const play = async () => {
        if (signal.aborted || !audio.paused) return;
        try {
          await audio.play();
          if (!signal.aborted) this.dataset.state = 'playing';
        } catch (err) {
          if (!signal.aborted) this.dataset.state = err.name === 'NotAllowedError' ? 'blocked' : 'error';
        }
      };
      for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, play, {signal});
      await play();
    } catch {
      if (!signal.aborted) this.dataset.state = 'error';
    }
  }
}
if (globalThis.customElements && !customElements.get('ms-field-music')) customElements.define('ms-field-music', MsFieldMusic);
