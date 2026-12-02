import * as T from 'three';

// Shared sculpting kit for procedural pets: no textures, no external assets.
// Everything a character needs is a lofted body, swept tubes (tails, feathers,
// spikes) and a handful of primitives, plus pose helpers.
export const TAU = Math.PI * 2;
export const C = hex => new T.Color(hex);
export const lerp = (a, b, u) => a + (b - a) * u;
export const ss = (u, a, b) => T.MathUtils.smoothstep(u, a, b);
export const ease = u => u * u * (3 - 2 * u);
export const gesture = (t, duration, attack=.22, release=.27) => ss(t,0,attack)*ss(duration-t,0,release);

// [s, y, rx, rz] rows, s from 0 (bottom) to 1 (top). Use a monotone
// Hermite slope so the coat doesn't show flat bands at each control ring.
export function rowsProfile(rows) {
  const slope=(i,k)=>(rows[i+1][k]-rows[i][k])/(rows[i+1][0]-rows[i][0]);
  const slopes=rows.map((_,i)=>[2,3].map(k=>{
    if(!i)return slope(i,k);
    if(i===rows.length-1)return slope(i-1,k);
    const a=slope(i-1,k),b=slope(i,k);
    return a*b>0?2*a*b/(a+b):0;
  }));
  return s => {
    let i = 0; while (i < rows.length - 2 && s > rows[i + 1][0]) i++;
    const a=rows[i],b=rows[i+1],w=b[0]-a[0],u=T.MathUtils.clamp((s-a[0])/w,0,1),v=1-u;
    const r=k=>lerp(a[k],b[k],ease(u))+w*u*v*(v*slopes[i][k-2]-u*slopes[i+1][k-2]);
    return { y:lerp(a[1],b[1],u), rx:r(2), rz:r(3) };
  };
}

