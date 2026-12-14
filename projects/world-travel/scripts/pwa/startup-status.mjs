import { createHash } from 'node:crypto';

// LoomRealm writes content in order to content-addressed files. Only sample
// first occurrences so a repeated sprite cannot advance the meter early.
export function installationCheckpoints({ content = [] } = {}) {
  const seen = new Set();
  const markers = [];
  const spacing = Math.max(1, Math.floor(content.length / 100));
  let next = 1;
  for (const [index, entry] of content.entries()) {
    if (!entry.body || seen.has(entry.body)) continue;
    seen.add(entry.body);
    if (index + 1 < next) continue;
    const bytes = Buffer.from(entry.body, 'base64');
    markers.push({
      count: index + 1,
      size: bytes.length,
      file: 'sha256-' + createHash('sha256').update(bytes).digest('hex'),
    });
    next = index + 1 + spacing;
  }
  return { total: content.length, markers };
}

// Observe a fresh install without opening any databases or modifying the
// installer. Missing OPFS support, layout changes and multiple writers leave
// the display indeterminate. Only the runtime may announce readiness.
async function monitorFiles(markers, report, signal) {
  if (!markers.length || !navigator.storage?.getDirectory) return;
  const root = await navigator.storage.getDirectory();
  async function directories() {
    const result = new Map();
    try {
      const product = await root.getDirectoryHandle('loomrealm-pwa');
      const installs = await product.getDirectoryHandle('installations');
      for await (const [name, dir] of installs.entries()) {
        if (dir.kind === 'directory') result.set(name, dir);
      }
    } catch (error) {
      if (error.name !== 'NotFoundError') throw error;
    }
    return result;
  }
  const previous = await directories();
  let objects,
    cursor = 0,
    timer;
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  async function sample() {
    if (signal.aborted) return;
    try {
      if (!objects) {
        const fresh = [...(await directories())].filter(([name]) => !previous.has(name));
        if (fresh.length > 1) return;
        if (fresh.length === 1) objects = await fresh[0][1].getDirectoryHandle('objects');
      }
      while (objects && cursor < markers.length && !signal.aborted) {
        const marker = markers[cursor];
        const handle = await objects.getFileHandle(marker.file);
        if ((await handle.getFile()).size !== marker.size) break;
        cursor++;
        if (!signal.aborted) report(marker.count);
      }
    } catch (error) {
      if (error.name !== 'NotFoundError') return;
    }
    if (!signal.aborted && cursor < markers.length) timer = setTimeout(sample, 850);
  }
  await sample();
}

