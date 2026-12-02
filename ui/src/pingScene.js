import * as T from 'three';
import {makePing} from './pingMesh.js';
// The live widget and the no-WebGL poster share camera, lens, lighting and rig.
export function pingScene(gpu,detailed,{ includePing=true, zoom=1 }={}){
 gpu.setClearColor(0,0);gpu.outputColorSpace=T.SRGBColorSpace;gpu.toneMapping=T.ACESFilmicToneMapping;gpu.toneMappingExposure=1.12;
 const scene=new T.Scene(),rig=includePing?makePing({detailed}):null;if(rig)scene.add(rig.root);
 const camera=new T.OrthographicCamera(-1,1,1,-1,.1,20);camera.position.set(0,.56,5);camera.lookAt(0,.1,0);camera.zoom=zoom;
 scene.add(new T.HemisphereLight('#d5f6ff','#5e697f',1.55));
 for(const [color,power,x,y,z] of [['#fff1d5',2.1,-2,4,3],['#8ceeff',2.4,1,2,-3],['#ffc8a5',.5,2,-1,2]]){const l=new T.DirectionalLight(color,power);l.position.set(x,y,z);scene.add(l);}
 function resize(w,h){gpu.setSize(w,h,false);const y=Math.max(1.09,1.82*h/w);camera.top=y;camera.bottom=-y;camera.right=y*w/h;camera.left=-camera.right;camera.updateProjectionMatrix();}
 return {scene,rig,camera,resize};
}
