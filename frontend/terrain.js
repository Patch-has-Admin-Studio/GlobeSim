import * as T from "./vendor/three.module.js";
import { regionUniforms, regionShader } from "./region.js";
import { controlShader, controlUniforms, disposeControl } from "./territory.js";

// A repeated, hardware-filtered noise volume avoids eight procedural hashes per
// octave. Reuse it when switching between historical terrain frames.
let volume;
export function densityVolume() {
  if (!volume) {
    let seed = 631;
    const data = Uint8Array.from(
      { length: 64 ** 3 },
      () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24,
    );
    volume = new T.Data3DTexture(data, 64, 64, 64);
    volume.format = T.RedFormat;
    volume.wrapS = volume.wrapT = volume.wrapR = T.RepeatWrapping;
    volume.minFilter = volume.magFilter = T.LinearFilter;
    volume.needsUpdate = true;
  }
  return volume;
}
const noise = `
uniform highp sampler3D reliefNoise;
uniform bool mobile;
float noise(vec3 p){
 vec3 uv=floor(p),f=fract(p);
 return texture(reliefNoise,(uv+f*f*(3.-2.*f)+.5)/64.).r;
}
float fbm(vec3 p){
 float base=noise(p)*.50+noise(p*2.07)*.25+noise(p*4.18)*.13;
 return mobile?base+.06:base+noise(p*8.6)*.07+noise(p*17.5)*.05;
}
`;
export function radius(h) {
  return 1 + Math.max(0, h) * 0.0000016;
}

// Trace only downhill from river sources. A closed basin ends the trace.
// This is the visual watershed and does not rewrite the simulation's water flags.
export function drainage(data) {
  const { faces, points } = data;
  const next = new Int32Array(points.length).fill(-1);
  const flow = new Uint16Array(points.length);
  function offer(i, j) {
    if (
      points[i][3] > 0 &&
      points[j][3] < points[next[i] === -1 ? i : next[i]][3]
    )
      next[i] = j;
  }
  for (const [a, b, c] of faces) {
    offer(a, b);
    offer(b, c);
    offer(c, a);
    offer(b, a);
    offer(c, b);
    offer(a, c);
  }
  for (let i = 0; i < points.length; i++) {
    if (points[i][6])
      for (let k = i; k >= 0 && next[k] >= 0; k = next[k]) flow[k]++;
  }
  return { next, flow };
}

function waterways(data, view) {
  const { next, flow } = drainage(data);
  const steps = view.mobile?.value ? 4 : 9;
  const count = flow.reduce((n, f) => (f ? n + 1 : n), 0);
  const vertices = count * (steps + 1) * 2;
  const pos = new Float32Array(vertices * 3),
    uv = new Float32Array(vertices * 2);
  const idx =
    vertices >= 65535
      ? new Uint32Array(count * steps * 6)
      : new Uint16Array(count * steps * 6);
  const v = new T.Vector3();
  let k = 0,
    f = 0;
  for (let i = 0; i < flow.length; i++) {
    if (!flow[i]) continue;
    const a = data.points[i],
      b = data.points[next[i]];
    const start = new T.Vector3(...a.slice(0, 3)).multiplyScalar(radius(a[3]));
    const end = new T.Vector3(...b.slice(0, 3)).multiplyScalar(radius(b[3]));
    const bank = new T.Vector3().crossVectors(start, end).normalize();
    const width = 0.000082 + 0.000054 * Math.log2(1 + flow[i]);
    const length = b[3] <= 0 ? a[3] / (a[3] - b[3]) : 1;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        u = t * length;
      const wiggle =
        0.00059 * Math.sin(t * Math.PI) * Math.sin(i + t * 11) * length;
      v.copy(start)
        .lerp(end, u)
        .multiplyScalar(1.000024)
        .addScaledVector(bank, wiggle - width);
      v.toArray(pos, k * 3);
      v.addScaledVector(bank, 2 * width).toArray(pos, k * 3 + 3);
      uv[k * 2] = -1;
      uv[k * 2 + 1] = t;
      uv[k * 2 + 2] = 1;
      uv[k * 2 + 3] = t;
      if (j) {
        idx[f++] = k - 2;
        idx[f++] = k - 1;
        idx[f++] = k;
        idx[f++] = k;
        idx[f++] = k - 1;
        idx[f++] = k + 1;
      }
      k += 2;
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.BufferAttribute(uv, 2));
  g.setIndex(new T.BufferAttribute(idx, 1));
  const m = new T.ShaderMaterial({
    uniforms: view,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `varying vec2 bank;void main(){bank=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float clock,day,zoom; varying vec2 bank;void main(){
 float edge=smoothstep(.37,.75,abs(bank.x));
 float current=.5+.5*sin(bank.y*26.-clock*2.+bank.x*1.7);
 vec3 river=mix(vec3(.045,.33,.45),vec3(.24,.64,.64),edge+.14*current);
 river=mix(river,vec3(.27,.43,.219),smoothstep(.59,.91,abs(bank.x)));
 float opacity=.87*(1.-smoothstep(.83,1.,abs(bank.x)));
 gl_FragColor=vec4(river*(.24+.76*day),opacity*smoothstep(.009,.026,zoom)*(1.-smoothstep(.34,.95,zoom)));}`,
  });
  m.forceSinglePass = true;
  const mesh = new T.Mesh(g, m);
  mesh.raycast = () => {};
  return mesh;
}

