import * as T from 'three';
import { TAU, C, loft, ellipsoid, tubeCurve, blinkAmount, fibonacci, colorize, gesture, ss, ease } from './petKit.js';

import { petCharacters } from '../petCharacters.js';
export const hedgehogMoves = petCharacters.hedgehog.moves;

export function makeHedgehog({ detailed = true } = {}) {
  const root = new T.Group(), spin = new T.Group(), body = new T.Group();
  root.add(spin); spin.add(body);
  const fur = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .82, clearcoat: .05, sheen: 1, sheenColor: C('#f0d8b6') });
  const skin=new T.MeshStandardMaterial({color:'#af7655',roughness:.82});
  const cream=new T.MeshStandardMaterial({color:'#efd5af',roughness:.78});
  const blush=new T.MeshStandardMaterial({color:'#d09b7c',roughness:.83});
  const quillMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.74});
  const ink = new T.MeshPhysicalMaterial({ color: '#1b1310', roughness: .16, clearcoat: .9 });
  const noseMat = new T.MeshPhysicalMaterial({ color: '#2a1a16', roughness: .3, clearcoat: .6 });

  const rows = [
    [0,-.36,.20,.25],[.12,-.32,.31,.32],[.26,-.23,.41,.39],[.42,-.11,.46,.43],
    [.58,.03,.44,.42],[.72,.16,.39,.37],[.84,.27,.30,.28],[.94,.35,.20,.19],[1,.41,.10,.11],
  ];
  const coat = new T.Mesh(loft(rows, detailed ? 96 : 52, detailed ? 44 : 24, (s, front) => {
    const back=C('#584232').lerp(C('#3b2a24'),s*.69);
    const face=C('#ba815a').lerp(C('#e5c4a0'),ss(s,0,.45));
    return back.lerp(face,ss(front,.39,.91)*(1-ss(s,.68,.94)));
  }).geometry, fur);
  body.add(coat);

  // Each quill still bends from its root, but the coat is one draw call.
  const dirs=fibonacci(detailed?320:136).filter(d=>d.y>-.46 && (d.z<.36||d.y>.61));
  const geo=new T.ConeGeometry(.039,1,detailed?7:5,3);geo.translate(0,.46,0);
  const arr=geo.attributes.position;
  for(let i=0;i<arr.count;i++)arr.setZ(i,arr.getZ(i)-.066*arr.getY(i)**2);
  geo.computeVertexNormals();
  colorize(geo,(_x,y)=>C('#50342a').lerp(C('#c39e78'),ss(y,.24,.76)).lerp(C('#f6d39e'),ss(y,.72,1)));
  const quills=new T.InstancedMesh(geo,quillMat,dirs.length);quills.instanceMatrix.setUsage(T.DynamicDrawUsage);
  quills.frustumCulled=false;body.add(quills);
  const up=new T.Vector3(0,1,0),spikes=dirs.map((d,i)=>{
    const dir=d.clone();dir.z-=.30;dir.normalize();
    const p=new T.Vector3(d.x*.405,.01+d.y*.353,d.z*.405);
    const base=new T.Quaternion().setFromUnitVectors(up,dir),length=.110+.053*Math.max(0,d.y)+(d.z<0?.040:0)+.040*(.5+.5*Math.sin(i*2.399));
    quills.setColorAt(i,C('#ffffff').lerp(C('#ad8f86'),(i%5)*.12));
    return {p,base,length,phase:i*.62,width:.80+.22*Math.sin(i*2.3)};
  });

  const head=new T.Group();head.position.set(0,.073,.352);body.add(head);
  ellipsoid(head,skin,0,0,0,.246,.189,.170,detailed?36:24);
  ellipsoid(head,cream,0,-.022,.086,.202,.143,.139,detailed?32:20);
  ellipsoid(head,cream,0,-.052,.207,.125,.088,.087,detailed?26:16);
  const nose=ellipsoid(head,noseMat,0,-.026,.280,.050,.032,.037,18);
  ellipsoid(head,new T.MeshBasicMaterial({color:'#eed4b8',toneMapped:false}),-.016,-.015,.314,.011,.006,.004,8);
  const eyes = [];
  for (const sign of [-1, 1]) {
    const eye=new T.Group();eye.position.set(sign*.116,.041,.203);head.add(eye);
    ellipsoid(eye,ink,0,0,0,.047,.052,.026,detailed?22:14);
    const glint=ellipsoid(eye,new T.MeshBasicMaterial({color:'#fff4dc',toneMapped:false}),-.014,.016,.023,.012,.011,.006,8);
    eyes.push({ eye, glint });
  }
  for (const sign of [-1, 1]) {
    const cheek=ellipsoid(head,blush,sign*.145,-.050,.193,.040,.021,.023,detailed?14:10);
    cheek.rotation.z=sign*-.22;
  }
  const mouth=tubeCurve([new T.Vector3(-.055,-.085,.285),new T.Vector3(0,-.106,.279),new T.Vector3(.055,-.085,.285)],.006,10,5);
  mouth.material=ink;head.add(mouth);
  const ears = [];
  for (const sign of [-1, 1]) {
    const ear=new T.Group();ear.position.set(sign*.182,.150,.062);head.add(ear);
    ellipsoid(ear,skin,0,0,0,.070,.077,.045,detailed?20:12);
    ellipsoid(ear,blush,0,.005,.035,.044,.054,.017,12);
    ears.push(ear);
  }
  const feet = [];
  for (const [x, z] of [[-.16, .18], [.16, .18], [-.20, -.06], [.20, -.06]]) {
    const foot=new T.Group();foot.position.set(x,-.371,z+.063);body.add(foot);foot.userData.rest=foot.position.clone();
    ellipsoid(foot,skin,0,0,0,.068,.047,.088,detailed?18:12);
    for(const toe of [-1,1])ellipsoid(foot,cream,.025*toe,-.006,.070,.014,.013,.018,8);
    feet.push(foot);
  }
  const rig={root,spin,body,coat,head,quills,spikes,eyes,ears,feet,nose,detailed};
  poseHedgehog(rig,0);return rig;
}
export function setHedgehogDetail(rig, detailed) {
  if (!rig || rig.detailed === detailed) return;
  rig.detailed=detailed;
}
const _q=new T.Quaternion(),_e=new T.Euler(),_spike=new T.Object3D();
export function poseHedgehog(rig, t, state = {}) {
  if (!rig) return;
  const { phase = 'idle', trick = '', dragging = false, still = false, calm = false, elapsed = 0, motion } = state;
  const gait=motion?.effort||0,step=motion?.step||0;
  const time = still ? 0 : calm&&!trick ? t*.45 : t;
  const busy = phase === 'work' || phase === 'tool';
  let roll=0,hop=0,lean=0,flare=1,shiver=0,headOut=1,drop=0,wag=0,tuck=0,travel=0,nose=0;
  if(busy){shiver=.26;flare=1.025;}
  if(phase==='input'){headOut=1.13;lean=-.06;}
  if(phase==='blocked'){drop=.79;tuck=.31;flare=.95;}
  if(phase==='ready'){const g=still?1:gesture(elapsed,2.3,.22,.61);headOut+=.22*g;lean=-.14*g;nose=.31*g;}
  if(phase==='feed'){headOut=1.12;lean=.11*Math.sin(elapsed*9);}
  if(dragging){flare=1.12;shiver=.5;}
  if(trick==='roll'||trick==='tumble'){
    const d=trick==='roll'?2.6:2.2,p=ss(elapsed,.43,d-.48);
    tuck=gesture(elapsed,d,.42,.50);roll=TAU*p;travel=.29*Math.sin(p*Math.PI*2);
    hop=.081*Math.sin(p*Math.PI);flare-=.10*tuck;drop=.32*tuck;
  }
  else if(trick==='spin')wag=TAU*ease(Math.min(1,elapsed/2.2));
  else if(trick==='quiver')shiver=1.35*gesture(elapsed,1.8);
  else if(trick==='sniff'){const g=gesture(elapsed,2.2,.31,.32);headOut+=g*(.14+.038*Math.sin(elapsed*14));lean=-.09*g;nose=g;}
  else if (trick === 'yawn') { headOut = 1.1; lean = -.12; }
  else if (trick === 'sleep') { drop = 1; headOut = .2; shiver = .05; }
  else if(trick==='peek'){const hide=gesture(elapsed,.95,.23,.27),peek=gesture(elapsed-.66,1.34,.31,.45);tuck=.78*hide;headOut+=.28*peek;hop=.055*peek;}
  else if (trick === 'bounce') hop = .16 * Math.abs(Math.sin(elapsed * 8));
  else if (trick === 'push') { lean = .18; hop = .02; }
  else if (trick === 'stretch') { flare = .96; headOut = 1.18; }
  else if(trick==='curl'){tuck=gesture(elapsed,2.4,.42,.50);flare=1-.13*tuck;drop=.26*tuck;}
  else if (trick === 'jump') { const p = Math.min(1, elapsed / 1.5); hop = .30 * Math.sin(Math.PI * p); flare = p < .25 ? 1.08 : 1; }
  else if (trick === 'dance') { lean = .10 * Math.sin(elapsed * 7); headOut = 1.1; flare = 1.05; }
  else if (trick === 'sneeze') { flare = 1.12 + .05 * Math.sin(elapsed * 22); headOut = 1.2; }
  else if (trick === 'hiccup') { hop = .05 * Math.abs(Math.sin(elapsed * 6)); flare = 1.06; }
  else if (trick === 'wobble') { lean = .12 * Math.sin(elapsed * 5); }
  else if (trick === 'flare') { flare = 1.18; headOut = .9; }
  const breathe=1+Math.sin(time*(busy?3:1.7))*.018;
  rig.root.position.set(travel,hop+Math.sin(time*1.4)*.009+.027*gait*Math.abs(Math.sin(step)),0);
  rig.root.rotation.set(Math.sin(time*1.2)*.027,-.33+Math.sin(time*.92)*.085+(motion?.yaw||0),Math.sin(time*1.1)*.024+gait*.055*Math.sin(step));
  rig.spin.rotation.set(0,wag,-roll);
  if(trick==='jump')rig.body.scale.set(flare/breathe/.96,(flare*.96)/breathe,flare/breathe/.96);
  else rig.body.scale.set(flare/breathe,breathe*(1-.09*tuck),flare/breathe);
  rig.body.rotation.x=lean+drop*.10;
  rig.head.position.set(0,.073-drop*.07-tuck*.117-.035*gait,.352*headOut-drop*.10-tuck*.275+.047*gait);
  rig.head.rotation.set(drop*.28+tuck*.40+Math.sin(time*2.2)*.043-lean*.5,Math.sin(time*.9)*.18,Math.sin(time*1.3)*.048);
  rig.nose.scale.y=.032*(1+nose*.15*Math.sin(elapsed*17));
  const blink = blinkAmount(time, 4.2), asleep = trick === 'sleep' || phase === 'blocked';
  for (const { eye, glint } of rig.eyes) { eye.scale.y = asleep ? .08 : blink; glint.visible = !asleep && blink > .5; }
  rig.ears.forEach((ear, i) => {
    const sign = i ? 1 : -1;
    ear.rotation.z = sign * (-.1 - drop * .5 + Math.max(0, Math.sin(time * 3 + i * 2)) ** 8 * .2);
    ear.rotation.x = -drop * .3;
  });
  // Send the ripple from the crown towards the back instead of buzzing in place.
  const jitter=shiver*.13,amp=1+(flare-1)*.7;
  const coatKey=[jitter?Math.floor(time*60):0,jitter,amp,tuck].join('/');
  if(coatKey!==rig.coatKey){
    rig.coatKey=coatKey;
    rig.spikes.forEach(({base,p,phase,length,width},i)=>{
      const w=jitter*Math.sin(time*19+p.y*7-p.z*8+phase*.18);
      _spike.position.copy(p);_spike.quaternion.copy(base).multiply(_q.setFromEuler(_e.set(w,tuck*.16,w*.6)));
      _spike.scale.set(width,length*(amp+w*.35),width);_spike.updateMatrix();rig.quills.setMatrixAt(i,_spike.matrix);
    });
    rig.quills.instanceMatrix.needsUpdate=true;
  }
  rig.feet.forEach((foot,i)=>{
    const p=foot.userData.rest;
    const stride=Math.sin(step+(i===0||i===3?0:Math.PI));
    foot.position.set(p.x*(1-.50*tuck),p.y+.15*tuck+gait*.053*Math.max(0,stride),p.z-.16*tuck+.060*gait*stride);
    foot.rotation.x=tuck*.68+Math.sin(time*(busy?5:2.4)+i)*.12*(hop>0?2:1)+.34*gait*stride;
  });
}
