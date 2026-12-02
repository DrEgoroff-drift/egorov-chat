import * as T from 'three';
function waterMat(color){return new T.MeshBasicMaterial({color,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide,toneMapped:false});}
export function makeWater(body){
 const vent=new T.Group();vent.position.set(.37,.655,0);body.add(vent);
 const ventMark=new T.Mesh(new T.SphereGeometry(1,24,12),new T.MeshStandardMaterial({color:'#246981',roughness:.48}));ventMark.scale.set(.054,.012,.027);vent.add(ventMark);
 const spray=new T.Group();vent.add(spray);const mist=waterMat('#b6f1f6'),g=new T.SphereGeometry(1,16,12);
 for(let i=0;i<5;i++)spray.add(new T.Mesh(g,mist));
 const hoop=new T.Mesh(new T.TorusGeometry(1,.058,10,72),waterMat('#b3f6ff'));vent.add(hoop);
 return {spray,mist,hoop};
}
export function poseWater(w,t,{move,dragging,still,f}){
 const enabled=!dragging&&!still;
 // A breath is a short fan above the head, separated by several seconds of rest.
 const breathing=move==='idle'?(t%7.5-2.7)/.83:move==='surf'?(t%3.3-1.3)/.7:-1;
 w.spray.visible=enabled&&breathing>=0&&breathing<1;
 if(w.spray.visible){const u=breathing;w.mist.opacity=.86*Math.sin(Math.PI*u);w.spray.children.forEach((d,i)=>{const drift=i-2;d.position.set(.085*drift*u,.04+(.57-.045*Math.abs(drift))*Math.sin(u*Math.PI*.75),.07*Math.cos(i*2.4)*u);const radius=(i%2?.025:.035)*(1-.35*u);d.scale.set(radius,radius*(1.35-.4*u),radius);});}
 w.hoop.visible=enabled&&move==='bubble'&&f<.79;
 if(w.hoop.visible){const u=f/.79;w.hoop.position.set(.11*u,.055+.50*u,0);w.hoop.rotation.set(.87+.22*u,.16,u*.4);const radius=.025+.245*u;w.hoop.scale.setScalar(radius);w.hoop.material.opacity=Math.sin(Math.PI*u)**.6;}
}
