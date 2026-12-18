// Run only on a dedicated Android device where force-stopping Chrome blocks Custom Tabs.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {setTimeout as pause} from 'node:timers/promises';

assert(process.argv.includes('--force-stop-chrome'), 'This test stops Chrome. Pass --force-stop-chrome on a test device.');
const {products} = JSON.parse(await readFile(new URL('../../delivery/products.json', import.meta.url)));
const adb = (...args) => execFileSync('adb', ['shell', ...args], {encoding: 'utf8', timeout: 15_000}).trim();
const focus = () => adb('dumpsys window | grep mCurrentFocus');
function ui() {
  const file = '/data/local/tmp/twa-recovery-' + process.pid + '.xml';
  try {
    adb('uiautomator', 'dump', file);
    return adb('cat', file);
  } finally {
    adb('rm', '-f', file);
  }
}
const component = '/com.google.androidbrowserhelper.trusted.LauncherActivity';
const chrome = 'com.android.chrome';
const customTab = /com\.android\.chrome\/\S*CustomTabActivity/;

async function until(check, message, ms = 10_000) {
  const deadline = Date.now() + ms;
  do {
    if (check()) return;
    await pause(300);
  } while (Date.now() < deadline);
  assert.fail(message + ' ' + focus());
}

function tap(xml, label) {
  const node = xml.split('<node ').find(n => n.includes('text="' + label + '"'));
  const bounds = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  assert(bounds, 'Missing recovery action ' + label);
  const [, x1, y1, x2, y2] = bounds.map(Number);
  adb('input', 'tap', String((x1 + x2) >> 1), String((y1 + y2) >> 1));
}

for (const {packageId} of products) {
  const pkg = packageId + (process.env.TWA_TEST_SUFFIX ?? '');
  assert.match(pkg, /^[a-zA-Z0-9_.]+$/);
  assert.match(adb('pm', 'path', pkg), /package:/);
  const launch = () => adb('am', 'start', '-W', '-a', 'android.intent.action.MAIN',
    '-c', 'android.intent.category.LAUNCHER', '-n', pkg + component);
  async function recovery() {
    await pause(5500);
    assert(focus().includes(pkg), 'Expected recovery in ' + pkg);
    const xml = ui();
    assert(xml.includes('浏览器连接超时'));
    assert(!adb('dumpsys activity services com.android.chrome').includes('recentCallingPackage=' + pkg),
      'Timed-out Custom Tabs binding still active');
    return xml;
  }
  adb('am', 'force-stop', pkg);
  adb('am', 'force-stop', chrome);
  launch();
  tap(await recovery(), '重试');
  tap(await recovery(), '退出');
  // ABH rejects a duplicate launch until the previous activity has been destroyed.
  await until(() => !adb('dumpsys activity activities').includes(pkg + component),
    'Exit did not finish the launcher');
  launch();
  tap(await recovery(), '打开浏览器');
  await until(() => focus().includes(chrome + '/'), 'Provider did not open');
  adb('input', 'keyevent', 'KEYCODE_HOME');
  launch();
  await until(() => customTab.test(focus()), 'Return did not open the game');
  await pause(5500);
  assert.match(focus(), customTab, 'Watchdog fired after successful handoff');
  adb('input', 'keyevent', 'KEYCODE_BACK');
  await until(() => !focus().includes(pkg) && !customTab.test(focus()), 'Unexpected second launch');
  console.log(pkg, 'timeout, retry, exit, browser recovery and handoff passed');
}