export function terrain(data, view) {
  controlUniforms(view);
  // A unique vertex per corner lets gl_VertexID identify both the face and
  // the barycentric basis. Positions stay identical on opposite sides of an edge.
  const geometry = new T.BufferGeometry(),
    pos = new Float32Array(data.faces.length * 9),
    attrs = new Float32Array(data.faces.length * 12);
  let i = 0,
    j = 0;
  for (const face of data.faces) {
    for (let corner = 0; corner < 3; corner++) {
      const q = data.points[face[corner]],
        a = radius(q[3]);
      pos[i++] = q[0] * a;
      pos[i++] = q[1] * a;
      pos[i++] = q[2] * a;
      attrs[j++] = q[3];
      attrs[j++] = q[4] / 100;
      attrs[j++] = q[5] / 100;
      attrs[j++] = q[6];
    }
  }
  geometry.setAttribute("position", new T.BufferAttribute(pos, 3));
  geometry.setAttribute("biome", new T.BufferAttribute(attrs, 4));
  const material = new T.ShaderMaterial({
    transparent: true,
    uniforms: {
      ...regionUniforms(),
      mobile: { value: false },
      ...view,
      reliefNoise: { value: densityVolume() },
    },
    vertexShader: `attribute vec4 biome; varying vec4 b; varying vec3 p;
varying vec3 viewRay,weights;
flat varying int faceID;
void main(){
 faceID=gl_VertexID/3;
 weights=vec3(0.);
 weights[gl_VertexID%3]=1.;
 b=biome;p=position;viewRay=(modelViewMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*vec4(viewRay,1.);}`,
    fragmentShader: `varying vec4 b; varying vec3 p;uniform float clock,zoom,year,day;uniform bool weather;
${noise}
${controlShader}
${regionShader}
void main(){
vec3 n=normalize(p),v=normalize(cameraPosition-p);
vec3 sun=normalize(normalize(cameraPosition)+vec3(-.94,.72,.15));
float edge=1.-clamp(dot(v,n),0.,1.);
// Fade relief below pixel resolution. Unfiltered slopes sparkle when
// several ridges project into a single pixel on a phone.
float footprint=length(fwidth(n));
float localDetail=1.-smoothstep(.00032,.0034,footprint);
float broad=fbm(n*48.);
float rough=mix(.5,fbm(n*460.),.16+.84*localDetail);
float detail=zoom<.7?mix(fbm(n*4600.),.5,smoothstep(.08,.7,zoom)):.5;
float coast=(broad-.5)*680.+(rough-.5)*250.+(detail-.5)*120.;
float h=b.x+coast;
// At regional scale, blend the parcel footprint into a continuous coast.
// Beyond the settlement, return gradually to the elevation field.
float opacity=1.;
float shoreMix=0.;
float shoreDist=0.;
float habitat=0.,channel=1e5;
if(districtMask.x>0.){
 vec2 q=groundPoint();
 opacity=mapOpacity(q,zoom);
 if(opacity<.001)discard;
 float span=length(q);
 float fade=(1.-smoothstep(.010,.025,zoom))*(1.-smoothstep(350.,1450.,span));
 habitat=fade;
 channel=streamDistance(q);
 if(districtMask.y>0.){
   float stretch=smoothstep(200.,800.,abs(q.x));
   float inlet=(sin(q.x*.015)+.48*sin(q.x*.038))*stretch*82.;
   shoreDist=districtMask.y+beachOffset(q.x)+inlet-q.y;
   shoreMix=fade;
   h=mix(h,clamp(shoreDist*4.,-1900.,290.),fade);
 }else if(districtMask.y<0.)h=mix(h,min(-500.,h),fade);
 else h=mix(h,max(h,155.),fade);
}
float latitude=abs(n.y);
float season=clock*.047;
float summer=sin(season)*n.y;
float fall=max(0.,-cos(season)*n.y);
float temp=31.+summer*10.-53.*pow(latitude,1.65)-max(0.,h)*.006+sin(year/430.)*3.;
float wet=clamp(b.y+(broad-.5)*.56+(rough-.5)*.23+summer*.07,0.,1.);
temp=mix(temp,districtBiome.z+summer*10.,habitat);
wet=mix(wet,clamp(districtBiome.x+(detail-.5)*.31,0.,1.),habitat);
float river=smoothstep(.11,.92,b.w);
wet=clamp(wet+.23*river,0.,1.);
vec3 land=mix(vec3(.80,.61,.38),vec3(.42,.49,.23),smoothstep(.08,.52,wet));
float canopy=clamp(b.z*.72+wet*.37+rough-.46,0.,1.);
canopy=mix(canopy,clamp(districtBiome.y+(detail-.5)*1.55,0.,1.),habitat);
vec3 forest=mix(vec3(.043,.229,.151),vec3(.57,.27,.08),fall*smoothstep(.14,.68,b.z));
land=mix(land,forest,canopy);
float ridge=abs(rough-.5);
land*=.68+detail*.54+ridge*.32;
float local=1.-smoothstep(.12,.7,zoom);
float crags=abs(fbm(n*126.+rough*.38)-.5);
float ranges=smoothstep(650.,3100.,h);
float spine=abs(detail-.48);
float tributary=(1.-smoothstep(.0,.12,spine))*river*local;
float relief=(.34-crags)*ranges*1.9+rough*.12+b.x*.00016+
  local*(.049*detail-.082*tributary-.21*spine*ranges);
float shade=clamp((dFdx(relief)+dFdy(relief))*mix(.68,13.,localDetail*localDetail),-.48,.41);
land=mix(land,vec3(.396,.37,.343)+detail*.061,ranges*(.73+spine*.39));
land=mix(land,vec3(.135,.33,.215),.26*tributary);
land*=1.+shade*mix(.44,1.,local);
float ice=smoothstep(3250.,4150.,h-crags*1900.+broad*1200.-summer*620.-spine*960.);
land=mix(land,vec3(.865,.905,.96)*(.9+.30*shade),ice);
float fringe=smoothstep(0.,104.,h);
land=mix(vec3(.84,.726,.50),land,fringe);
float slope=dFdx(b.x)+dFdy(b.x);
land*=1.+clamp(slope*mix(.00033,.00078,localDetail),-.16,.13);
vec3 sea=mix(vec3(.013,.062,.136),vec3(.021,.204,.319),smoothstep(-4900.,-310.,h));
float shelf=smoothstep(-590.,-6.,h);
sea=mix(sea,vec3(.045,.514,.527),shelf);
sea=mix(sea,vec3(.17,.626,.607),shelf*smoothstep(.44,.73,rough)*local);
float breaker=.5+.5*cos(h*.115-clock*1.5+rough*11.);
float foam=smoothstep(-90.,-7.,h+breaker*18.)*smoothstep(.38,.82,breaker+detail*.21);
sea+=vec3(.28,.32,.27)*foam*local;
sea+=vec3(.22,.29,.30)*pow(max(0.,dot(reflect(-sun,n),v)),48.)*(.45+rough);
// Depth grows from pale surf through a turquoise shelf to open water.
if(shoreMix>0.){
 float depth=max(0.,-shoreDist);
 vec3 bay=mix(vec3(.16,.54,.56),vec3(.045,.29,.38),smoothstep(0.,65.,depth));
 bay=mix(bay,vec3(.021,.14,.245),smoothstep(50.,430.,depth));
 bay*=.82+.35*detail;
 bay+=vec3(.33,.38,.32)*foam*(1.-smoothstep(0.,12.,depth));
 sea=mix(sea,bay,shoreMix);
 land=mix(land,mix(vec3(.79,.68,.48),land,smoothstep(1.,19.,shoreDist)),shoreMix);
}
vec3 c=mix(sea,land,smoothstep(-11.,10.,h));
if(habitat>0.&&districtBiome.w!=0.){
 float pixel=max(.46,fwidth(channel));
 float bank=1.-smoothstep(2.,8.+pixel,channel);
 float bed=1.-smoothstep(.9,2.62+pixel*.36,channel);
 vec3 water=mix(vec3(.08,.36,.43),vec3(.28,.61,.57),smoothstep(.7,2.21,channel));
 vec3 ribbon=mix(mix(c,vec3(.45,.53,.26),bank*.6),water,bed);
 c=mix(c,ribbon,habitat*smoothstep(-5.,.4,h)*(1.-smoothstep(4.,23.,pixel)));
}
float frost=1.-smoothstep(-10.,1.,temp+(rough-.5)*16.+(h<0.?-min(h,1500.)*.002:0.));
c=mix(c,vec3(.87,.92,.97)*(.93+.27*shade),frost*.93);
float daylight=dot(sun,n);
c*=mix(.96,.31+.86*smoothstep(-.32,.86,daylight),smoothstep(.18,.91,zoom));
if(layer==2&&h>0.)c=mix(c,mix(vec3(.08,.38,.84),vec3(.98,.26,.085),clamp((temp+30.)/65.,0.,1.)),.7);
else c=control(n,c,h,river,wet,detail,ridge);
float dusk=1.-smoothstep(.0,.43,abs(day-.57));
c*=mix(vec3(.15,.24,.46),vec3(1.),day)*mix(vec3(1.),vec3(1.34,.91,.74),dusk);
if(weather&&zoom>.16){
 vec3 drift=n+sun*.019+vec3(clock*.00085,n.y*n.y*.028,0.);
 float shadow=texture(reliefNoise,drift*.175).r*.63+texture(reliefNoise,drift*.34).r*.37;
 c*=1.-.28*smoothstep(.54,.76,shadow)*smoothstep(.16,.56,zoom);
}
vec3 haze=mix(vec3(.19,.49,.89),vec3(.95,.44,.24),dusk);
c=mix(c,haze*(.26+.74*day),pow(edge,2.5)*.83*smoothstep(.02,.38,zoom));
gl_FragColor=vec4(c,opacity);
}`,
  });
  material.addEventListener("dispose", () => disposeControl(view));
  const mesh = new T.Mesh(geometry, material);
  const rivers = waterways(data, view);
  mesh.add(rivers);
  mesh.onBeforeRender = () => {
    rivers.material.visible = view.zoom.value > 0.009 && view.zoom.value < 0.95;
  };
  return mesh;
}
export function atmosphere(view = {}) {
  return new T.Mesh(
    new T.SphereGeometry(1.064, 96, 64),
    new T.ShaderMaterial({
      uniforms: { day: { value: 1 }, ...view },
      transparent: true,
      depthWrite: false,
      side: T.BackSide,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 p;uniform float day;void main(){
 vec3 v=normalize(cameraPosition-p);
 float d=length(cross(p,v));
 float band=exp(-max(0.,d-1.)*51.)*(1.-smoothstep(1.042,1.064,d));
 float dusk=1.-smoothstep(0.,.43,abs(day-.57));
 vec3 glow=mix(vec3(.2,.54,.99),vec3(1.,.41,.18),dusk);
 gl_FragColor=vec4(glow,band*(.16+.68*day));}`,
    }),
  );
}
