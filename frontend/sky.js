import { densityVolume } from "./terrain.js";
import * as T from "./vendor/three.module.js";
// Ray march a spherical cloud layer with two octaves of repeating density.
// Sample in world coordinates so clouds stay anchored during an orbit.
export function cloudDeck(view) {
  const density = densityVolume();
  const m = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { mobile: { value: false }, ...view, volume: { value: density } },
    vertexShader: `varying vec3 positionWS;void main(){positionWS=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `varying vec3 positionWS;
uniform highp sampler3D volume;
uniform float clock,zoom,day;uniform bool mobile;
float field(vec3 p){
vec3 q=p+vec3(clock*.00085,p.y*p.y*.028,0.);
if(mobile)return smoothstep(.51,.8,texture(volume,q*.175).r*.63+texture(volume,q*.34).r*.37);
float weather=texture(volume,q*.175).r*.49+texture(volume,q*.34).r*.28+texture(volume,q*.8).r*.13+texture(volume,q*2.42).r*.10;
return smoothstep(.51,.78,weather);
}
void main(){
vec3 dir=normalize(positionWS-cameraPosition);
float depth=-dot(positionWS,dir);
float delta=depth*depth-1.044*1.044+1.014*1.014;
float seg=min(.14,delta<=0.?depth*2.:depth-sqrt(max(0.,delta)));
if(seg<=.000001)discard;
int taps=mobile?4:9;float stride=seg/float(taps);
vec3 sun=normalize(vec3(-.7,.88,.45)+normalize(cameraPosition)*.42);
float through=1.;vec3 rgb=vec3(0.);
for(int j=0;j<9;j++){if(j>=taps)break;
vec3 p=positionWS+dir*stride*(.5+float(j));
float h=(length(p)-1.014)/.030;
float den=field(p)*smoothstep(0.,.25,h)*(1.-smoothstep(.4,1.,h));
if(den>.02){
float light=mobile?.61+.26*h:exp(-field(p+sun*.015)*.93)*.62+h*.38;
float alpha=1.-exp(-den*stride*116.);
rgb+=through*alpha*mix(vec3(.46,.55,.67),vec3(1.,.995,.98),light);
through*=1.-alpha;
}
if(through<.03)break;
}
float dusk=1.-smoothstep(.0,.43,abs(day-.57));
float lit=smoothstep(-.3,.75,dot(normalize(positionWS),sun));
rgb*=mix(vec3(.5,.58,.76),mix(vec3(1.),vec3(1.28,.8,.57),dusk),lit);
gl_FragColor=vec4(rgb/max(.001,1.-through)*(.26+.74*day),(1.-through)*smoothstep(.115,.45,zoom)*.92);
}`,
  });
  const deck = new T.Mesh(new T.SphereGeometry(1.044, 144, 104), m);
  deck.renderOrder = 2;
  return deck;
}

// Reflect the eye, look vector and up vector across the local sea plane.
export function reflections() {
  const target = new T.WebGLRenderTarget(640, 384, { depthBuffer: true });
  const mirror = new T.PerspectiveCamera(),
    n = new T.Vector3(),
    v = new T.Vector3(),
    origin = new T.Vector3();
  let last = -1;
  return (scene, renderer, camera, town, clock, planet) => {
    const water = town?.userData.water;
    if (
      !water ||
      !town.visible ||
      clock - last < (planet.material.uniforms.mobile?.value ? 0.15 : 0.065)
    )
      return;
    town.updateMatrixWorld(true);
    water.getWorldPosition(origin);
    n.set(0, 1, 0).applyQuaternion(town.quaternion);
    const d = v.subVectors(camera.position, origin).dot(n);
    if (d <= 0) return;
    mirror.copy(camera);
    mirror.position.addScaledVector(n, -2 * d);
    camera.getWorldDirection(v).reflect(n);
    mirror.up.copy(camera.up).reflect(n);
    mirror.lookAt(v.add(mirror.position));
    mirror.updateMatrixWorld(true);
    const u = water.material.uniforms;
    u.reflector.value = target.texture;
    u.mirrorVP.value.multiplyMatrices(
      mirror.projectionMatrix,
      mirror.matrixWorldInverse,
    );
    water.visible = false;
    planet.visible = false;
    const previous = renderer.getRenderTarget();
    const clip = renderer.clippingPlanes;
    renderer.clippingPlanes = [
      new T.Plane().setFromNormalAndCoplanarPoint(n, origin),
    ];
    renderer.setRenderTarget(target);
    renderer.render(scene, mirror);
    renderer.setRenderTarget(previous);
    renderer.clippingPlanes = clip;
    water.visible = true;
    planet.visible = true;
    last = clock;
  };
}
export function oceanMaterial() {
  return new T.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      sun: { value: 1 },
      reflector: { value: null },
      mirrorVP: { value: new T.Matrix4() },
    },
    transparent: true,
    vertexShader: `uniform float time;
uniform mat4 mirrorVP;
varying vec4 projected;
varying vec3 surface;varying float coast;
void main(){
vec3 p=position;
p.y+=.05*sin(p.x*.85+time*1.85)*cos(p.z*1.3+time)+.034*sin(p.x*2.31+p.z*.7-time*2.);
surface=p;coast=uv.y>.9?(1.-uv.y)*420.:42.;
projected=mirrorVP*modelMatrix*vec4(p,1.);
gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`,
    fragmentShader: `uniform float time,sun;uniform sampler2D reflector;varying vec4 projected;varying vec3 surface;varying float coast;
void main(){
vec2 q=surface.xz;
float ripple=sin(q.x*4.17+sin(q.y*2.+time)*2.+time)*cos(q.y*5.1+time);
vec2 uv=projected.xy/max(.00000001,projected.w)*.5+.5+vec2(ripple*.009,surface.y*.12);
float inside=step(.01,min(uv.x,uv.y))*step(max(uv.x,uv.y),.99);
vec3 reflected=texture2D(reflector,clamp(uv,.01,.99)).rgb;
vec3 water=mix(vec3(.026,.197,.288),vec3(.11,.48,.51),.56+surface.y*3.);
water=mix(water,sqrt(max(reflected,vec3(0.))),.39*inside);
float wave=sin(q.x*.91+time*.7)*.46+sin(q.y*.41-time*.77)*.55;
float spec=pow(max(0.,ripple*.8+wave*.24),6.);
water=mix(water,vec3(.08,.51,.49),.44*(1.-smoothstep(0.,15.,coast)));
float breakers=cos(coast*2.4+time*1.65+wave*2.1+ripple*.4);
float foam=(1.-smoothstep(.0,5.,coast))*smoothstep(.3,.98,breakers);
water=mix(water,vec3(.84,.96,.96),.72*foam);
gl_FragColor=vec4((water+.47*spec)*(.31+.69*sun),.89);}`,
  });
}

export function surfaceTexture(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 localCoord;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
#ifdef USE_INSTANCING
localCoord=(instanceMatrix*vec4(position,1.)).xyz;
#else
localCoord=position;
#endif`,
      );
    shader.fragmentShader =
      "varying vec3 localCoord;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
vec3 cell=floor(localCoord*38.);
float grain=fract(sin(dot(cell,vec3(137.,21.,331.)))*131.2);
float strata=.5+.5*sin(localCoord.y*55.+.7*sin(localCoord.z*32.));
float fade=1.-smoothstep(.015,.18,length(fwidth(localCoord)));
diffuseColor.rgb*=1.+fade*(.19*(grain-.5)+.08*(strata-.5));
`,
      );
  };
}
