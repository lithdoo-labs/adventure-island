import test from 'node:test';
import assert from 'node:assert/strict';
import {MsFieldMusic} from '../src/ms-field-music.mjs';

const track = key => ({namespace: 'resource.Sound', key, contentVersion: 'sha256:' + '1'.repeat(64)});
const entry = {bytes: new Uint8Array([1]), mime: 'audio/mpeg', contentVersion: track('').contentVersion};
const settle = () => new Promise(resolve => setImmediate(resolve));

test('field music ignores stale reads, retries autoplay and retires its audio on departure', async t => {
  const plays = [];
  globalThis.window = new EventTarget();
  globalThis.Audio = class {
    constructor(src) { this.src = src; this.paused = true; }
    async play() {
      plays.push(this.src);
      if (plays.length === 1) throw new DOMException('gesture required', 'NotAllowedError');
      this.paused = false;
    }
    pause() { this.paused = true; }
    removeAttribute(name) { delete this[name]; }
    load() {}
  };
  t.after(() => { delete globalThis.Audio; delete globalThis.window; });
  const node = Object.assign(new MsFieldMusic(), {isConnected: true, dataset: {}});
  let resolveFirst;
  node.receiveRenderContext({resources: {resource: (db, ns, key) =>
    key === 'first' ? new Promise(resolve => { resolveFirst = resolve; }) : Promise.resolve(entry)}});
  assert.throws(() => node.receiveRenderData({...track('a'), namespace: 'resource.Map'}), /Invalid/);
  node.receiveRenderData(track('first'));
  node.receiveRenderData(track('next'));
  await settle();
  assert.equal(node.dataset.state, 'blocked');
  window.dispatchEvent(new Event('keydown'));
  await settle();
  const audio = node.audio;
  assert.equal(node.dataset.state, 'playing');
  assert.equal(audio.loop, true);
  assert.equal(plays[0], plays[1]);
  resolveFirst(entry);
  await settle();
  assert.equal(node.audio, audio);
  node.disconnectedCallback();
  window.dispatchEvent(new Event('keydown'));
  assert.equal(plays.length, 2);
  assert.equal(audio.paused, true);
  assert.equal(audio.src, undefined);
  assert.equal(node.audio, null);
});