export function observeStartupStatus({ markers, total }, monitor) {
  const byId = (name) => document.getElementById('adventure-startup' + name);
  const panel = byId(''),
    title = byId('-title'),
    detail = byId('-detail'),
    retry = byId('-retry');
  const meter = byId('-meter'),
    percent = byId('-percent'),
    elapsed = byId('-elapsed');
  const root = document.documentElement;
  const zh = /^zh/i.test(navigator.language);
  const text = (en, cn) => (zh ? cn : en);
  const start = performance.now();
  const files = new AbortController();
  const stages = [...panel.querySelectorAll('li')];
  const labels = zh ? ['准备资源', '安装资源', '进入游戏'] : ['Prepare', 'Install', 'Play'];
  panel.lang = zh ? 'zh-CN' : 'en';
  stages.forEach((item, index) => (item.textContent = labels[index]));
  retry.textContent = text('Retry', '重试');
  let finished = false,
    lastChange = start,
    stage = -1,
    resources,
    sceneTimer;
  function show(index, heading, message, value = null) {
    if (finished || index < stage) return;
    stage = index;
    lastChange = performance.now();
    stages.forEach((item, i) => {
      item.dataset.step = i < index ? 'done' : i === index ? 'current' : 'pending';
      if (i === index) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    if (title.textContent !== heading) title.textContent = heading;
    detail.textContent = message;
    if (value === null) meter.removeAttribute('value');
    else meter.value = value;
    percent.textContent = value === null ? '' : value + '%';
  }
  function tick() {
    const seconds = Math.floor((performance.now() - start) / 1000);
    elapsed.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    byId('-slow').hidden = performance.now() - lastChange < 30000;
  }
  const clock = setInterval(tick, 1000);
  const cleanup = () => {
    finished = true;
    clearInterval(clock);
    clearTimeout(sceneTimer);
    files.abort();
    resources?.disconnect();
    observer.disconnect();
    window.removeEventListener('error', moduleError, true);
  };
  const failed = () => {
    if (finished) return;
    cleanup();
    panel.dataset.state = 'failed';
    title.textContent = text('Adventure Island could not start', '冒险岛启动失败');
    detail.textContent = text(
      'Check your connection and available storage, then retry.',
      '请检查网络和可用存储空间，然后重试。',
    );
    retry.hidden = false;
    byId('-slow').hidden = meter.hidden = percent.hidden = true;
  };
  const update = () => {
    if (finished) return;
    const {
      loomrealmProduct: product,
      loomrealmPresentation: presentation,
      loomrealmRenderer: renderer,
    } = root.dataset;
    if ([product, presentation, renderer].includes('failed')) return failed();
    if (product !== 'starting' && product !== 'ready') return;
    files.abort();
    resources?.disconnect();
    panel.dataset.state = 'starting';
    show(
      2,
      product === 'ready'
        ? text('Loading the map', '正在载入地图')
        : text('Starting Adventure Island', '正在启动游戏'),
      text('Preparing your character and the scene.', '正在准备角色和场景。'),
    );
    if (product !== 'ready' || presentation !== 'ready' || renderer !== 'installed' || sceneTimer) return;

    // A ready renderer may still be decoding the first map. Hand errors
    // straight to the in-game retry UI and never obscure it indefinitely.
    const deadline = performance.now() + 30000;
    function waitForScene() {
      if (finished) return;
      const frame = document.querySelector('ms-viewport-frame');
      const status = frame?.diagnostics?.();
      const state = status?.presentation?.state;
      if (!status?.transition && state !== 'ready' && state !== 'error' && performance.now() < deadline) {
        sceneTimer = setTimeout(waitForScene, 150);
        return;
      }
      cleanup();
      panel.remove();
    }
    waitForScene();
  };
  const moduleError = (event) => {
    const runtimes = ['./window.js', './bootstrap.js'].map((path) => new URL(path, document.baseURI).href);
    if (runtimes.some((runtime) => event.target?.src === runtime || event.filename === runtime)) failed();
  };
  const observer = new MutationObserver(update);
  observer.observe(root, {
    attributes: true,
    attributeFilter: ['data-loomrealm-product', 'data-loomrealm-presentation', 'data-loomrealm-renderer'],
  });
  window.addEventListener('error', moduleError, true);
  retry.addEventListener('click', () => window.location.reload());
  byId('-slow').textContent = text(
    'This step is taking longer than usual. Keep this page open.',
    '当前步骤耗时较长，请保持页面打开。',
  );
  show(
    0,
    text('Checking game resources', '正在检查游戏资源'),
    text(
      'The first install may take several minutes. Keep this page open.',
      '首次安装可能需要几分钟，请保持页面打开。',
    ),
  );
  tick();
  if (typeof PerformanceObserver === 'function') {
    const launch = new URL('installation-launch.json', document.baseURI).href;
    const bundle = new URL('installation-bundle.json', document.baseURI).href;
    resources = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === launch)
          show(
            0,
            text('Preparing game resources', '正在准备游戏资源'),
            text('Checking for updates and downloading any new resources.', '正在检查更新并下载所需资源。'),
          );
        if (entry.name === bundle && stage === 0)
          show(
            1,
            text('Unpacking resources', '正在解包'),
            text('Preparing files for installation in this browser.', '正在准备将资源安装到此浏览器。'),
          );
      }
    });
    try {
      resources.observe({ type: 'resource', buffered: true });
    } catch {
      resources.disconnect();
    }
  }
  monitor(
    markers,
    (count) => {
      const number = (n) => n.toLocaleString(zh ? 'zh-CN' : 'en');
      show(
        1,
        text('Installing resources', '正在安装资源'),
        text('Saved at least ', '已写入至少 ') +
          number(count) +
          ' / ' +
          number(total) +
          text(' resources', ' 项资源'),
        Math.floor((100 * count) / total),
      );
    },
    files.signal,
  ).catch(() => {
    /* Optional telemetry must never block startup. */
  });
  update();
}

