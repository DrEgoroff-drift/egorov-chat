import * as T from 'three';
import { lightRig, colorize, capsule, rowsProfile, blinkAmount, gesture, ease, ss } from './characters/petKit.js';

// Procedural chibi mermaid: one lofted body from fluke to neck, a big head with a
// face, hair strands and two arms. No assets — the silhouette is the design.
const RINGS = 40, SIDES = 18;
// [s, y, rx, rz] — s runs from the tail tip (0) to the neck (1).
const TBL = [
  [0, -1.00, .046, .052], [.08, -.93, .062, .078], [.18, -.82, .084, .104],
  [.30, -.68, .104, .130], [.42, -.52, .140, .162], [.52, -.36, .168, .180],
  [.60, -.20, .186, .196], [.68, -.04, .196, .200], [.76, .10, .188, .190],
  [.84, .24, .184, .184], [.90, .34, .182, .174], [.95, .42, .150, .150],
  [.98, .48, .075, .082], [1, .52, .062, .068],
];
const profile=rowsProfile(TBL);
const C = hex => new T.Color(hex);
const DEEP = C('#0a4d61'), MID = C('#1791a3'), LIGHT = C('#58cfc4'), SKIN = C('#f0bd95'), BELLY = C('#ffd9b0');
function bodyColor(s, front) {
  const scale = DEEP.clone().lerp(MID, T.MathUtils.smoothstep(s, 0, .42)).lerp(LIGHT, T.MathUtils.smoothstep(s, .34, .56) * .45);
  const skin = SKIN.clone().lerp(BELLY, front * .45);
  return scale.lerp(skin, T.MathUtils.smoothstep(s, .58, .70)).multiplyScalar(1 - .045 * Math.sin(s * 52));
}
function bodyGeometry() {
  const pos = new Float32Array((RINGS + 1) * SIDES * 3), col = new Float32Array(pos.length), ix = [];
  for (let i = 0; i <= RINGS; i++) {
    const s = i / RINGS, { y, rx, rz } = profile(s);
    for (let j = 0; j < SIDES; j++) {
      const a = 2 * Math.PI * j / SIDES, k = (i * SIDES + j) * 3;
      pos[k] = rx * Math.sin(a); pos[k + 1] = y; pos[k + 2] = rz * Math.cos(a);
      const c = bodyColor(s, Math.max(0, Math.cos(a)));
      col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
      if (i < RINGS) {
        const a0 = i * SIDES + j, b0 = i * SIDES + (j + 1) % SIDES, c0 = (i + 1) * SIDES + j, d0 = (i + 1) * SIDES + (j + 1) % SIDES;
        ix.push(a0, b0, c0, b0, d0, c0);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('color', new T.BufferAttribute(col, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}
// Wave amplitude dies out toward the hips: the tail moves, the torso barely does.
function bendX(s, t, amp, freq, curl) {
  const e = Math.pow(Math.max(0, 1 - s), 2.2);
  return amp * e * Math.sin(t * freq - s * 2.2) + curl * Math.pow(Math.max(0, 1 - s), 2.8) + .055 * Math.sin(Math.PI * (1 - s) * 1.15);
}
function fan() {
  const shape = new T.Shape();
  shape.moveTo(0, .08);
  shape.quadraticCurveTo(-.18, .02, -.30, -.08);
  shape.quadraticCurveTo(-.38, -.16, -.42, -.32);
  shape.quadraticCurveTo(-.26, -.30, -.14, -.20);
  shape.quadraticCurveTo(-.05, -.14, 0, -.10);
  shape.quadraticCurveTo(.05, -.14, .14, -.20);
  shape.quadraticCurveTo(.26, -.30, .42, -.32);
  shape.quadraticCurveTo(.38, -.16, .30, -.08);
  shape.quadraticCurveTo(.18, .02, 0, .08);
  const g = new T.ExtrudeGeometry(shape, { depth: .018, bevelEnabled: true, bevelThickness: .007, bevelSize: .010, bevelSegments: 2, steps: 1, curveSegments: 8 });
  g.translate(0, 0, -.009);
  return g;
}
export function makeMermaid({ detailed = false } = {}) {
  const root = new T.Group(), body = new T.Group();
  body.position.y = .23; root.add(body); lightRig(root, '#ffe2c0', '#9fe8ff');
  const coat = new T.Mesh(bodyGeometry(), new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .42, clearcoat: .32, clearcoatRoughness: .3 }));
  body.add(coat);
  const skin = new T.MeshStandardMaterial({ color: '#f0bd95', roughness: .54, metalness: .02 });
  const finMat=new T.MeshPhysicalMaterial({vertexColors:true,roughness:.48,clearcoat:.27,side:T.DoubleSide});
  const fin=()=>colorize(fan(),(x,y)=>C('#167c8f').lerp(C('#77e4cf'),ss(-y,.04,.30)*(.71+.29*Math.abs(x)/.43)));
  const hairMat = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .40, metalness: .06, clearcoat: .25, clearcoatRoughness: .5, sheen: .6, sheenColor: C('#ffd0a8') });
  const hairLite = hairMat;
  const hairSolid = new T.MeshPhysicalMaterial({ color: '#a8411f', roughness: .42, metalness: .06, clearcoat: .22, clearcoatRoughness: .5, sheen: .5, sheenColor: C('#ffd0a8') });
  const coral = new T.MeshPhysicalMaterial({ color: '#ff8f74', roughness: .3, clearcoat: .5 });
  const white = new T.MeshPhysicalMaterial({ color: '#fffdf6', roughness: .16, clearcoat: .6 });
  const iris = new T.MeshPhysicalMaterial({ color: '#1f4a63', roughness: .1, clearcoat: .85 });
  const ink = new T.MeshStandardMaterial({ color: '#5a2f2b', roughness: .55 });
  const fluke = new T.Group(); body.add(fluke);
  const lobes=new T.Mesh(fin(),finMat);lobes.scale.setScalar(1.07);fluke.add(lobes);
  const ribMat=new T.MeshStandardMaterial({color:'#81dfc9',roughness:.60});
  for(const side of [-1,1])for(let i=0;i<2;i++){
    const points=[[.034,-.033],[.14,-.087-i*.028],[.25+i*.045,-.15-i*.061]].map(([x,y])=>new T.Vector3(side*x,y,.014));
    const rib=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),12,.007,6),ribMat);fluke.add(rib);
  }
  for (const sign of [-1, 1]) {
    const hip = new T.Mesh(fin(), finMat); hip.position.set(sign * .085, -.26, -.03);
    hip.scale.set(sign * .22, .22, .7); hip.rotation.z = sign * 1.32; body.add(hip);
  }
  const head = new T.Group(); head.position.set(0, .72, 0); body.add(head);
  const skull = new T.Mesh(new T.SphereGeometry(1, detailed ? 32 : 24, detailed ? 24 : 18), skin);
  skull.scale.set(.268, .300, .278); head.add(skull);
  const nose = new T.Mesh(new T.SphereGeometry(1, 10, 8), skin);
  nose.position.set(0, -.045, .262); nose.scale.set(.018, .014, .020); head.add(nose);
  const smile = new T.Mesh(new T.TorusGeometry(.040, .008, 6, 16, Math.PI), ink);
  smile.position.set(0, -.135, .232); smile.rotation.set(.18, 0, Math.PI); head.add(smile);
  const cheek = new T.MeshStandardMaterial({ color: '#ef9c8c', roughness: .62, transparent: true, opacity: .5 });
  const eyes = [];
  for (const sign of [-1, 1]) {
    const eye = new T.Group(); eye.position.set(sign * .098, -.012, .238); head.add(eye);
    const ball = new T.Mesh(new T.SphereGeometry(1, 18, 12), white); ball.scale.set(.052, .060, .028); eye.add(ball);
    const pupil = new T.Mesh(new T.SphereGeometry(1, 16, 10), iris); pupil.position.z = .018; pupil.scale.set(.030, .036, .016); eye.add(pupil);
    const glint = new T.Mesh(new T.SphereGeometry(1, 8, 6), new T.MeshBasicMaterial({ color: '#ffffff' }));
    glint.position.set(-.010, .014, .034); glint.scale.setScalar(.0085); eye.add(glint);
    const brow = new T.Mesh(new T.TorusGeometry(.046, .0070, 5, 10, Math.PI * .8), hairSolid);
    brow.position.set(sign * .098, .062, .228); brow.rotation.set(.1, 0, sign * -.12); head.add(brow);
    const blush = new T.Mesh(new T.SphereGeometry(1, 12, 8), cheek);
    blush.position.set(sign * .140, -.078, .196); blush.scale.set(.048, .024, .014); head.add(blush);
    eyes.push({ eye, glint });
  }
  const hairGrad = g => colorize(g, (x, y) => C('#8f3218').lerp(C('#e8955c'), T.MathUtils.smoothstep(-y, -.30, .26)));
  const cap = new T.Mesh(new T.SphereGeometry(1, 26, 16, 0, Math.PI * 2, 0, Math.PI * .52), hairSolid);
  cap.position.set(0, .030, -.020); cap.scale.set(.278, .305, .288); head.add(cap);
  const backHair = new T.Mesh(new T.SphereGeometry(1, 20, 14), hairSolid);
  backHair.position.set(0, -.150, -.150); backHair.scale.set(.215, .230, .150); head.add(backHair);
  const hair = new T.Group(); head.add(hair); const fine = [];
  const back = detailed ? 9 : 6;
  for (let i = 0; i < back; i++) {
    const u = i / (back - 1), side = (u - .5) * 2, sx = side * .21;
    const pts = [new T.Vector3(sx * .28, .24, -.06), new T.Vector3(sx * .95, .16, -.15), new T.Vector3(sx * 1.28, .00, -.19), new T.Vector3(sx * 1.18 + side * .04, -.20, -.185), new T.Vector3(sx * .94 + side * .06, -.38, -.150)];
    const tube = new T.Mesh(hairGrad(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 16, .026 + .012 * (1 - Math.abs(side)), 6, false)), hairMat);
    tube.userData = { sway: .05 + u * .04, phase: i * 1.6 };
    hair.add(tube);
    if (i >= 6) { tube.visible = false; fine.push(tube); }
  }
  for (const sign of [-1, 1]) {
    const pts = [new T.Vector3(sign * .225, .120, .045), new T.Vector3(sign * .260, -.020, .030), new T.Vector3(sign * .250, -.170, .015), new T.Vector3(sign * .215, -.300, .000)];
    const tube = new T.Mesh(hairGrad(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 12, .017, 6, false)), hairMat);
    tube.userData = { sway: .06, phase: sign * 2.1 };
    hair.add(tube);
  }
  for (let i = -1; i <= 1; i++) {
    const pts = [new T.Vector3(i * .10, .250, .070), new T.Vector3(i * .13, .190, .150), new T.Vector3(i * .15, .120, .175), new T.Vector3(i * .145, .085, .165)];
    const bang = new T.Mesh(hairGrad(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 10, .020 - Math.abs(i) * .004, 6, false)), hairMat);
    bang.userData = { sway: .03, phase: i * 2.2 }; hair.add(bang);
  }
  // Two slivers follow the temple like a tiny stream indicator.
  const clipMat=new T.MeshStandardMaterial({color:'#63d8c3',roughness:.29,metalness:.16});
  for(let i=0;i<2;i++){
    const clip=capsule(head,clipMat,.189+i*.026,.137+i*.035,.188-i*.006,.016,.052,8);
    clip.rotation.z=-.91;
  }
  const arms = [];
  for (const sign of [-1, 1]) {
    const arm = new T.Group(); arm.position.set(sign * .200, .375, .010); body.add(arm);
    const upper = capsule(arm, skin, 0, -.075, 0, .043, .085, detailed ? 18 : 12);
    const shoulder = new T.Mesh(new T.SphereGeometry(1, 12, 10), skin);
    shoulder.scale.set(.056, .056, .052); arm.add(shoulder);
    const fore = new T.Group(); fore.position.y = -.148; arm.add(fore);
    const lower = capsule(fore, skin, 0, -.068, 0, .034, .075, detailed ? 18 : 12);
    const hand = new T.Mesh(new T.SphereGeometry(1, 16, 12), skin);
    hand.position.y = -.118; hand.scale.set(.043, .050, .030); fore.add(hand);
    capsule(fore, skin, sign * -.032, -.008, .010, .010, .028, 8).rotation.z = sign * .5;
    arm.userData = { sign, fore };
    arms.push(arm);
  }
  for (const sign of [-1, 1]) {
    const shell = new T.Mesh(new T.SphereGeometry(1, 16, 12), coral);
    shell.position.set(sign * .074, .245, .150); shell.scale.set(.070, .056, .034); body.add(shell);
  }
  const motes = new T.Group(); body.add(motes); const moteList = [];
  const bubble=new T.SphereGeometry(.022,10,8);
  for(let i=0;i<5;i++){const m=new T.Mesh(bubble,new T.MeshBasicMaterial({color:'#82eadd',transparent:true,depthWrite:false,toneMapped:false}));motes.add(m);moteList.push(m);}
  const neck = new T.Mesh(new T.CylinderGeometry(.070, .085, .10, 12), skin);
  neck.position.set(0, .520, 0); body.add(neck);
  if (!detailed) for (const m of fine) m.visible = false;
  return { root, body, coat, head, hair, eyes, arms, fluke, fine, detailed, motes, moteList };
}
export function setMermaidDetail(rig, detailed) {
  if (!rig || rig.detailed === detailed) return;
  rig.detailed = detailed;
  for (const m of rig.fine) m.visible = detailed;
}
const TAU = Math.PI * 2;
export function poseMermaid(rig, t, { phase = 'idle', trick = '', dragging = false, heading = 'right', still = false, calm = false, elapsed = 0, motion } = {}) {
  if (!rig) return;
  const time=still?0:calm&&!trick?t*.53:t,busy=phase==='work'||phase==='tool';
  const baseFreq=phase==='blocked'?1.05:busy?2.6:1.65;
  let amp=phase==='blocked'?.080:busy?.209:.158;
  let curl=0,lift=0,tilt=0,spin=0,flip=0,armsUp=0,hairLift=0,stretch=1,bank=0,travel=0;
  const u=elapsed,wave=trick==='wave'?gesture(u,2.4,.40,.43):0,hair=trick==='hair'?gesture(u,2.6,.61,.53):0;
  const dive=trick==='dive'?gesture(u,2.7,.62,.58):0,swim=trick==='swim'?gesture(u,5.5,.65,.65):0;
  const ready=phase==='ready'?(still?1:gesture(u,2.3,.35,.75)):0;
  if(calm)amp*=.72;
  if(ready){lift=.068*ready;armsUp=.35*ready;}
  if(dragging){armsUp=1.1;lift=.04;stretch=1.04;hairLift=.16;}
  if(trick==='swim'){tilt=-.56*swim;bank=-.42*swim;travel=.16*swim*Math.sin(u*1.3);amp*=1+.59*swim;curl=-.085*swim;armsUp=.42*swim;}
  else if(trick==='spin')spin=TAU*ease(Math.min(1,u/2.4));
  else if(trick==='flip'){const p=ease(Math.min(1,u/1.9));flip=-TAU*p;lift=.07*Math.sin(Math.PI*p);bank=.51*Math.sin(Math.PI*p);}
  else if(trick==='wave'){armsUp=.46*wave;bank=.10*wave;}
  else if(trick==='hair'){tilt=.12*hair;bank=.14*hair;hairLift=.21*hair;}
  else if (trick === 'peek') { curl = .06; lift = -.03; armsUp = 1.9; }
  else if (trick === 'sleep') { tilt = -.34; amp *= .45; lift = -.02; }
  else if (trick === 'sit') { tilt = -.42; lift = -.14; curl = .34; amp *= .6; }
  else if(trick==='dive'){lift=-.19*dive;tilt=.66*dive;bank=.42*dive;travel=.14*dive;curl=-.10*dive;amp*=1+.6*dive;}
  else if(trick==='tailwalk'){const g=gesture(elapsed,3.2,.46,.46);tilt=.08*g;lift=(.078+.018*Math.sin(time*2))*g;amp*=1-.65*g;}
  else if(trick==='jump'){const g=gesture(elapsed,1.5,.52,.51);lift=.134*g;stretch=1-.07*g;bank=-.15*g;}
  else if (trick === 'dance') { tilt = .06; amp *= 1.3; }
  else if (trick === 'bow') { tilt = .52; armsUp = -.25; }
  else if (trick === 'think') { tilt = .06; }
  else if (trick === 'taillash') { amp *= 2.3; curl = .06; }
  const glide=motion?.effort||0,turn=motion?.yaw||0,sway=Math.sin(time*1.25)*.05;
  amp*=1+.44*glide;
  rig.root.position.set(travel,Math.sin(time*(busy?2.4:1.52))*.041+lift,0);
  rig.root.rotation.set(tilt+flip,spin+sway-.16+turn,bank+sway*.88+(phase==='blocked'?-.05:0)-turn*.28*glide);
  rig.root.scale.set(1, stretch, 1);
  rig.body.rotation.z = Math.sin(time * 1.35) * .012;
  { // lofted body: recompute the spine wave; the flukes follow its tip
    const p = rig.coat.geometry.attributes.position;
    let tipX = 0, tipY = -1, nextX = 0, nextY = -1;
    for (let i = 0; i <= RINGS; i++) {
      const s = i / RINGS, { y, rx } = profile(s), x = bendX(s, time, amp, baseFreq, curl);
      for (let j = 0; j < SIDES; j++) p.array[(i * SIDES + j) * 3] = x + rx * Math.sin(TAU * j / SIDES);
      if (i === 0) { tipX = x; tipY = y; }
      if (i === 1) { nextX = x; nextY = y; }
    }
    p.needsUpdate = true;
    if (!still) rig.coat.geometry.computeVertexNormals();
    const lean = Math.atan2(nextX - tipX, (nextY - tipY) * 3.2);
    rig.fluke.position.set(tipX, tipY + .045, 0);
    rig.fluke.rotation.set(0, 0, lean + Math.sin(time * baseFreq * 1.1 - .6) * .20 * (amp / .17) + (trick === 'sit' ? .30 : 0));
  }
  { // head: look, nod, breathe
    const nod = Math.sin(time * (busy ? 2.2 : 1.2)) * .05;
    rig.head.rotation.set(nod + (trick === 'sleep' ? .16 : 0), Math.sin(time * .7) * .12 + (heading === 'left' ? -.12 : .12) * (trick === 'swim' ? 0 : 1) + (trick === 'look' ? Math.sin(Math.PI * Math.min(1, u / 2.4)) * 1.0 : 0), tilt * .25 + (trick === 'think' ? .18 : 0));
    rig.head.position.y = .72 + Math.sin(time * (busy ? 2.6 : 1.3)) * .008;
  }
  { // blink: short every few seconds; closed while asleep
    const asleep=trick==='sleep',blink=blinkAmount(time),squint=phase==='blocked'?.55:1;
    for(const {eye,glint} of rig.eyes){eye.scale.y=asleep?.08:blink*squint;glint.visible=!asleep&&blink>.5;}
  }
  for (const hair of rig.hair.children) {
    const s = hair.userData, wave = Math.sin(time * (busy ? 2.8 : 1.7) + s.phase);
    hair.rotation.set(wave * s.sway + hairLift, 0, -wave * .05);
    hair.position.x = wave * .010;
  }
  const wake=still?0:Math.max(dive,swim*.84,ready*.78);
  rig.motes.visible=wake>.005;
  if(rig.motes.visible)rig.moteList.forEach((m,i)=>{
    const p=(u*.66+i/rig.moteList.length)%1;
    m.position.set(-.35-.31*p+Math.sin(p*TAU+i)*.09,-.11+.85*p,.23);
    m.scale.setScalar(.56+.47*p);m.material.opacity=wake*ss(p,0,.16)*(1-ss(p,.64,1));
  });
  rig.arms.forEach((arm, i) => {
    const { sign, fore } = arm.userData, bump = Math.sin(time * (busy ? 3.4 : 1.8) + i * 1.9);
    const back = phase === 'blocked' ? .35 : 1;
    arm.rotation.set(bump * .05, 0, sign * (.26 + bump * .05) * back - armsUp * sign * .62);
    fore.rotation.z=sign*.08;
    if(wave&&sign>0){arm.rotation.z+=wave*1.27;fore.rotation.z=wave*(.67+.38*Math.sin(u*11));}
    if(hair&&sign>0){arm.rotation.z+=hair*1.84;fore.rotation.z=hair*(.87+.15*Math.sin(u*5));}
    if(trick==='peek')arm.rotation.z=sign*2.19;
    if(trick==='dance')arm.rotation.z=sign*(.9+.75*Math.sin(u*5+i*2.1));
    if(trick==='think'&&sign>0){arm.rotation.z=2.05;fore.rotation.z=1.15;}
    if(trick==='bow')arm.rotation.z=sign*.42;
  });
}
