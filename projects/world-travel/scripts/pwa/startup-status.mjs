/** Product-owned feedback only: no installation, storage, SW or game writes. */
export function observeStartupStatus() {
  const panel = document.getElementById('adventure-startup');
  const title = document.getElementById('adventure-startup-title');
  const detail = document.getElementById('adventure-startup-detail');
  const retry = document.getElementById('adventure-startup-retry');
  const root = document.documentElement;
  let finished = false;
  const cleanup = () => {
    observer.disconnect();
    window.removeEventListener('error', moduleError, true);
  };
  const failed = () => {
    if (finished) return;
    finished = true;
    panel.dataset.state = 'failed';
    title.textContent = 'Adventure Island could not start';
    detail.textContent = 'Check your connection and available storage, then retry.';
    retry.hidden = false;
    cleanup();
  };
  const update = () => {
    if (finished) return;
    const {loomrealmProduct: product, loomrealmPresentation: presentation, loomrealmRenderer: renderer} = root.dataset;
    if ([product, presentation, renderer].includes('failed')) { failed(); return; }
    if (product === 'ready' && presentation === 'ready' && renderer === 'installed') {
      finished = true;
      cleanup();
      panel.remove();
    } else if (product === 'starting') {
      panel.dataset.state = 'starting';
      title.textContent = 'Starting Adventure Island…';
      detail.textContent = 'Preparing the saved game and its resources. Keep this page open.';
    }
  };
  const moduleError = event => {
    const runtimes = ['./window.js', './bootstrap.mjs'].map(path => new URL(path, document.baseURI).href);
    if (runtimes.some(runtime => event.target?.src === runtime || event.filename === runtime)) failed();
  };
  const observer = new MutationObserver(update);
  observer.observe(root, {attributes: true, attributeFilter: [
    'data-loomrealm-product', 'data-loomrealm-presentation', 'data-loomrealm-renderer',
  ]});
  window.addEventListener('error', moduleError, true);
  retry.addEventListener('click', () => window.location.reload());
  update();
}

export function startupStatusHtml() {
  return `<aside id="adventure-startup" data-state="preparing" aria-labelledby="adventure-startup-title" style="position:fixed;inset:0;z-index:2147483647;display:grid;place-content:center;box-sizing:border-box;padding:32px;background:#f1f8fc;color:#142c44;font:16px/1.6 system-ui,sans-serif;text-align:center">
<div role="status" aria-live="polite"><h1 id="adventure-startup-title" style="font-size:24px">Preparing Adventure Island…</h1>
<p id="adventure-startup-detail" style="max-width:36em">The first launch after an update installs game resources and can take a minute. Keep this page open.</p></div>
<button id="adventure-startup-retry" type="button" hidden style="justify-self:center;padding:10px 24px;font:inherit">Retry</button>
<noscript>JavaScript is required to start Adventure Island.</noscript></aside>
<script>(${observeStartupStatus.toString()})();</script>`;
}