// Elliptic loft along Y. colorAt(s, frontness) paints vertex colours once;
// write() re-sweeps the spine so the pose can bend the body without skinning.
export function loft(rows, rings, sides, colorAt) {
  const geo = new T.BufferGeometry(), n = (rings + 1) * sides;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), ix = [], profile = rowsProfile(rows);
  for (let i = 0; i <= rings; i++) {
    const s = i / rings, { y, rx, rz } = profile(s);
    for (let j = 0; j < sides; j++) {
      const a = TAU * j / sides, k = (i * sides + j) * 3;
      pos[k] = rx * Math.sin(a); pos[k + 1] = y; pos[k + 2] = rz * Math.cos(a);
      const c = colorAt ? colorAt(s, Math.max(0, Math.cos(a))) : { r: 1, g: 1, b: 1 };
      col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
      if (i < rings) {
        const a0 = i * sides + j, b0 = i * sides + (j + 1) % sides, c0 = (i + 1) * sides + j, d0 = (i + 1) * sides + (j + 1) % sides;
        ix.push(a0, b0, c0, b0, d0, c0);
      }
    }
  }
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('color', new T.BufferAttribute(col, 3));
  geo.setIndex(ix);
  geo.computeVertexNormals();
  return {
    geometry: geo, profile,
    // bend(s) -> lateral offset at that spine position
    write(bend = () => 0) {
      for (let i = 0; i <= rings; i++) {
        const s = i / rings, { rx } = profile(s), x = bend(s);
        for (let j = 0; j < sides; j++) pos[(i * sides + j) * 3] = x + rx * Math.sin(TAU * j / sides);
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

// Swept tube along a live polyline: tails, tentacles, feathers, spikes.
// points: [{x,y,z}] with at least two entries; radii optional per point.
export function sweep(segments, radial, radiusAt) {
  const geo = new T.BufferGeometry(), n = (segments + 1) * radial;
  const pos=new Float32Array(n*3),normals=new Float32Array(n*3),ix=[];
  const cos=Array.from({length:radial},(_,i)=>Math.cos(TAU*i/radial)),sin=Array.from({length:radial},(_,i)=>Math.sin(TAU*i/radial));
  const widths=new Float32Array(segments+1);
  for (let i = 0; i < segments; i++) for (let j = 0; j < radial; j++) {
    const a0 = i * radial + j, b0 = i * radial + (j + 1) % radial, c0 = (i + 1) * radial + j, d0 = (i + 1) * radial + (j + 1) % radial;
    ix.push(a0, b0, c0, b0, d0, c0);
  }
  geo.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('normal',new T.BufferAttribute(normals,3).setUsage(T.DynamicDrawUsage));
  geo.setIndex(ix);
  const t = new T.Vector3(), b = new T.Vector3(), nrm = new T.Vector3(), prev = new T.Vector3(), next = new T.Vector3(), ref = new T.Vector3();
  return {
    geometry: geo,
    write(points, radii) {
      for(let i=0;i<=segments;i++)widths[i]=(radii||radiusAt)?.(i/segments)??.04;
      for (let i = 0; i <= segments; i++) {
        const u = i / segments, p = points[Math.min(points.length - 1, Math.round(u * (points.length - 1)))];
        prev.copy(points[Math.max(0, Math.round(u * (points.length - 1)) - 1)]);
        next.copy(points[Math.min(points.length - 1, Math.round(u * (points.length - 1)) + 1)]);
        t.subVectors(next,prev);const len=t.length();if(len<1e-6)t.set(0,1,0);else t.multiplyScalar(1/len);
        // Transport the previous ring's frame down the sweep instead of
        // swapping axes whenever a tail crosses an angle threshold.
        if (!i) ref.set(0, 0, 1);
        else ref.copy(nrm);
        if (Math.abs(t.dot(ref)) > .98) ref.set(0, 1, 0);
        b.crossVectors(t, ref).normalize(); nrm.crossVectors(b, t).normalize();
        const r=widths[i],slope=(widths[Math.min(segments,i+1)]-widths[Math.max(0,i-1)])/Math.max(.001,len);
        const unit=1/Math.hypot(1,slope);
        for(let j=0;j<radial;j++){
          const k=(i*radial+j)*3,c=cos[j],s=sin[j];
          const x=nrm.x*c+b.x*s,y=nrm.y*c+b.y*s,z=nrm.z*c+b.z*s;
          pos[k]=p.x+x*r;pos[k+1]=p.y+y*r;pos[k+2]=p.z+z*r;
          normals[k]=(x-t.x*slope)*unit;normals[k+1]=(y-t.y*slope)*unit;normals[k+2]=(z-t.z*slope)*unit;
        }
      }
      geo.attributes.position.needsUpdate=true;
      geo.attributes.normal.needsUpdate=true;
    },
  };
}

export function ellipsoid(parent, material, x, y, z, sx, sy, sz, segments = 24) {
  const m = new T.Mesh(new T.SphereGeometry(1, segments, Math.max(8, Math.round(segments * .7))), material);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m); return m;
}
export function cone(parent, material, radius, height, segments = 16) {
  const m = new T.Mesh(new T.ConeGeometry(radius, height, segments), material);
  parent.add(m); return m;
}
export function box(parent, material, sx, sy, sz) {
  const m = new T.Mesh(new T.BoxGeometry(sx, sy, sz), material);
  parent.add(m); return m;
}
export function tubeCurve(points, radius, tubular = 24, radial = 8) {
  return new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points), tubular, radius, radial, false));
}
// Fibonacci sphere directions: even spike/feather distribution.
export function fibonacci(count) {
  const out = [], golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / Math.max(1, count - 1)) * 2, r = Math.sqrt(Math.max(0, 1 - y * y)), a = golden * i;
    out.push(new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  return out;
}
export function blinkAmount(t, period = 4.6) {
  const u=(t+1.4)%period;
  return 1-.94*ss(u,0,.065)*(1-ss(u,.08,.18));
}
export function triangles(root) {
  let n = 0;
  root.traverse(o => { if (o.isMesh) n += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); });
  return Math.round(n);
}

// Paint vertex colours from a world-space sampler (gradients, scale bands, fur tips).
export function colorize(geo, fn) {
  const p = geo.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const c = fn(p.getX(i), p.getY(i), p.getZ(i), i);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new T.BufferAttribute(col, 3));
  return geo;
}
// Character-local lighting: the shared scene is flat, this gives the fur and
// skin a rim and a warm key without touching Ping's setup.
export function lightRig(parent, key = '#ffe0b8', rim = '#9fe8ff') {
  const a = new T.PointLight(key, 4, 3.2, 2); a.position.set(-.9, .9, 1.1); parent.add(a);
  const b = new T.PointLight(rim, 3.2, 3.4, 2); b.position.set(1.0, -.2, -.9); parent.add(b);
  return [a, b];
}
export function capsule(parent, material, x, y, z, r, len, seg = 18) {
  const m = new T.Mesh(new T.CapsuleGeometry(r, len, Math.max(4, seg / 3), seg), material);
  m.position.set(x, y, z); parent.add(m); return m;
}
// Squash and stretch around a pivot: k>1 stretches up, k<1 flattens.
export function squash(obj, k) { obj.scale.set(1 / Math.sqrt(k), k, 1 / Math.sqrt(k)); }
// Cheap fur ripple: irregular radius so tubes stop looking like ribbons.
export function furRipple(u) { return 1 + .11 * Math.sin(u * 21) + .05 * Math.sin(u * 47 + 1.7); }