// The launch screen is self-contained so it can render before the first game request.
export function startupStatusHtml(bundle) {
  const plan = installationCheckpoints(bundle);
  return `<aside id="adventure-startup" data-map-startup data-state="preparing" aria-labelledby="adventure-startup-title">
<style>
#adventure-startup{position:fixed;inset:0;z-index:2147483647;box-sizing:border-box;overflow:auto;display:grid;place-items:center;padding:22px;background:linear-gradient(#96d7fa,#d6f5fd 58%,#eefbff);color:#14375b;font:15px/1.5 system-ui,sans-serif}
#adventure-startup .launch{width:min(100%,450px);border-radius:22px;background:#fff;box-shadow:0 18px 55px #215e8b28,0 4px 0 #aacfe0;overflow:hidden}
#adventure-startup .landscape{display:block;width:100%;height:auto}
#adventure-startup .body{padding:24px clamp(18px,5vw,32px) 28px}
#adventure-startup header{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
#adventure-startup h1{margin:0;font-size:clamp(18px,4vw,22px);letter-spacing:-.02em;line-height:1.35}
#adventure-startup strong{font-size:22px;color:#08775d}
#adventure-startup progress{appearance:none;border:0;width:100%;height:14px;overflow:hidden;border-radius:7px;background:#e1eef6;margin:15px 0 8px}
#adventure-startup progress::-webkit-progress-bar{background:transparent}
#adventure-startup progress::-webkit-progress-value{background:linear-gradient(#51d99f,#12aa83);border-radius:7px;transition:width .35s}
#adventure-startup progress::-moz-progress-bar{background:#12aa83}
#adventure-startup progress:indeterminate{background:linear-gradient(90deg,#deedf5 30%,#80c9ee 50%,#deedf5 70%) 0 0/220% 100%;animation:adventure-wait 2.2s linear infinite}
@keyframes adventure-wait{to{background-position:-220% 0}}
@media(prefers-reduced-motion:reduce){#adventure-startup progress:indeterminate{animation:none;background-position:50% 0}}
#adventure-startup .meta{display:flex;gap:14px;justify-content:space-between;color:#415f77;font-size:14px;font-variant-numeric:tabular-nums}
#adventure-startup p{margin:0}
#adventure-startup ol{display:flex;justify-content:space-between;margin:22px 0 0;border-top:1px solid #e0edf4;padding:17px 0 0;list-style:none;counter-reset:stage;font-size:13px;font-weight:650}
#adventure-startup li{display:flex;align-items:center;gap:5px;counter-increment:stage;color:#64778a}
#adventure-startup li:before{content:counter(stage);display:grid;place-items:center;width:21px;height:21px;border-radius:50%;background:#eaf1f6;font-size:12px}
#adventure-startup li[data-step=current]{color:#1368af}
#adventure-startup li[data-step=current]:before{background:#126fb8;color:white}
#adventure-startup li[data-step=done]:before{content:"✓";background:#d1f6ea;color:#07614f}
#adventure-startup #adventure-startup-slow{margin-top:12px;color:#7c5313;font-size:13px}
#adventure-startup button{margin-top:16px;border:0;border-radius:10px;padding:10px 24px;color:white;background:#126fb8;cursor:pointer;font:inherit}
#adventure-startup[data-state=failed] .meta{margin-top:14px}
</style>
<div class="launch">
<svg class="landscape" viewBox="0 0 450 142" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<rect width="450" height="142" fill="#489dda"/>
<circle cx="372" cy="57" r="32" fill="#ffe38c"/>
<path fill="#e4f7ff" d="M-8 27h16v-8h23v8h14v7H-8zM257 43h16V32h12V22h23v10h13v11h12v7h-76zM385 68h18v-8h10v-8h24v8h18v16h-70z"/>
<path fill="#86cfe6" d="M0 120l55-40 44 33 44-31 31 28 68-28 20 14 63-43 53 55 37-24 35 22v36H0z"/>
<path fill="#4887bb" d="M0 108l31-13 54 27 38-8 55 10 79-23 26 8 40-25 55 26 34-15 38 13v34H0z"/>
<path fill="#226491" d="M0 109h25v5h33v6h31v6h85v-6h97v-5h23v-7h43v5h32v-5h38v-7h43v41H0z"/>
<path fill="#153d62" d="M0 114h30v6h30v6h34v5h112v-5h53v-6h41v-6h100v7h50v21H0z"/>
<path fill="#83de9c" d="M0 114h30v6h30v6h34v5h112v-5h53v-6h41v-6h100v7h50v5h-55v-7h-90v6h-41v6h-53v5H89v-5H55v-6H25v-6H0z"/>
<path stroke="#183d60" stroke-width="4" d="M347 114V65"/><path fill="#ff785d" d="M349 66h38l-9 9 9 10h-38z"/>
<g fill="#fff" font-family="system-ui,sans-serif" font-size="31" font-weight="900" letter-spacing="-1" stroke="#215780" stroke-width="5" paint-order="stroke"><text x="28" y="70">Adventure Island</text></g>
</svg>
<div class="body">
<header><h1 id="adventure-startup-title" role="status" aria-live="polite">Adventure Island</h1><strong id="adventure-startup-percent"></strong></header>
<progress id="adventure-startup-meter" max="100" aria-labelledby="adventure-startup-title" aria-describedby="adventure-startup-detail"></progress>
<div class="meta"><p id="adventure-startup-detail"></p><time id="adventure-startup-elapsed">0:00</time></div>
<ol><li></li><li></li><li></li></ol>
<p id="adventure-startup-slow" hidden></p>
<button id="adventure-startup-retry" type="button" hidden>Retry</button>
<noscript>JavaScript is required to start Adventure Island.</noscript>
</div></div></aside>
<script>(${observeStartupStatus.toString()})(${JSON.stringify(plan)}, ${monitorFiles.toString()});</script>`;
}
