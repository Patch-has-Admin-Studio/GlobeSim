import { colorMetric } from "./explorer.js";
import * as T from "./vendor/three.module.js";

// Spatial bins contain only candidate settlements. The terrain shader evaluates
// the control field at each fragment, including across grid and ocean seams.
export function territory(state, world, uniforms, theme) {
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
uniform sampler2D territories,sites;
uniform bool political;uniform int layer;
vec4 lookup(sampler2D tex,int address){
 return texelFetch(tex,ivec2(address%1024,address/1024),0);
}
vec3 control(vec3 n,vec3 base,float h,float river,float wet,float fine,float ridge){
 if(!political||h<=0.||zoom<.006)return base;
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
