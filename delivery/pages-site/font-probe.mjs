// Diagnostic only: report Android's actual local-font names without changing a product.
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
const adb=(...args)=>execFileSync('adb',args,{encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024}).trim();
await mkdir('evidence',{recursive:true});
adb('shell','pm','disable-user','--user','0','com.android.vending');
await writeFile('evidence/chrome-command-line','chrome --no-first-run --disable-fre --remote-debugging-socket-name=chrome_devtools_remote\n');
adb('shell','am','set-debug-app','--persistent','com.android.chrome');
adb('push','evidence/chrome-command-line','/data/local/tmp/chrome-command-line');
adb('forward','tcp:9222','localabstract:chrome_devtools_remote');
adb('shell','am','start','-W','-a','android.intent.action.VIEW','-d','https://lithdoo-labs.github.io/','-p','com.android.chrome');
let target;
for(let i=0;i<90&&!target;i++){
  target=(await fetch('http://127.0.0.1:9222/json').then(r=>r.json()).catch(()=>[])).find(t=>t.type==='page'&&t.url.startsWith('https://lithdoo-labs.github.io/'));
  if(!target)await new Promise(r=>setTimeout(r,1000));
}
if(!target)throw Error('No Chrome target');
const socket=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
const expression=`(async()=>{const names=['Microsoft YaHei','PingFang SC','Noto Sans CJK SC','NotoSansCJKsc-Regular','Noto Sans CJK SC Regular','Noto Sans SC','NotoSansSC-Regular','Noto Sans CJK JP','NotoSansCJKjp-Regular','NotoSansCJK-Regular','Droid Sans Fallback','Noto Sans','Roboto','sans-serif'];const result=[];for(const name of names){try{const face=await new FontFace('Probe'+result.length,'local("'+name+'")').load();result.push({name,status:face.status});}catch(error){result.push({name,error:String(error)});}}return {userAgent:navigator.userAgent,fonts:result};})()`;
const result=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Font probe timeout')),30000);socket.addEventListener('message',event=>{const msg=JSON.parse(event.data);if(msg.id===1){clearTimeout(timer);resolve(msg);}});socket.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));});
socket.close();
console.log(JSON.stringify(result,null,2));
await writeFile('evidence/font-probe.json',JSON.stringify(result,null,2));
await writeFile('evidence/system-font-files.txt',adb('shell','ls','/system/fonts'));
for(const name of ['fonts.xml','font_fallback.xml']){try{await writeFile('evidence/'+name,adb('shell','cat','/system/etc/'+name));}catch{}}
