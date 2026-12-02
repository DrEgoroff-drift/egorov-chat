import * as T from 'three';
import {makeWater,poseWater} from './pingWater.js';
const v=(x,y,z)=>new T.Vector3(x,y,z);
const mat=(color,roughness=.36)=>new T.MeshStandardMaterial({color,roughness,metalness:.045});
function mesh(parent,geo,material){const m=new T.Mesh(geo,material);parent.add(m);return m;}
function ell(parent,material,x,y,z,a,b,c){const m=mesh(parent,new T.SphereGeometry(1,24,16),material);m.position.set(x,y,z);m.scale.set(a,b,c);return m;}
// A swept, continuously tapered melon, rostrum and caudal peduncle. Rings are sampled
// with cubic interpolation; the ventral field is vertex colour, not a second shell.
const rings=[[-1.42,.02,.018,.028],[-1.29,-.05,.07,.09],[-1.08,-.11,.11,.15],[-.78,-.09,.18,.235],[-.46,0,.265,.34],[-.08,.10,.39,.46],[.28,.17,.46,.49],[.59,.22,.44,.43],[.79,.24,.35,.34],[.91,.19,.24,.22],[1.02,.14,.155,.118],[1.23,.17,.128,.094],[1.39,.23,.084,.077],[1.44,.25,.012,.018]];
function ring(t){const n=rings.length-1,p=Math.min(n-1,Math.floor(t*n)),u=t*n-p;return rings[p].map((_,k)=>{const a=rings[Math.max(0,p-1)][k],b=rings[p][k],c=rings[p+1][k],d=rings[Math.min(n,p+2)][k];return .5*((2*b)+(-a+c)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u*u*u);});}
function skin(detailed){const pos=[],colors=[],ix=[],N=detailed?156:84,M=detailed?72:36;const back=new T.Color('#1689ac'),side=new T.Color('#48ced5'),cream=new T.Color('#ffecc4');for(let i=0;i<=N;i++){const [x,y,w,h]=ring(i/N);for(let j=0;j<M;j++){const a=2*Math.PI*j/M,s=Math.sin(a),c=Math.cos(a);pos.push(x,y+h*s,w*c);const tan=-.28+.23*Math.exp(-((x-.58)**2)/.16);const color=side.clone().lerp(back,T.MathUtils.smoothstep(s,.1,.95)).lerp(cream,1-T.MathUtils.smoothstep(s,tan-.15,tan+.03));colors.push(color.r,color.g,color.b);if(i<N){const k=i*M+j,next=i*M+(j+1)%M;ix.push(k,k+M,next,next,k+M,next+M);}}}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(ix);g.computeVertexNormals();return g;}
// Closed hydrofoil, with thickness at the root and a soft pointed tip.
function blade(parent,origin,end,bow,width,thickness,axis,material){const g=new T.BufferGeometry(),pos=[],ix=[],N=30,M=20,group=new T.Group();group.position.copy(origin);parent.add(group);const dir=end.clone().normalize(),wide=axis.clone().addScaledVector(dir,-axis.dot(dir)).normalize(),normal=new T.Vector3().crossVectors(dir,wide).normalize();for(let i=0;i<=N;i++){const t=i/N,amp=Math.max(.012,Math.sin(Math.PI*Math.pow(t,.73))**.72),center=end.clone().multiplyScalar(t).addScaledVector(bow,Math.sin(Math.PI*t));for(let j=0;j<=M;j++){const a=j/M*Math.PI*2;const p=center.clone().addScaledVector(wide,width*amp*Math.cos(a)).addScaledVector(normal,thickness*amp*Math.sin(a));pos.push(p.x,p.y,p.z);if(i<N&&j<M){const k=i*(M+1)+j;ix.push(k,k+1,k+M+1,k+1,k+M+2,k+M+1);}}}g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(ix);g.computeVertexNormals();mesh(group,g,material);return group;}
function line(parent,points,radius,material){return mesh(parent,new T.TubeGeometry(new T.CatmullRomCurve3(points),18,radius,7,false),material);}
// Bend and light the dense tail on the GPU: upload the shape only once per LOD.
function flexGeometry(detailed){const g=skin(detailed),pos=g.attributes.position,n=g.attributes.normal,dp=new Float32Array(pos.count*3),dn=new Float32Array(dp.length);
 for(let i=0;i<pos.count;i++){const weight=Math.max(0,(-pos.getX(i)-.28)/1.06);dp[i*3+1]=.135*weight**2;dn[i*3]=.27*weight*n.getY(i)/1.06;}
 g.morphTargetsRelative=true;g.morphAttributes.position=[new T.BufferAttribute(dp,3)];g.morphAttributes.normal=[new T.BufferAttribute(dn,3)];return g;}
