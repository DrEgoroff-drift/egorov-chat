import * as T from 'three';
import { TAU, C, loft, ellipsoid, cone, tubeCurve, blinkAmount, lightRig, gesture, ease, ss } from './petKit.js';

import { petCharacters } from '../petCharacters.js';
export const owlMoves = petCharacters.owl.moves;

export function makeOwl({ detailed = true } = {}) {
  const root = new T.Group(), bob = new T.Group(), body = new T.Group();
  root.add(bob); bob.add(body); lightRig(root, '#ffe0b0', '#9fe8ff');
  const feather = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .78, clearcoat: .06, sheen: 1, sheenRoughness: .8, sheenColor: C('#ffe2b8') });
  const brown = new T.MeshStandardMaterial({ color:'#445b77',roughness:.78 });
  const dark = new T.MeshStandardMaterial({ color:'#26344f',roughness:.78 });
  const rim = new T.MeshStandardMaterial({ color:'#798ba0',roughness:.78 });
  const cream = new T.MeshStandardMaterial({ color:'#e4ddca',roughness:.74 });
  const amber = new T.MeshPhysicalMaterial({ color: '#ffb62e', roughness: .12, clearcoat: 1 });
  const ink = new T.MeshPhysicalMaterial({ color: '#1d1310', roughness: .18, clearcoat: 1 });
  const beakMat = new T.MeshPhysicalMaterial({ color: '#e0a448', roughness: .4, clearcoat: .5 });
  const pink = new T.MeshStandardMaterial({ color: '#c98a6a', roughness: .6 });

  const rows = [
    [0, -.60, .26, .25], [.10, -.54, .32, .30], [.22, -.45, .36, .33], [.36, -.34, .39, .35],
    [.50, -.22, .40, .35], [.62, -.10, .38, .33], [.74, .02, .34, .29], [.85, .14, .28, .24],
    [.94, .25, .20, .17], [1, .34, .13, .12],
  ];
  const coat = new T.Mesh(loft(rows, detailed ? 96 : 52, detailed ? 44 : 24, (s, front) => {
    const back=C('#344a68').lerp(C('#536c88'),s*.58);
    const chest=C('#b2bdc3').lerp(C('#e8ddc8'),s);
    return back.lerp(chest,ss(front,.51,.95)*ss(s,0,.32));
  }).geometry, feather);
  body.add(coat);

  // Just three legible rows of chevrons, at the surface of the breast.
  const scallops=[],scallopMat=new T.MeshStandardMaterial({color:'#7f8c99',roughness:.78});
  for(let row=0;row<3;row++)for(let i=0,n=row===1?4:3;i<n;i++){
    const x=(i-(n-1)/2)*.110,y=-.37+row*.114,z=.344-x*x*.93;
    const bar=tubeCurve([new T.Vector3(x-.032,y,z-.003),new T.Vector3(x,y-.022,z+.006),new T.Vector3(x+.032,y,z-.003)],.009,6,5);
    bar.material=scallopMat;body.add(bar);scallops.push(bar);
  }
  const head=new T.Group();head.position.set(0,.435,.045);body.add(head);
  ellipsoid(head,brown,0,0,0,.371,.307,.278,detailed?48:28);
  for(const sign of [-1,1]){
    const border=ellipsoid(head,rim,sign*.136,-.015,.207,.202,.195,.091,detailed?30:18);
    const disc=ellipsoid(head,cream,sign*.130,-.019,.244,.166,.163,.075,detailed?30:18);
    border.rotation.z=disc.rotation.z=sign*.12;
  }
  const eyes = [];
  for (const sign of [-1, 1]) {
    const eye=new T.Group();eye.position.set(sign*.135,.019,.306);head.add(eye);
    ellipsoid(eye,dark,0,0,0,.106,.109,.042,detailed?24:16);
    ellipsoid(eye,amber,0,0,.019,.087,.087,.038,detailed?26:16);
    const pupil=new T.Group();eye.add(pupil);
    ellipsoid(pupil,ink,0,0,.045,.051,.054,.023,detailed?24:16);
    const glint=ellipsoid(pupil,new T.MeshBasicMaterial({color:'#fff9ec',toneMapped:false}),-.020,.024,.063,.017,.017,.007,10);
    eyes.push({eye,glint,pupil});
  }
  for (const sign of [-1, 1]) {
    const brow=tubeCurve([new T.Vector3(sign*.057,.149,.285),new T.Vector3(sign*.155,.185,.269),new T.Vector3(sign*.250,.147,.247)],.014,12,6);
    brow.material=dark;head.add(brow);
    for(let i=0;i<4;i++){
      const a=-.92+i*.43,plate=ellipsoid(head,i%2?rim:brown,sign*(.15+.155*Math.cos(a)),.014+.135*Math.sin(a),.258,.022,.039,.016,9);
      plate.rotation.z=sign*(a-Math.PI/2);
    }
  }
  const beak=new T.Group();beak.position.set(0,-.083,.331);head.add(beak);
  const beakMesh=cone(beak,beakMat,.057,.105,detailed?18:12);
  beakMesh.rotation.x=2.25;beakMesh.position.set(0,-.025,.034);beakMesh.scale.z=.82;
  const beakGlint=ellipsoid(beak,new T.MeshStandardMaterial({color:'#ffe1a3',roughness:.55}),-.014,.003,.064,.011,.010,.020,10);
  const tufts = [];
  for (const sign of [-1, 1]) {
    const tuft=new T.Group();tuft.position.set(sign*.250,.207,-.031);head.add(tuft);
    tuft.rotation.z=sign*-.50;
    const t1=cone(tuft,dark,.104,.232,detailed?16:10);t1.position.y=.077;t1.scale.z=.64;
    const t2=cone(tuft,rim,.055,.158,12);t2.position.set(sign*-.014,.065,.043);t2.scale.z=.57;
    tufts.push(tuft);
  }
  // wings: a flat paddle with feather tips, so the silhouette reads at 104 px
  const wingShape = () => {
    const sh = new T.Shape();
    sh.moveTo(0, .02);
    sh.quadraticCurveTo(-.10, -.14, -.08, -.30);
    sh.quadraticCurveTo(-.04, -.44, .06, -.46);
    sh.quadraticCurveTo(.16, -.42, .17, -.28);
    sh.quadraticCurveTo(.16, -.12, .10, -.01);
    sh.lineTo(0, .02);
    const g = new T.ExtrudeGeometry(sh, { depth: .030, bevelEnabled: true, bevelThickness: .012, bevelSize: .014, bevelSegments: 2, steps: 1, curveSegments: 10 });
    g.translate(0, 0, -.015);
    return g;
  };
  const wings = [];
  for (const sign of [-1, 1]) {
    const wing = new T.Group(); wing.position.set(sign * .315, .285, -.030); body.add(wing);
    wing.rotation.z = sign * .30;
    const paddle = new T.Mesh(wingShape(), dark); paddle.scale.x = sign; wing.add(paddle);
    for(let i=0;i<5;i++){
      const plume=ellipsoid(wing,i===0?rim:i%2?brown:dark,sign*(.002+i*.036),-.32-i*.029,.002+i*.007,.052,.149-i*.010,.028,detailed?16:10);
      plume.rotation.z=sign*(.18-i*.15);
    }
    wings.push(wing);
  }
  // tail fan
  const tail = new T.Group(); tail.position.set(0, -.46, -.20); body.add(tail);
  for (let i = 0; i < 5; i++) {
    const f = ellipsoid(tail, dark, (i - 2) * .055, -.05, -.02, .045, .150, .030, detailed ? 18 : 10);
    f.rotation.z = (i - 2) * .16; f.rotation.x = .25;
  }
  // feet
  const feet = [];
  for (const sign of [-1, 1]) {
    const foot = new T.Group(); foot.position.set(sign * .11, -.585, .10); body.add(foot);
    ellipsoid(foot, pink, 0, 0, 0, .055, .030, .080, detailed ? 18 : 10);
    for (let i = -1; i <= 1; i++) { const toe = cone(foot, pink, .020, .085, detailed ? 10 : 6); toe.rotation.x = Math.PI * .5; toe.position.set(i * .035, -.005, .075); const claw = cone(foot, ink, .012, .045, 8); claw.rotation.x = Math.PI * .42; claw.position.set(i * .035, -.012, .122); }
    feet.push(foot);
  }
  return { root, bob, body, head, coat, eyes, beak, beakMesh, wings, tail, tufts, feet, scallops, detailed };
}
export function setOwlDetail(rig, detailed) {
  if (!rig || rig.detailed === detailed) return;
  rig.detailed = detailed;
  for (const s of rig.scallops) s.visible = detailed;
}
export function poseOwl(rig, t, state = {}) {
  if (!rig) return;
  const { phase = 'idle', trick = '', dragging = false, still = false, calm = false, elapsed = 0, motion } = state;
  const glide=motion?.effort||0,turn=motion?.yaw||0;
  const time = still ? 0 : calm&&!trick ? t*.45 : t;
  const busy = phase === 'work' || phase === 'tool';
  let yaw=-.10,tilt=0,puff=1,flap=0,hop=0,drop=0,beak=0,spin=0,wingSpread=0;
  if(busy){const f=(time%3.8)/3.8;yaw=.17+.32*(ss(f,.07,.22)-2*ss(f,.45,.59)+ss(f,.79,.95));puff=1.02;}
  if(phase==='input'){yaw=.22;tilt=.22;puff=1.01;}
  if(phase==='blocked'){drop=1;puff=.94;yaw=0;}
  if(phase==='ready'){const g=still?1:gesture(elapsed,2.3,.22,.70);tilt=-.21*g;wingSpread=.48*g;}
  if(phase==='feed')beak=.23+.19*Math.sin(elapsed*8);
  if(dragging){puff=1.06;wingSpread=.80;}
  if(trick==='look'){
    const turn=ss(elapsed,.08,.43)-1.70*ss(elapsed,.95,1.30)+.70*ss(elapsed,1.85,2.26);
    yaw+=1.26*turn;tilt-=.22*gesture(elapsed,2.4)*turn;
  }
  else if(trick==='spin')yaw+=TAU*ease(Math.min(1,elapsed/2.6));
  else if(trick==='flap'){const g=gesture(elapsed,2.2,.30,.38);flap=g;wingSpread=.62*g;hop=.07*g;}
  else if(trick==='puff'){const g=gesture(elapsed,2.6,.42,.49);puff=1+.083*g;drop=.15*g;wingSpread=.22*g;}
  else if (trick === 'hoot') beak = Math.sin(Math.PI * Math.min(1, elapsed / 2)) * .7;
  else if(trick==='hop')hop=.078*Math.abs(Math.sin(elapsed*8))*gesture(elapsed,1.6);
  else if (trick === 'sleep') { drop = 1; puff = .97; }
  else if (trick === 'preen') { tilt = .35; beak = .3 * Math.sin(elapsed * 5); }
  else if (trick === 'stretch') wingSpread = Math.sin(Math.PI * Math.min(1, elapsed / 2.8)) * 1.1;
  else if (trick === 'tilt') tilt = .5 * Math.sin(Math.PI * Math.min(1, elapsed / 2.2));
  else if (trick === 'shake') { puff = 1.04; spin = Math.sin(elapsed * 22) * .05; }
  else if (trick === 'peck') beak = .6 * Math.abs(Math.sin(elapsed * 8));
  else if(trick==='fly'){const g=gesture(elapsed,3,.44,.55);hop=(.071+.022*Math.sin(elapsed*8))*g;flap=.90*g;wingSpread=.55*g;}
  else if(trick==='jump'){const g=gesture(elapsed,1.5,.57,.54);hop=.135*g;flap=.48*g;}
  else if (trick === 'dance') { puff = 1 + .04 * Math.sin(elapsed * 8); tilt = .14 * Math.sin(elapsed * 6); }
  else if (trick === 'lookback') yaw = -1.9 * Math.sin(Math.PI * Math.min(1, elapsed / 2.4));
  else if (trick === 'wave') wingSpread = .55 + .35 * Math.sin(elapsed * 9);
  else if (trick === 'fluff') puff = 1.09 + .03 * Math.sin(elapsed * 12);
  else if (trick === 'sneeze') { puff = 1.06 + .05 * Math.sin(elapsed * 20); beak = .5; }
  const breathe = 1 + Math.sin(time * (busy ? 3 : 1.6)) * .012;
  const stroke=glide*Math.sin((motion?.step||0)*.83);
  wingSpread+=.46*glide;
  rig.root.position.y=hop+.041*glide+stroke*.024;
  rig.root.rotation.y=spin+turn;
  rig.bob.rotation.z=Math.sin(time*1.1)*.02-turn*.09*glide;
  rig.body.scale.set(puff * breathe, puff / breathe, puff * breathe);
  if(trick==='jump')rig.body.scale.y*=1-.08*gesture(elapsed,1.5,.2,.35);
  rig.head.rotation.set(tilt+drop*.30,yaw+Math.sin(time*.97)*.045,tilt*.37-drop*.10);
  rig.head.position.y=.435-drop*.03+Math.sin(time*2.3)*.006;
  rig.beakMesh.rotation.x=2.25-beak*.55;
  const blink=blinkAmount(time,5.2),asleep=trick==='sleep';
  for(const {eye,glint,pupil} of rig.eyes){eye.scale.y=asleep?.08:blink*(1-drop*.25);glint.visible=!asleep&&blink>.48;pupil.position.x=Math.sin(yaw)*.019;}
  const wingPulse=Math.sin(elapsed*18);
  rig.wings.forEach((wing,i)=>{
    const sign=i?1:-1,beat=(flap?wingPulse*.55*flap:Math.sin(time*2)*.035)+stroke*.31;
    wing.rotation.z=sign*(.17+beat+wingSpread*1.24);
    wing.rotation.y=sign*(beat*.39+wingSpread*.24);
    wing.rotation.x=-.07+beat*.32;
  });
  rig.tail.rotation.x=.1+drop*.25+wingPulse*flap*.12;
  rig.feet.forEach((foot,i)=>{foot.rotation.x=-hop*.9;foot.position.y=-.585+hop*.18+Math.sin(time*2+i)*.007;});
  rig.tufts.forEach((tuft, i) => {
    const sign = i ? 1 : -1, twitch = Math.max(0, Math.sin(time * 2.7 + i)) ** 10 * .16;
    tuft.rotation.z = sign * (-.42 - drop * .5 + twitch * sign);
  });
}
