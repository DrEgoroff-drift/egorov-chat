import * as T from 'three';
import { TAU, C, loft, sweep, ellipsoid, cone, tubeCurve, blinkAmount, lightRig, gesture, ss } from './petKit.js';

import { petCharacters } from '../petCharacters.js';
export const kitsuneMoves = petCharacters.kitsune.moves;
// Lofted body, twitching ears and nine independently posed tails.
const TAILS = 9;

export function makeKitsune({ detailed = true } = {}) {
  const root = new T.Group(), body = new T.Group(); root.add(body); lightRig(root, '#ffd9a8', '#9fe8ff');
  const furMat = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .62, clearcoat: .12, clearcoatRoughness: .6, sheen: .5, sheenColor: C('#ffd9b0') });
  const furOrange = new T.MeshStandardMaterial({ color: '#e2691f', roughness: .64, metalness: .02 });
  const furCream = new T.MeshStandardMaterial({ color: '#fff0d6', roughness: .6, metalness: .02 });
  const furDark = new T.MeshStandardMaterial({ color: '#7a3410', roughness: .58 });
  const pink = new T.MeshStandardMaterial({ color: '#f0928c', roughness: .55 });
  const ink = new T.MeshPhysicalMaterial({ color: '#241812', roughness: .2, clearcoat: .8 });
  const amber = new T.MeshPhysicalMaterial({ color: '#f7b733', roughness: .15, clearcoat: .9 });
  const spark = new T.MeshBasicMaterial({ color:'#92f4ef', transparent:true, depthWrite:false, toneMapped:false });
  const gleam = new T.MeshBasicMaterial({ color:'#fff7db', toneMapped:false });

  const rows = [
    [0, -.62, .28, .24], [.12, -.55, .32, .28], [.26, -.44, .35, .31], [.40, -.32, .36, .32],
    [.54, -.19, .34, .31], [.66, -.07, .31, .28], [.78, .05, .26, .24], [.88, .16, .20, .19],
    [.95, .26, .14, .14], [1, .34, .10, .11],
  ];
  const coat = new T.Mesh(loft(rows, detailed ? 96 : 52, detailed ? 44 : 24, (s, front) => {
    const orange = C('#e2691f').lerp(C('#f59a3f'), s * .5);
    return orange.lerp(C('#fff0d6'), front * ss2(s, .34, .78) * .85);
  }).geometry, furMat);
  coat.scale.set(1.05,.86,1.02);coat.position.y=-.10;body.add(coat);

  // haunches and four paws
  const legs = [];
  for (const [x,y,z,front] of [[-.125,-.39,.256,true],[.125,-.39,.256,true],[-.287,-.47,.079,false],[.287,-.47,.079,false]]) {
    const leg=new T.Group();leg.position.set(x,y,z);body.add(leg);
    ellipsoid(leg,front?furDark:furOrange,0,-.08,0,front?.069:.109,front?.144:.115,.112,detailed?20:12);
    const paw=ellipsoid(leg,furCream,0,front?-.211:-.128,.058,.068,.045,.089,detailed?18:12);
    if(detailed)for(const toe of [-1,1])ellipsoid(leg,furCream,.028*toe,paw.position.y-.006,.123,.021,.025,.029,9);
    legs.push({ leg, paw });
  }
  for (let i = 0; i < 7; i++) {
    const a = (i - 3) * .34, t = cone(body, furCream, .052, .14, detailed ? 12 : 7);
    t.position.set(Math.sin(a) * .20, .20 + Math.cos(a) * .03, .20 - Math.abs(a) * .03);
    t.rotation.z = -a * .8; t.rotation.x = .5;
  }
  const head = new T.Group(); head.position.set(0,.43,.075); body.add(head);
  ellipsoid(head,furOrange,0,0,0,.338,.272,.272,detailed?48:26);
  for (const side of [-1,1]) {
    const marking=ellipsoid(head,furCream,side*.136,-.074,.203,.174,.088,.092,detailed?28:16);
    marking.rotation.z=side*.28;
  }
  ellipsoid(head,furCream,0,-.112,.214,.157,.097,.128,detailed?36:20);
  ellipsoid(head,ink,0,-.073,.339,.043,.029,.033,18);
  const smile=tubeCurve([new T.Vector3(-.082,-.133,.322),new T.Vector3(0,-.159,.325),new T.Vector3(.082,-.133,.322)],.008,12,6);
  smile.material=furDark;head.add(smile);
  const eyes = [];
  for (const sign of [-1, 1]) {
    const eye=new T.Group();eye.position.set(sign*.137,.036,.238);eye.rotation.z=sign*.19;head.add(eye);
    ellipsoid(eye,furDark,0,0,0,.074,.075,.035,detailed?24:14);
    ellipsoid(eye,amber,0,0,.014,.061,.063,.034,detailed?24:14);
    ellipsoid(eye,ink,0,0,.038,.041,.049,.020,detailed?22:14);
    const glint=ellipsoid(eye,gleam,-.015,.020,.054,.015,.015,.006,10);
    const brow=tubeCurve([new T.Vector3(sign*.080,.130,.236),new T.Vector3(sign*.136,.151,.231),new T.Vector3(sign*.192,.135,.216)],.010,10,6);
    brow.material=furDark;head.add(brow);
    eyes.push({ eye, glint });
  }
  for (const sign of [-1, 1]) {
    const tuft = ellipsoid(head, furCream, sign * .245, -.045, .070, .075, .065, .055, detailed ? 22 : 12);
    tuft.rotation.z = sign * .4;
  }
  const ears = [];
  for (const sign of [-1, 1]) {
    const ear = new T.Group();ear.position.set(sign*.196,.182,-.012);head.add(ear);
    ear.rotation.z=sign*-.37;
    const outer=cone(ear,furDark,.142,.335,detailed?22:12);outer.position.y=.138;outer.scale.z=.60;
    const front=cone(ear,furOrange,.124,.284,detailed?20:12);front.position.set(0,.108,.032);front.scale.z=.55;
    const inner=cone(ear,pink,.072,.208,detailed?16:10);inner.position.set(0,.105,.078);inner.scale.z=.38;
    ears.push(ear);
  }
  // nine tails: swept tubes, tip painted cream
  const tailGroup=new T.Group();tailGroup.position.set(0,-.155,-.18);tailGroup.scale.set(.84,.86,1);body.add(tailGroup);
  const tails=[],seg=detailed?20:11,radial=detailed?12:7;
  const tailMat=new T.MeshPhysicalMaterial({vertexColors:true,roughness:.58,clearcoat:.16,sheen:.6,sheenColor:C('#ffe6c0')});
  for(let k=0;k<TAILS;k++){
    const phase=k*.72;
    const sw=sweep(seg,radial,u=>Math.max(.004,(.058+.099*Math.sin(Math.PI*u)**.86-.061*u)*(1+.032*Math.sin(u*26+phase))));
    const mesh=new T.Mesh(sw.geometry,tailMat);mesh.frustumCulled=false;tailGroup.add(mesh);
    const points=Array.from({length:seg+1},()=>new T.Vector3());
    const colors=new Float32Array((seg+1)*radial*3);
    for(let i=0;i<=seg;i++){const color=tailColor(i/seg);for(let j=0;j<radial;j++)color.toArray(colors,(i*radial+j)*3);}
    sw.geometry.setAttribute('color',new T.BufferAttribute(colors,3));
    tails.push({sw,points,phase,side:(k-(TAILS-1)/2)/((TAILS-1)/2)});
  }
  // fox fire ornaments
  const fire = new T.Group(); body.add(fire);
  const fires = [];
  const sparkGeo=new T.OctahedronGeometry(.054,0);
  for(let i=0;i<4;i++){const s=new T.Mesh(sparkGeo,spark.clone());fire.add(s);fires.push(s);}
  fire.visible = false;
  const fine = [];
  for (const sign of [-1, 1]) for (let i = 0; i < 3; i++) {
    const w = tubeCurve([new T.Vector3(sign * .085, -.10 + i * .035, .27), new T.Vector3(sign * .20, -.11 + i * .045, .30), new T.Vector3(sign * .30, -.08 + i * .055, .26)], .0045, 8, 4);
    w.visible = detailed; head.add(w); fine.push(w);
  }
  for (const m of fine) m.visible = detailed;
  const rig={root,body,head,coat,ears,eyes,tails,legs,fire,fires,tailGroup,fine,detailed};
  resetTails(rig,0,DEFAULTS);
  return rig;
}
function ss2(u, a, b) { return T.MathUtils.smoothstep(u, a, b); }

