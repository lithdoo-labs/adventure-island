import {mkdir, writeFile, readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {paintIcon, encodePng} from '../../../tools/pwa/product-icon.mjs';

export function indexHtml() {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#1860a8"><title>Boss Battle</title><link rel="manifest" href="./manifest.json">
<link rel="icon" href="./icons/icon-192.png?v=1002357"><style>
html,body{margin:0;background:#112337;color:#edf6ff;font:16px system-ui}
#startup{position:fixed;inset:0;display:grid;place-content:center;text-align:center;z-index:2147483647;background:#112337}
button{font:inherit;padding:.6em 1em;cursor:pointer}p{color:#b8cde0}
</style></head><body><section id="startup" data-map-startup role="status"><h1>Boss Battle</h1><p id="detail">正在准备自由市场，首次启动需要安装本地资源…</p><button id="retry" hidden>重试</button><details id="failure" hidden><summary>错误详情</summary><p id="failure-detail"></p></details></section>
<script>
(()=>{const shell=document.getElementById('startup'),detail=document.getElementById('detail'),retry=document.getElementById('retry');
const fail=()=>{detail.textContent='启动失败，请重试。';retry.hidden=false;const failure=window.__loomrealmPwa?.failure;if(failure){document.getElementById('failure').hidden=false;document.getElementById('failure').dataset.controller=navigator.serviceWorker?.controller?.scriptURL??'';document.getElementById('failure-detail').textContent=failure;}};
retry.onclick=()=>location.reload();
let wait,deadline;const check=()=>{clearTimeout(wait);const d=document.documentElement.dataset;
if([d.loomrealmProduct,d.loomrealmPresentation,d.loomrealmRenderer].some(s=>s==='failed'||s==='error'))fail();
else if(d.loomrealmProduct==='ready'&&d.loomrealmPresentation==='ready'&&d.loomrealmRenderer==='installed'){
deadline??=performance.now()+30000;
if(!document.querySelector('ms-viewport-frame')?.diagnostics?.().transition && performance.now()<deadline){wait=setTimeout(check,50);return;}
shell.remove();observer.disconnect();window.removeEventListener('error',error,true);}};
const error=e=>{if(['/window.js','/bootstrap.js'].some(p=>e.filename?.includes(p)||e.target?.src?.includes(p)))fail();};
const observer=new MutationObserver(check);observer.observe(document.documentElement,{attributes:true});window.addEventListener('error',error,true);check();})();
</script><script type="module" src="./bootstrap.js"></script></body></html>`;
}
export async function writeShell(directory) {
  const icons = [192, 512].map(size => ({src: `icons/icon-${size}.png?v=1002357`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any'}));
  await mkdir(join(directory, 'icons'), {recursive: true});
  for (const size of [192, 512]) await writeFile(join(directory, `icons/icon-${size}.png`), encodePng(size, size, paintIcon(size, 'boss-battle')));
  await writeFile(join(directory, 'manifest.json'), JSON.stringify({id: '/pwa/boss-battle/', name: 'Boss Battle', short_name: 'Boss Battle',
    start_url: '/pwa/boss-battle/', scope: '/pwa/boss-battle/', display: 'fullscreen', background_color: '#112337', theme_color: '#1860a8', icons}, null, 2));
  await writeFile(join(directory, 'index.html'), indexHtml());
  await writeFile(join(directory, 'bootstrap.js'), await readFile(new URL('../../../tools/pwa/product-bootstrap.mjs', import.meta.url)));
}
