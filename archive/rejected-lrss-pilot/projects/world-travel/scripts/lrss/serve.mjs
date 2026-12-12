import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const clientRoot=fileURLToPath(new URL('../../dist/lrss-client/',import.meta.url));
export function createClientServer(root=clientRoot){
  return createServer(async(req,res)=>{
    try{
      const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      if(pathname==='/'||pathname==='/play'||pathname==='/lrss'){res.writeHead(302,{location:'/play/'}).end();return;}
      const prefix=['/play/','/lrss/'].find(p=>pathname.startsWith(p));
      if(!prefix){res.writeHead(404).end();return;}
      const path=resolve(root,pathname.slice(prefix.length)||'index.html'),inside=relative(root,path);
      if(!inside||inside.startsWith('..')||isAbsolute(inside)||!(await stat(path)).isFile()){res.writeHead(404).end();return;}
      const type=path.endsWith('.js')?'text/javascript':path.endsWith('.html')?'text/html':path.endsWith('.png')?'image/png':'application/json';
      res.writeHead(200,{'content-type':type,'cache-control':'no-store'});createReadStream(path).on('error',()=>res.destroy()).pipe(res);
    }catch{if(!res.headersSent)res.writeHead(404);res.end();}
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const i=process.argv.indexOf('--port'),port=i<0?4174:Number(process.argv[i+1]);
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');
  await stat(resolve(clientRoot,'boot.json'));
  createClientServer().listen(port,'127.0.0.1',()=>console.log(`World Travel LRSS: http://127.0.0.1:${port}/lrss/`));
}
