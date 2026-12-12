/** Select this product's narrower scope without removing other products' registrations/data. */
async function start() {
  const directory = new URL('./', import.meta.url), script = new URL('service-worker.js', directory);
  const marker = 'pwa-controller-reload:' + directory.pathname;
  if (!('serviceWorker' in navigator)) throw new Error('此浏览器不支持离线应用。');
  if (navigator.serviceWorker.controller?.scriptURL !== script.href) {
    const registration = await navigator.serviceWorker.register(script.href, {type: 'module', scope: directory.pathname});
    const worker = registration.active ?? registration.installing ?? registration.waiting;
    if (!worker) throw new Error('未能注册应用，请重试。');
    if (worker.state !== 'activated') await new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error('应用准备超时，请重试。')), 15000);
      const changed = () => {
        if (worker.state === 'activated') finish();
        else if (worker.state === 'redundant') finish(new Error('应用准备已失效，请重试。'));
      };
      function finish(error) { clearTimeout(timer); worker.removeEventListener('statechange', changed); error ? reject(error) : resolve(); }
      worker.addEventListener('statechange', changed); changed();
    });
    if (sessionStorage.getItem(marker) === script.href) throw new Error('浏览器仍由旧应用接管，请关闭此页后重新打开。');
    sessionStorage.setItem(marker, script.href);
    location.reload();
    return;
  }
  sessionStorage.removeItem(marker);
  await import('./window.js');
}
start().catch(error => {
  // Expose startup failure to the same visible Retry shell as the framework bootstrap.
  const detail = document.getElementById('failure-detail') ?? document.getElementById('adventure-startup-detail');
  if (detail) detail.textContent = String(error?.message ?? error);
  const panel = document.getElementById('failure');
  if (panel) panel.hidden = false;
  document.documentElement.dataset.loomrealmProduct = 'failed';
});
