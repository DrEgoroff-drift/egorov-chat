const {execFile}=require('node:child_process');
const path=require('node:path');
async function capturePetWindow(point,skip){
 const {app}=require('electron');if(process.platform!=='darwin')throw Error('Захват окна доступен на macOS 14+.');
 const helper=app.isPackaged?path.join(process.resourcesPath,'ping-window-shot'):path.join(__dirname,'../dist/pet-native/ping-window-shot');
 return new Promise((ok,fail)=>execFile(helper,[String(point.x),String(point.y),...skip.map(String)],{timeout:18000,maxBuffer:5*1024*1024,encoding:'utf8'},(err,out,stderr)=>{
   if(err)return fail(Error(err.code==='ENOENT'?'Не установлен помощник захвата окна (npm run build:pet-capture).':stderr.trim().slice(-260)||'Не удалось получить снимок окна.'));
   try{const shot=JSON.parse(out);if(shot.mimeType!=='image/jpeg'||typeof shot.data!=='string'||!shot.data.startsWith('/9j/')||shot.data.length>4700000)throw Error();ok(shot);}catch{fail(Error('Помощник вернул некорректный снимок.'));}
 }));
}
module.exports={capturePetWindow};
