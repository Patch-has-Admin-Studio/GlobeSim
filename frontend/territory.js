import { colorMetric } from "./explorer.js";
import * as T from "./vendor/three.module.js";

// Use the same uniform objects in terrain() and redraw(), including when
// the first frame is an old recording with no canonical claim data.
export function controlUniforms(view) {
  view.controlFaces ??= { value: null };
  view.hasControl ??= { value: false };
  view.territories ??= { value: null };
  view.sites ??= { value: null };
}

function release(slot) {
  slot.value?.dispose();
  slot.value = null;
}

export function disposeControl(view) {
  release(view.controlFaces);
  release(view.territories);
  release(view.sites);
  view.hasControl.value = false;
}

// Four RGBA texels per face. The header gives the junction in barycentric
// coordinates and a bitmask of claimed vertices. Each subsequent texel
// describes the edge OPPOSITE a corner, ordered B→C, C→A, A→B.
// RGB codes fit exactly into 24 bits. Zero is reserved for neutral ground.
export function controlTable(state, world, previous) {
  const { claims, cuts } = state.diplomacy.control;
  const { points, faces } = world;
  const length = Math.max(1, Math.ceil(faces.length / 256)) * 4096;
  const table =
    previous?.length === length ? previous.fill(0) : new Float32Array(length);
  const paint = new Uint32Array(points.length);
  const palette = new Map();
  const color = new T.Color();
  for (const [tile, city] of claims) {
    const nation = state.cities[city]?.nation;
    if (nation == null) continue;
    if (!palette.has(nation)) {
      color.setHSL((nation * 0.618034) % 1, 0.71, 0.62);
      palette.set(
        nation,
        (Math.round(color.r * 255) << 16) |
          (Math.round(color.g * 255) << 8) |
          Math.round(color.b * 255),
      );
    }
    paint[tile] = palette.get(nation);
  }
  const entries = new Map(),
    size = points.length;
  for (const [i, j, lo, hi] of cuts) {
    entries.set(i * size + j, lo * 10001 + hi);
    entries.set(j * size + i, (10000 - hi) * 10001 + (10000 - lo));
  }
  for (let f = 0; f < faces.length; f++) {
    const face = faces[f],
      base = f * 16;
    const mask =
      (paint[face[0]] ? 1 : 0) |
      (paint[face[1]] ? 2 : 0) |
      (paint[face[2]] ? 4 : 0);
    if (!mask) continue;
    table[base + 3] = mask;
    let count = 0;
    for (let k = 0; k < 3; k++) {
      const a = (k + 1) % 3,
        b = (k + 2) % 3;
      const i = face[a],
        j = face[b],
        slot = base + (k + 1) * 4;
      table[slot] = paint[i];
      table[slot + 1] = paint[j];
      const cuts = entries.get(i * size + j);
      if (cuts == null) {
        table[slot + 2] = table[slot + 3] = -1;
        continue;
      }
      const lo = Math.floor(cuts / 10001),
        hi = cuts % 10001;
      table[slot + 2] = lo / 10000;
      table[slot + 3] = hi / 10000;
      // A shared border contributes one transition, a gap two. A neutral
      // endpoint has no transition at the vertex itself.
      if (lo > 0 && lo < 10000) {
        table[base + a] += 10000 - lo;
        table[base + b] += lo;
        count++;
      }
      if (hi !== lo && hi > 0 && hi < 10000) {
        table[base + a] += 10000 - hi;
        table[base + b] += hi;
        count++;
      }
    }
    // Collinear transitions (e.g. a neutral notch on one edge) need an
    // interior junction too, otherwise one fan sector has zero area.
    const valid = table[base] && table[base + 1] && table[base + 2];
    for (let i = base; i < base + 3; i++) {
      if (!count) table[i] = 1 / 3;
      else {
        const mean = table[i] / (10000 * count);
        // A narrow notch should end close to its own edge.
        table[i] = valid ? mean : 0.82 * mean + 0.06;
      }
    }
  }
  return table;
}

function politicalControl(state, world, view) {
  const slot = view.controlFaces;
  const data = controlTable(state, world, slot.value?.image.data);
  if (data !== slot.value?.image.data) {
    release(slot);
    slot.value = new T.DataTexture(
      data,
      1024,
      data.length / 4096,
      T.RGBAFormat,
      T.FloatType,
    );
  }
  slot.value.needsUpdate = true;
}

