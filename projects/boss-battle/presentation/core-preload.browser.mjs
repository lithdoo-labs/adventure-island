import {getRenderResourceService} from '../../../src/presentation/resources/render-resource-service.mjs';

// Outside the viewport barrier: a failed optional action cannot suspend the current scene.
class CorePreload extends HTMLElement {
  connectedCallback() { this.start(); }
  disconnectedCallback() { this.release(); }
  receiveRenderContext(context) { this.context = context; this.start(); }
  receiveRenderData({request}) {
    if (this.request?.token === request?.token) return;
    this.release();
    this.request = request;
    if (!request) this.dataset.state = 'idle';
    this.start();
  }
  release() {
    const task = this.task;
    this.task = null;
    if (!task) return;
    clearTimeout(task.timer);
    for (const lease of task.leases) lease.release();
  }
  start(attempt = 0) {
    if (!this.isConnected || !this.context || !this.request || this.task) return;
    const {token, resources} = this.request;
    const service = getRenderResourceService(this.context.resources);
    const task = this.task = {leases: []};
    const fail = () => {
      if (task !== this.task) return;
      this.release();
      if (!attempt) return this.start(1);
      this.dataset.state = 'error';
      this.context.emitCustomEvent('action.prepared', {token, ready: false}, {broadcast: false, channel: 'boss.action'});
    };
    this.dataset.state = 'loading';
    task.timer = setTimeout(fail, service.config.prepareTimeoutMs);
    try {
      for (const {resource, width, height} of resources) {
        task.leases.push(service.acquire(resource, {width, height, exactSize: true, mime: 'image/png'}));
      }
    } catch { fail(); return; }
    Promise.all(task.leases.map(lease => lease.ready)).then(() => {
      if (this.task !== task) return;
      clearTimeout(task.timer);
      this.dataset.state = 'ready';
      this.context.emitCustomEvent('action.prepared', {token, ready: true}, {broadcast: false, channel: 'boss.action'});
    }, fail);
  }
}
customElements.define('bb-core-preload', CorePreload);
