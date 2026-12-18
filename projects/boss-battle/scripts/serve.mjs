import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {resolve, relative, isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {projectRoot} from './content.mjs';
export const prefix = '/pwa/boss-battle/';
export function createGameServer(directory = resolve(projectRoot, 'dist/staging/boss-battle')) {
  return createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
      if (pathname === '/') { res.writeHead(302, {location: prefix}).end(); return; }
      const name = decodeURIComponent(pathname.slice(prefix.length)) || 'index.html', file = resolve(directory, name);
      const inside = relative(directory, file);
      if (!pathname.startsWith(prefix) || !inside || inside.startsWith('..') || isAbsolute(inside) || !(await stat(file)).isFile()) {
        res.writeHead(404).end(); return;
      }
      const type = name.endsWith('.bin') ? 'application/octet-stream' : name.endsWith('.js') ? 'text/javascript' : name.endsWith('.html') ? 'text/html' : name.endsWith('.png') ? 'image/png' : 'application/json';
      // LoomRealm validates the launch and shell as public assets, even in local previews.
      const cache = ['service-worker.js', 'installation-bundle.json'].includes(name) ? 'no-store' : 'no-cache';
      res.writeHead(200, {'content-type': type, 'cache-control': cache});
      createReadStream(file).on('error', () => res.destroy()).pipe(res);
    } catch (error) { console.error(req.url, error.code ?? error.message); if (!res.headersSent) res.writeHead(404); res.end(); }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const i = process.argv.indexOf('--port'), port = i < 0 ? 4175 : Number(process.argv[i + 1]);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new TypeError('invalid port');
  createGameServer().listen(port, '127.0.0.1', () => console.log(`Boss Battle: http://127.0.0.1:${port}${prefix}`));
}