// Spatial bins contain only candidate settlements. The terrain shader evaluates
// the control field at each fragment, including across grid and ocean seams.
export function territory(state, world, uniforms, theme) {
  controlUniforms(uniforms);
  uniforms.hasControl.value =
    theme === "Political" && !!state.diplomacy?.control;
  if (uniforms.hasControl.value) {
    release(uniforms.territories);
    release(uniforms.sites);
    politicalControl(state, world, uniforms);
    return;
  }
  release(uniforms.controlFaces);
  const sites = [];
  for (const c of state.cities) {
    if (!c.n) continue;
    const [x, y, z, h] = world.points[c.tile];
    const radius =
      (0.003 +
        Math.log10(c.n + 1) * 0.0055 +
        Math.min(0.006, c.trade * 0.004)) *
      (1 - c.damage * 0.38);
    sites.push({
      x,
      y,
      z,
      h,
      radius,
      nation: c.nation,
      metric: colorMetric(theme, c),
    });
  }
  for (const w of state.wars) {
    const [a, b] = w.sides.map((i) => state.cities[i]);
    const [u, v] = [a, b].map(
      (c) => new T.Vector3(...world.points[c.tile].slice(0, 3)),
    );
    const span = u.distanceTo(v);
    const flank = new T.Vector3().crossVectors(u, v).normalize();
    for (let j = 0; j < 3; j++) {
      for (let side = 0; side < 2; side++) {
        if (!w.forces[side][j]) continue;
        const base = side ? b : a;
        const pos = u
          .clone()
          .lerp(
            v,
            T.MathUtils.clamp(
              w.fronts[j] + (side ? 0.135 : -0.135),
              0.03,
              0.97,
            ),
          )
          .addScaledVector(flank, (j - 1) * Math.min(span * 0.16, 0.012))
          .normalize();
        sites.push({
          ...pos,
          nation: base.nation,
          metric: colorMetric(theme, base),
          h: world.points[base.tile][3],
          radius: Math.min(0.038, span * 0.46) * (0.85 + w.supply[side] * 0.18),
        });
      }
    }
  }
  const bins = new Map(),
    data =
      uniforms.territories.value?.image.data.fill(0) ??
      new Float32Array(1024 * 432 * 4);
  const rows = Math.max(1, Math.ceil(sites.length / 512));
  const info = new Float32Array(rows * 1024 * 4);
  sites.forEach(({ x, y, z, radius, h, nation, metric }, i) => {
    const color = new T.Color().setHSL((nation * 0.618034) % 1, 0.71, 0.62);
    if (["Religion", "Culture"].includes(theme))
      color.setHSL((metric * 0.618) % 1, 0.84, 0.6);
    else if (theme !== "Political")
      color.setHSL(0.61 - 0.6 * metric, 0.88, 0.5);
    info.set([x, y, z, radius, ...color.toArray(), h], i * 8);
    const low = (n) => Math.max(0, Math.floor((n + 1 - radius * 1.45) * 24));
    const high = (n) => Math.min(47, Math.floor((n + 1 + radius * 1.45) * 24));
    for (let a = low(x); a <= high(x); a++)
      for (let b = low(y); b <= high(y); b++)
        for (let c = low(z); c <= high(z); c++) {
          const key = a + 48 * b + 2304 * c;
          if (!bins.has(key)) bins.set(key, []);
          bins
            .get(key)
            .push([
              i + 1,
              Math.hypot(
                (a + 0.5) / 24 - 1 - x,
                (b + 0.5) / 24 - 1 - y,
                (c + 0.5) / 24 - 1 - z,
              ) - radius,
            ]);
        }
  });
  for (const [key, list] of bins) {
    list.sort((a, b) => a[1] - b[1]);
    for (let j = 0; j < Math.min(list.length, 16); j++)
      data[key * 16 + j] = list[j][0];
  }
  for (const [k, arr, rows] of [
    ["territories", data, 432],
    ["sites", info, info.length / 4096],
  ]) {
    if (uniforms[k].value?.image.data === arr) {
      uniforms[k].value.needsUpdate = true;
      continue;
    }
    const tex = new T.DataTexture(arr, 1024, rows, T.RGBAFormat, T.FloatType);
    tex.needsUpdate = true;
    uniforms[k].value?.dispose();
    uniforms[k].value = tex;
  }
}
export const controlShader = `
uniform highp sampler2D territories,sites,controlFaces;
uniform bool political,hasControl;uniform int layer;
varying vec3 weights;
flat varying int faceID;
vec4 lookup(highp sampler2D tex,int address){
 return texelFetch(tex,ivec2(address%1024,address/1024),0);
}
vec3 pigment(float code){
 int id=int(code);
 return vec3(id>>16,(id>>8)&255,id&255)/255.;
}
vec3 frontier(vec3 n,vec3 base){
 int address=faceID*4;
 vec4 head=lookup(controlFaces,address);
 if(head.w<.5)return base;
 vec3 center=head.xyz;
 vec3 w=weights;
 // An interior warp bows the contour a little toward the unclaimed side.
 // Its cubic envelope vanishes exactly on every edge of the original mesh.
 vec3 claimed=mod(floor(head.www/vec3(1.,2.,4.)),2.);
 vec3 bend=2.45*(claimed-dot(claimed,vec3(1./3.)));
 // Use the relief field at several scales to soften long straight sections.
 // At every mesh edge the correction is zero, preserving the cut position.
 float visible=1.-smoothstep(.0008,.0036,length(fwidth(n)));
 vec2 grain=vec2(fbm(n*174.),fbm(n*179.+18.))-.5;
 vec3 roughness=vec3(grain.x,grain.y,-grain.x-grain.y);
 w+=w.x*w.y*w.z*(bend+roughness*5.4*visible);
 w=max(w,vec3(0.));
 w/=dot(w,vec3(1.));
 vec3 dx=dFdx(w),dy=dFdy(w);
 vec3 ratio=w/center;
 int k=ratio.x<=ratio.y && ratio.x<=ratio.z ? 0 : (ratio.y<=ratio.z ? 1 : 2);
 vec4 edge=lookup(controlFaces,address+1+k);
 if(edge.z<0.)return edge.x==0. ? base : mix(base,pigment(edge.x),.21);
 // Project outward from the junction to this sector's edge. Keeping
 // distances unnormalized avoids division near the junction.
 int b=(k+2)%3;
 vec2 dir=(edge.zw-center[b])/center[k];
 vec2 d=vec2(w[b])-edge.zw+dir*w[k];
 float owner=d.x<=0. ? edge.x : (d.y>=0. ? edge.y : 0.);
 vec3 painted=owner==0. ? base : mix(base,pigment(owner),.21);
 vec2 du=vec2(dx[b])+dir*dx[k],dv=vec2(dy[b])+dir*dy[k];
 vec2 width=clamp(sqrt(du*du+dv*dv),vec2(.000003),vec2(.19));
 vec2 stroke=(1.-smoothstep(width*.25,width*1.35,abs(d)))*step(vec2(.5),edge.xy);
 // Never join the strokes across a neutral strip, even one narrower than a pixel.
 if(owner==0.&&min(edge.x,edge.y)>0.)stroke*=1.-smoothstep(.27,.48,min(d.x,-d.y)/max(.0000001,d.x-d.y));
 bool joined=edge.z==edge.w;
 float ink=max(stroke.x,stroke.y);
 float code=owner>0.?owner:max(edge.x,edge.y);
 return mix(painted,mix(pigment(code),vec3(1.),joined?.62:.39),ink*(joined?.98:.82));
}
vec3 control(vec3 n,vec3 base,float h,float river,float wet,float fine,float ridge){
 if(!political||h<=0.||zoom<.006)return base;
 if(layer==0&&hasControl)return mix(base,frontier(n,base),smoothstep(.006,.010,zoom));
 ivec3 cell=ivec3(clamp(floor((n+1.)*24.),vec3(0.),vec3(47.)));
 int key=(cell.x+48*cell.y+2304*cell.z)*4;
 if(lookup(territories,key).x<.5)return base;
 vec3 warp=(vec3(fbm(n*96.),fbm(n*93.+10.),fbm(n*119.+51.))-.5)*.011;
 warp+=vec3(fine-.5,ridge-.12,.5-fine)*.00034;
 vec3 bestColor=vec3(0.);
 float best=-100.,second=0.;
 for(int i=0;i<16;i++){
   int id=int(lookup(territories,key+i/4)[i%4])-1;
   if(id<0)break;
   vec4 site=lookup(sites,id*2);
   vec4 meta=lookup(sites,id*2+1);
   float dist=length(n-site.xyz);
   float d=length(n-site.xyz+warp*smoothstep(0.,.009,dist));
   float slopes=clamp(abs(meta.w-h)/3200.,0.,.74);
   float cost=(1.+slopes+.24*ridge-.16*wet-.12*river);
   float influence=1.-d*cost/max(.0001,site.w);
   bool same=distance(meta.rgb,bestColor)<.001;
   if(influence>best){
     if(!same)second=max(second,best);
     best=influence;bestColor=meta.rgb;
   }else if(!same){second=max(second,influence);}
 }
 float gap=best-second;
 float width=clamp(fwidth(gap)*.88,.001,.13);
 float border=1.-smoothstep(width*.22,width*1.4,abs(gap));
 vec3 painted=mix(base,bestColor,(layer==0?.135:.64)*smoothstep(-.015,.09,best));
 return mix(painted,mix(bestColor,vec3(1.),.44),border*.94);
}
`;