export function makePing({detailed=false}={}){const root=new T.Group(),body=new T.Group();root.add(body);
 const coat=mesh(body,flexGeometry(detailed),new T.MeshPhysicalMaterial({vertexColors:true,roughness:.38,clearcoat:.43,clearcoatRoughness:.23}));
 const fin=mat('#168bab'),iris=mat('#102c43',.18),white=mat('#fffbec'),coral=mat('#ff752f'),ink=mat('#325268'),belly=mat('#ffd6a0'),smile=mat('#823f4c');
 const tail=new T.Group();tail.position.set(-1.34,-.035,0);body.add(tail);const flippers=[],eyes=[];
 for(const sign of [-1,1]){
  blade(tail,v(0,0,0),v(-.36,sign>0?-.07:.20,sign*.60),v(-.055,.055,sign*.035),.19,.048,v(1,0,0),fin);
  flippers.push(blade(body,v(.03,-.04,sign*.35),v(-.36,-.35,sign*.38),v(.05,-.01,sign*.055),.145,.055,v(1,0,0),fin));
  const eye=new T.Group();eye.position.set(.67,.33,sign*.383);body.add(eye);eyes.push(eye);ell(eye,white,0,0,0,.108,.127,.058);ell(eye,iris,.018,-.002,sign*.034,.082,.103,.049);ell(eye,white,.046,.042,sign*.074,.028,.03,.014);
  line(body,[v(.58,.49,sign*.34),v(.64,.513,sign*.328),v(.705,.498,sign*.304)],.014,ink);
  line(body,[v(.85,.151,sign*.286),v(.935,.108,sign*.221),v(1.09,.121,sign*.152),v(1.28,.158,sign*.119),v(1.398,.214,sign*.065)],.017,smile);
  ell(body,mat('#f6aa98'),.657,.158,sign*.416,.061,.026,.016);
 }
 blade(body,v(-.23,.405,0),v(-.21,.36,0),v(.05,0,0),.14,.058,v(1,0,0),fin);
 const collar=[];for(let i=0;i<=30;i++){const a=i*Math.PI*2/30;collar.push(v(.225-.17*Math.sin(a),.162+.48*Math.sin(a),.456*Math.cos(a)));}line(body,collar,.049,coral);
 const scarf=blade(body,v(.255,.015,.442),v(-.23,-.34,.025),v(.05,0,.02),.14,.024,v(1,0,0),coral);ell(body,belly,.247,.009,.461,.057,.041,.03);
 line(scarf,[v(-.068,-.144,.046),v(-.116,-.207,.063),v(-.115,-.161,.061)],.012,belly);
 blade(body,v(.21,.06,-.44),v(-.42,-.12,-.025),v(0,.08,0),.081,.016,v(0,1,0),coral);
 const water=makeWater(body);return {root,body,coat,tail,flippers,eyes,scarf,water,detailed};
}
export function setPingDetail(r,detailed){if(r.detailed===detailed)return;const old=r.coat.geometry;r.coat.geometry=flexGeometry(detailed);r.coat.updateMorphTargets();old.dispose();r.detailed=detailed;}
export function posePing(r,t,{phase,trick,heading,dragging,still,calm,elapsed,travel=false}){
 const a=still?0:t,move=trick||({ready:'jump',feed:'bubble',input:'peek',tool:'swim',work:'swim'})[phase]||'idle';const beat=Math.sin(a*(move==='race'?13:move==='swim'?8:calm?2.1:3.9));
 const f=still?0:(elapsed%2)/2,j=Math.sin(f*Math.PI),leap=move==='jump'?j*j:0;
 r.body.position.y=dragging?.1:leap*.30+.04*Math.sin(a*2)-(move==='dive'?.18*j:0);
 r.body.rotation.z=dragging?-.61:move==='roll'?-2*Math.PI*f:move==='jump'?.46*Math.sin(2*Math.PI*f):move==='dive'?-.38*Math.sin(f*2*Math.PI):move==='peek'?.22*j:move==='bubble'?.23*Math.sin(f*2*Math.PI):.07*beat;
 r.body.scale.setScalar(move==='roll'?1-.26*j:move==='dive'?1-.16*j:1);
 r.body.rotation.x=.27+.13*Math.sin(a*1.6)+(move==='wave'?.34*j:0)+(move==='roll'?.42*Math.sin(2*Math.PI*f):0);
 let yaw=(heading==='left'?Math.PI+.39:-.39)+(still?0:.055*Math.sin(a*1.4));const cur=r.root.rotation.y,delta=Math.atan2(Math.sin(yaw-cur),Math.cos(yaw-cur));r.root.rotation.y=still?yaw:cur+.18*delta;
 r.coat.morphTargetInfluences[0]=beat;
 r.tail.position.y=-.035+.135*beat;r.tail.rotation.z=-.34*beat;
 r.flippers.forEach((p,i)=>{p.rotation.x=(i?1:-1)*(.18*beat+(move==='wave'?.62*Math.sin(a*9):0));});r.scarf.rotation.z=.12*beat;
 const blink=still?1:Math.min(1,.12+Math.abs((a%4.1)-3.91)*14);for(const e of r.eyes){e.scale.y=blink;e.rotation.z=move==='peek'?.2*j:0;}
 if(move==='bubble')r.body.position.x=.09*Math.sin(2*Math.PI*f);else r.body.position.x=0;
 if(!dragging&&move==='surf'){r.body.rotation.x+=.43*Math.sin(a*2.8);r.body.rotation.z+=.12*Math.sin(a*2.8+.6);r.body.position.y+=.10*Math.cos(a*2.8);r.flippers[0].rotation.z=.21*Math.cos(a*2.8);}else r.flippers[0].rotation.z=0;
 if(!dragging&&move==='tailwalk'){const rise=Math.min(1,elapsed*4)*Math.min(1,Math.max(0,(3-elapsed)*3));r.body.rotation.z=rise*(.87+.07*beat);r.body.position.y+=rise*(.08+.05*Math.abs(beat));r.body.scale.multiplyScalar(1-.23*rise);r.tail.rotation.z-=.23*Math.sin(a*12)*rise;}
 poseWater(r.water,a,{move,dragging,still,f});
}
