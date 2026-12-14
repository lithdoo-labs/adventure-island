import assert from 'node:assert/strict';
import {createConnection} from 'node:net';
import test from 'node:test';
import {startFieldServer} from './harness.mjs';
import {startContentServer} from '../../cms-actor/test/harness.mjs';

for (const [name, start] of [['field', startFieldServer], ['actor', startContentServer]]) {
test(`${name} browser harness closes an unused Chromium preconnect before page teardown`, async () => {
  const server = await start({index: new Map(), scriptBytes: Buffer.alloc(0),
    scriptPath: '/presentation.js', installationId: 'test', bearer: 'Bearer test'});
  const socket = createConnection({host: '127.0.0.1', port: Number(new URL(server.origin).port)});
  await new Promise((resolve, reject) => {socket.once('connect', resolve); socket.once('error', reject);});
  let timer;
  try {
    const closed = await Promise.race([
      server.close().then(() => true),
      new Promise(resolve => {timer = setTimeout(() => resolve(false), 1000);}),
    ]);
    assert.equal(closed, true, 'server cleanup must not wait for the later page cleanup hook');
  } finally {clearTimeout(timer); socket.destroy();}
});
}
