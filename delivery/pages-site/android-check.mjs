/** Real Android/Chrome acceptance against the published HTTPS origin; no DAL bypass. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const origin = 'https://lithdoo-labs.github.io';
const adb = (...args) => execFileSync('adb', args, {encoding: 'utf8', timeout: 120000, maxBuffer: 32 * 1024 * 1024}).trim();
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
await mkdir('evidence', {recursive: true});
const releaseResponse = await fetch(origin + '/release.json'); assert.equal(releaseResponse.status, 200);
const release = await releaseResponse.json();
await writeFile('evidence/release.json', JSON.stringify(release, null, 2));
assert.ok(adb('shell', 'pm', 'path', 'com.android.chrome').includes('package:'), 'Google Chrome must be installed');
// Only skip Chrome onboarding and expose inspection. Origin verification remains enabled.
await writeFile('evidence/chrome-command-line', 'chrome --no-first-run --disable-fre --remote-debugging-socket-name=chrome_devtools_remote\n');
adb('shell', 'am', 'set-debug-app', '--persistent', 'com.android.chrome');
adb('push', 'evidence/chrome-command-line', '/data/local/tmp/chrome-command-line');
adb('shell', 'setprop', 'log.tag.OriginVerifier', 'VERBOSE');
adb('shell', 'setprop', 'log.tag.cr_OriginVerifier', 'VERBOSE');
adb('forward', 'tcp:9222', 'localabstract:chrome_devtools_remote');

async function connectPage(path) {
  for (let attempt = 0; attempt < 90; attempt++) {
    const targets = await fetch('http://127.0.0.1:9222/json').then(r => r.json()).catch(() => []);
    const target = targets.find(t => t.type === 'page' && t.url.startsWith(origin + path));
    if (target?.webSocketDebuggerUrl) {
      const socket = new WebSocket(target.webSocketDebuggerUrl), pending = new Map(); let id = 0;
      await new Promise((resolve, reject) => {socket.addEventListener('open', resolve, {once:true}); socket.addEventListener('error', reject, {once:true});});
      socket.addEventListener('message', event => {const msg = JSON.parse(event.data); if (msg.id && pending.has(msg.id)) {pending.get(msg.id)(msg); pending.delete(msg.id);}});
      return {close: () => socket.close(), call: (method, params = {}) => new Promise((resolve, reject) => {
        const next = ++id, timer = setTimeout(() => {pending.delete(next); reject(new Error('CDP timeout: ' + method));}, 15000);
        pending.set(next, msg => {clearTimeout(timer); msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);});
        socket.send(JSON.stringify({id: next, method, params}));
      })};
    }
    await pause(1000);
  }
  throw new Error('No Chrome target for ' + path);
}
async function inspect(product, phase) {
  adb('logcat', '-c');
  adb('shell', 'am', 'force-stop', 'com.android.chrome');
  adb('shell', 'am', 'force-stop', product.apk.packageId);
  adb('shell', 'am', 'start', '-W', '-n', product.apk.packageId + '/com.google.androidbrowserhelper.trusted.LauncherActivity');
  const page = await connectPage(product.basePath);
  let state;
  try {
    for (let attempt = 0; attempt < 180; attempt++) {
      const result = await page.call('Runtime.evaluate', {expression: `JSON.stringify({url:location.href,product:document.documentElement.dataset.loomrealmProduct,map:document.querySelector('ms-scene-view')?._data?.mapId,scene:document.querySelector('ms-viewport-frame')?.diagnostics?.().presentation?.state,controller:navigator.serviceWorker.controller?.scriptURL,npcs:document.querySelectorAll('ms-npc').length,avatar:!!document.querySelector('ms-avatar')})`, returnByValue:true});
      state = JSON.parse(result.result.value);
      if (state.product === 'failed') throw new Error(JSON.stringify(state));
      if (state.product === 'ready' && state.scene === 'ready') break;
      await pause(1000);
    }
    assert.equal(state.product, 'ready'); assert.equal(state.scene, 'ready');
    assert.equal(state.map, '910000000'); assert.equal(state.avatar, true);
    assert.equal(state.controller, origin + product.basePath + 'service-worker.js');
    const shot = await page.call('Page.captureScreenshot', {format:'png'});
    await writeFile(`evidence/${product.id}-${phase}.png`, Buffer.from(shot.data, 'base64'));
  } finally {page.close();}
  adb('shell', 'uiautomator', 'dump', '/sdcard/window.xml');
  const ui = adb('shell', 'cat', '/sdcard/window.xml');
  await writeFile(`evidence/${product.id}-${phase}.xml`, ui);
  const logs = adb('logcat', '-d'); await writeFile(`evidence/${product.id}-${phase}.log`, logs);
  // A Custom Tab fallback exposes browser URL controls; a verified TWA does not.
  assert.doesNotMatch(ui, /resource-id="com\.android\.chrome:id\/(?:url_bar|toolbar|custom_tabs_toolbar|custom_tabs_close_button)"/, 'Unverified Custom Tab fallback');
  assert.match(adb('shell', 'dumpsys', 'activity', 'activities'), /com\.android\.chrome/, 'Chrome must own the visible web activity');
  return state;
}
const evidence = {sourceSha: release.sourceSha, android: adb('shell', 'getprop', 'ro.build.version.release'), chrome: adb('shell', 'dumpsys', 'package', 'com.android.chrome').match(/versionName=([^\s]+)/)?.[1], products:[]};
try {
  for (const product of release.products) {
    const response = await fetch(origin + product.apk.path); assert.equal(response.status, 200);
    const bytes = Buffer.from(await response.arrayBuffer()); assert.equal(digest(bytes), product.apk.sha256);
    await writeFile('evidence/' + product.id + '.apk', bytes);
    assert.match(adb('install', 'previous/' + product.id + '.apk'), /Success/);
  }
  for (const product of release.products) {
    const before = adb('shell', 'dumpsys', 'package', product.apk.packageId);
    const oldVersion = Number(before.match(/versionCode=(\d+)/)?.[1]);
    assert.ok(oldVersion < product.apk.versionCode, 'Upgrade must increase versionCode');
    const initial = await inspect(product, 'before-upgrade');
    assert.match(adb('install', '-r', 'evidence/' + product.id + '.apk'), /Success/);
    const after = adb('shell', 'dumpsys', 'package', product.apk.packageId);
    assert.equal(Number(after.match(/versionCode=(\d+)/)?.[1]), product.apk.versionCode);
    assert.equal(after.match(/firstInstallTime=([^\n]+)/)?.[1], before.match(/firstInstallTime=([^\n]+)/)?.[1]);
    const upgraded = await inspect(product, 'after-upgrade');
    evidence.products.push({id: product.id, oldVersion, versionCode:product.apk.versionCode, initial, upgraded});
  }
  for (const product of release.products) assert.ok(adb('shell', 'pm', 'path', product.apk.packageId));
  evidence.status = 'passed';
} finally {
  await writeFile('evidence/result.json', JSON.stringify(evidence, null, 2));
  await writeFile('evidence/logcat-final.txt', adb('logcat', '-d'));
}
