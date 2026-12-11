/** Local-only staging preview with the product's actual Service Worker scope. */
import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=resolve('dist/staging/adventure-island'),prefix='/pwa/adventure-island/';
const index=process.argv.indexOf('--port'),port=index<0?4173:Number(process.argv[index+1]);
if(!Number.isSafeInteger(port)||port<1||port>65535)throw new TypeError('invalid port');
await stat(resolve(root,'installation-bundle.json'));
const server=createServer(async(req,res)=>{
 if(req.url==='/'){res.writeHead(302,{location:prefix}).end();return;}
 try{const url=new URL(req.url,'http://localhost'),name=decodeURIComponent(url.pathname.slice(prefix.length))||'index.html',path=resolve(root,name);
  if(!url.pathname.startsWith(prefix)||!path.startsWith(root+'\\')&&!path.startsWith(root+'/')||!(await stat(path)).isFile()){res.writeHead(404).end();return;}
  const type=name.endsWith('.js')?'text/javascript':name.endsWith('.html')?'text/html':name.endsWith('.png')?'image/png':'application/json';
  res.writeHead(200,{'content-type':type,'cache-control':'no-store'});createReadStream(path).on('error',()=>res.destroy()).pipe(res);
 }catch{if(!res.headersSent)res.writeHead(404);res.end();}
});
server.listen(port,'127.0.0.1',()=>console.log(`Free Market test hub: http://127.0.0.1:${port}${prefix}`));