export function setKitsuneDetail(rig, detailed) {
  if (!rig || rig.detailed === detailed) return;
  rig.detailed = detailed;
  for (const m of rig.fine) m.visible = detailed;
}
function tailPoints(rig, k, time, cfg) {
  const {side,phase,points}=rig.tails[k],N=points.length;
  const {fan,curl,droop,wag}=cfg,edge=Math.abs(side),tier=k%2;
  for(let i=0;i<N;i++) {
    const t=i/(N-1),lag=Math.sin(time*cfg.speed-t*2.7+phase*.64)*(cfg.amp+wag)*t*t;
    const angle=side*(.36+fan*(.50+.54*t))+lag;
    const r=(1.13-edge*.065-tier*.13)*t*(1-curl*t*.44);
    points[i].set(side*.10+Math.sin(angle)*r*(1.11-curl*.23),Math.cos(angle)*r*.87+.085*t*t-droop*t*t*.32-curl*t*.43,-.085-r*.28-tier*.07*t+curl*t*t*.36);
  }
  return points;
}
function tailColor(u) {
  const orange = C('#e2691f').lerp(C('#f7a44a'), u * .7);
  return orange.lerp(C('#ac461b'),ss(u,.34,.72)*(1-ss(u,.71,.84))*.32).lerp(C('#fff0d9'),ss(u,.72,.90));
}
function resetTails(rig,time,cfg) {
  for(let k=0;k<TAILS;k++)rig.tails[k].sw.write(tailPoints(rig,k,time,cfg));
}
const DEFAULTS={fan:.67,amp:.063,speed:2.3,curl:0,droop:.13,wag:0};
const easeTurn=p=>ss(p,0,1);
export function poseKitsune(rig, t, state = {}) {
  if (!rig) return;
  const { phase = 'idle', trick = '', dragging = false, still = false, calm = false, elapsed = 0, motion } = state;
  const gait=motion?.effort||0,step=motion?.step||0;
  const time = still ? 0 : calm&&!trick ? t*.45 : t;
  const cfg = Object.assign({}, DEFAULTS);
  const busy = phase === 'work' || phase === 'tool';
  let lift = 0, lean = 0, spin = 0, headTilt = 0, headDrop = 0, pawLift = 0, tailDrop = 0, stretch = 1;
  if(busy){cfg.fan=.76;cfg.speed=3.3;cfg.amp=.09;headTilt=.12;}
  if(phase==='input'){cfg.fan=.78;headTilt=.22;pawLift=.40;}
  if(phase==='blocked'){cfg.fan=.38;cfg.speed=.9;cfg.amp=.04;tailDrop=.81;headDrop=.88;}
  if(phase==='ready'){const perk=still?1:gesture(elapsed,2.3,.30,.68);lift=.065*perk;cfg.fan+=.42*perk;headDrop=-.24*perk;}
  if(phase==='feed')headDrop=.22+.13*Math.sin(elapsed*10);
  if(dragging){cfg.fan=.30;tailDrop=1.1;lift=.05;stretch=1.05;}
  if(trick==='wag'){const g=gesture(elapsed,2.6);cfg.wag=.22*g;cfg.speed=3.8;}
  else if(trick==='fan'){
    const g=gesture(elapsed,2.8,.63,.48),crouch=gesture(elapsed,.62,.20,.30);
    cfg.fan+=.49*g-.22*crouch;cfg.amp+=.045*g;
    lift=-.073*crouch+.043*g;headDrop=.34*crouch-.25*g;stretch=1-.075*crouch+.028*g;
  }
  else if (trick === 'spin') spin = TAU * Math.min(1, elapsed / 2.2);
  else if (trick === 'curl') { cfg.curl = .9; cfg.fan = .2; cfg.droop = .5; headDrop = .6; stretch = .96; }
  else if (trick === 'sleep') { cfg.fan = .3; cfg.speed = .8; cfg.amp = .08; headDrop = 1; lift = -.03; }
  else if(trick==='fire'){const g=gesture(elapsed,3,.50,.54);cfg.fan+=.38*g;headTilt=.24*g*Math.sin(elapsed*2.8);}
  else if (trick === 'bow') { headDrop = .9; lift = -.04; cfg.fan = .45; }
  else if (trick === 'swat') { pawLift = 1; lean = .06; }
  else if (trick === 'stretch') { stretch = 1.07; lean = .04; cfg.fan = .5; }
  else if (trick === 'dig') { cfg.fan = .55; pawLift = 1; lift = -.02; }
  else if (trick === 'sway') { cfg.fan = .75; cfg.wag = .18; }
  else if(trick==='jump'){
    const p=Math.min(1,elapsed/1.5),prep=gesture(elapsed,.33,.15,.13),land=gesture(elapsed-1.04,.46,.11,.29);
    lift=.15*Math.sin(Math.PI*ss(p,.15,.78))-.022*(prep+land);stretch=1-.09*prep-.06*land;
    cfg.fan+=.11*gesture(elapsed,1.5,.27,.36);
  }
  else if (trick === 'run') { cfg.fan = .5; cfg.speed = 3.4; lift = Math.abs(Math.sin(elapsed * 9)) * .05; lean = .12; }
  else if(trick==='chase'){const g=gesture(elapsed,3);spin=TAU*easeTurn(elapsed/3);cfg.fan-=.33*g;cfg.curl=.46*g;}
  else if (trick === 'howl') { headDrop = -.9; cfg.fan = .95; cfg.speed = 1.1; lift = .03; }
  else if(trick==='pounce'){const g=gesture(elapsed,2,.57,.68);lean=.30*g;lift=.115*g;cfg.fan-=.12*g;}
  else if(trick==='rollover'){const g=gesture(elapsed,2.4);lean=TAU*easeTurn(elapsed/2.4);cfg.fan-=.27*g;cfg.curl=.31*g;lift=.06*g;}
  else if(trick==='sneeze'){const g=gesture(elapsed,1.6);stretch=1-.065*g*(1+Math.sin(elapsed*16))*.5;headDrop=-.19*g;cfg.fan-=.21*g;}
  else if (trick === 'wiggle') { cfg.wag = .18; cfg.speed = 3.1; }
  const bob=Math.sin(time*(busy?3.2:1.5))*.012+.040*gait*Math.abs(Math.sin(step));
  cfg.fan-=.26*gait;cfg.droop+=.19*gait;
  rig.root.position.set(0,bob+lift,0);
  rig.root.rotation.set((trick==='rollover'?lean:0)+(trick==='dig'||trick==='pounce'?lean*.5:0)+.055*gait,spin-.19+Math.sin(time*1.1)*.075+(motion?.yaw||0),Math.sin(time*1.3)*.024);
  rig.root.scale.set(1, stretch, 1);
  rig.body.rotation.z = Math.sin(time * .9) * .012;
  rig.head.rotation.set(Math.sin(time * (busy ? 2.4 : 1.2)) * .04 - headDrop * .38, Math.sin(time * .8) * .10 + headTilt, Math.sin(time * 1.1) * .03 - headDrop * .10);
  rig.head.position.y=.43+Math.sin(time*1.4)*.008-headDrop*.038;
  const blink = blinkAmount(time), asleep = trick === 'sleep';
  for (const { eye, glint } of rig.eyes) { eye.scale.y = asleep ? .06 : blink; glint.visible = !asleep && blink > .5; }
  rig.ears.forEach((ear, i) => {
    const sign = i ? 1 : -1, twitch = Math.max(0, Math.sin(time * 3.1 + i * 2.4)) ** 8 * .18;
    const flat = phase === 'blocked' ? 1 : 0;
    ear.rotation.z=sign*(-.37-flat*.44-headDrop*.24+twitch)+(trick==='wiggle'?Math.sin(elapsed*13+i*1.5)*.25*gesture(elapsed,1.8):0);
    ear.rotation.x = -flat * .35 + Math.sin(time * 1.7 + i) * .03;
  });
  rig.legs.forEach(({ leg, paw }, i) => {
    const front=i<2,wave=Math.sin(time*(busy?4:2)+i*1.3)*.05;
    leg.rotation.z=wave;
    const stride=Math.sin(step+(i===0||i===3?0:Math.PI));
    leg.rotation.x=(front&&pawLift?-((trick==='dig'||trick==='swat') ? .78+.35*Math.sin(elapsed*12+i) : .35)*pawLift:0)+.57*gait*stride;
    leg.position.y=(front?-.39:-.47)+gait*.06*Math.max(0,stride);
    paw.scale.y = .045 + Math.sin(time * 2 + i) * .002;
  });
  cfg.droop += tailDrop;
  resetTails(rig,time,cfg);
  const charge=trick==='fire'?gesture(elapsed,3,.55,.55):0;
  rig.fire.visible=charge>.005;
  if(rig.fire.visible)rig.fires.forEach((s,i)=>{
    const a=elapsed*2.8+i*TAU/rig.fires.length,r=.32+.51*charge;
    s.position.set(Math.cos(a)*r,.38+Math.sin(a*2+i)*.13,Math.sin(a)*.38+.16);
    s.rotation.set(a*.9,a*.7,a);s.scale.set(charge,(1.2+i*.15)*charge,charge);
    s.material.opacity=charge*(.77+.20*Math.sin(a));
  });
}
