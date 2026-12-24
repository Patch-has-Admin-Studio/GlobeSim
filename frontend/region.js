import * as T from "./vendor/three.module.js";

// Distances in the camera are planet radii. All local meshes, including ports,
// use the same fixed scale as the street camera and its picking rays.
export const UNIT = 0.000004;
export const DETAIL_LIMIT = 0.009;
const smooth = T.MathUtils.smoothstep;

export function localProfile(detail, inhabited, extent) {
  const ocean = detail.zone === "Ocean";
  const camp = inhabited && detail.city.district.level === 0;
  const coast = detail.zone === "Coast";
  const port = camp ? 10.35 : extent + 28;
  const shore = (x) => {
    if (!coast) return ocean ? -Infinity : Infinity;
    if (!inhabited) return 6 + Math.sin(x * 0.1) * 6 + Math.sin(x * 0.24) * 2;
    if (camp) return port + Math.sin(x * 0.33) * 1.6 + Math.cos(x * 0.63) * 0.5;
    // Leave a sheltered quay, then let the beach meander past the breakwater.
    return (
      port +
      smooth(Math.abs(x), 13, 52) *
        (9 * Math.sin(x * 0.054) +
          3 * Math.sin(x * 0.129) +
          1.25 * Math.cos(x * 0.35))
    );
  };
  return {
    shore,
    // Use the *smaller* of the water and land footprints. Wild regions have
    // a 300-wide height field. Settlements have a 464-wide terrain mesh.
    edge: ocean ? 208 : inhabited ? 230 : 148,
    waterline: ocean ? -1 : coast ? (inhabited ? port : 6) : 0,
    extent: inhabited && !camp ? extent : 0,
    stream: detail.tile?.river
      ? inhabited
        ? camp
          ? -11
          : -extent - 7
        : detail.ruin
          ? 2
          : 1
      : 0,
    climate: [
      detail.tile?.rain ?? 0.5,
      detail.tile?.forest ?? 0.4,
      detail.temp ?? 12,
    ],
    camp,
  };
}

// Allow the quay and corner neighborhoods to be visited without leaving the
// rounded edges of the local mesh. Keep the height of the selected subject.
export function clampPan(pan, region) {
  const limit = region.edge * UNIT * 0.85;
  const norm =
    Math.max(Math.abs(pan.x), Math.abs(pan.z)) * 0.77 +
    Math.hypot(pan.x, pan.z) * 0.23;
  if (norm > limit) {
    pan.x *= limit / norm;
    pan.z *= limit / norm;
  }
}

// Lift both the target and the eye when panning over steep wilderness.
const localOffset = new T.Vector3();
export function clearTerrain(
  town,
  center,
  normal,
  pan,
  weight,
  offset,
  distance,
) {
  const { floor } = town.userData;
  const x = (pan.x * weight) / UNIT,
    z = (pan.z * weight) / UNIT;
  let lift = Math.max(0.3, floor(x, z));
  if (distance < 80 * UNIT) {
    localOffset
      .copy(offset)
      .applyQuaternion(basis.copy(town.quaternion).invert())
      .multiplyScalar(distance / UNIT);
    lift = Math.max(
      lift,
      floor(x + localOffset.x, z + localOffset.z) + 2 - localOffset.y,
    );
  }
  center.addScaledVector(normal, lift * UNIT);
}

export function regionUniforms() {
  return {
    localEye: { value: new T.Vector3() },
    eyeToGround: { value: new T.Matrix3() },
    districtMask: { value: new T.Vector4() },
    districtBiome: { value: new T.Vector4() },
  };
}
const basis = new T.Quaternion(),
  rotation = new T.Matrix4();

export function fitRegion(planet, camera, town, distance) {
  const { districtMask, districtBiome, eyeToGround, localEye } =
    planet.material.uniforms;
  const active = !!town && distance < 0.025;
  // While zooming in, composite the globe over the district. One mask covers
  // roofs, trees, water, terrain and particles without a second render target.
  const overlay = active && town.visible;
  planet.renderOrder = overlay ? 100 : -1;
  planet.material.depthTest = planet.material.depthWrite = !overlay;
  if (!active) {
    districtMask.value.set(0, 0, 0, 0);
    return;
  }
  const { edge, waterline, extent, stream, climate } = town.userData.region;
  districtBiome.value.set(...climate, stream);
  basis.copy(town.quaternion).invert();
  localEye.value
    .copy(camera.position)
    .sub(town.position)
    .applyQuaternion(basis)
    .divideScalar(UNIT);
  rotation.makeRotationFromQuaternion(basis.multiply(camera.quaternion));
  eyeToGround.value.setFromMatrix4(rotation);
  districtMask.value.set(
    edge,
    waterline,
    extent,
    overlay ? 1 - smooth(distance, 0.0048, DETAIL_LIMIT) : 0,
  );
}

// Project each view ray onto the local ground. An orthographic distance
// measured from screen center would drift when panning, tilting or inspecting.
export const regionShader = `
uniform vec4 districtMask;
uniform vec4 districtBiome;
uniform vec3 localEye;
uniform mat3 eyeToGround;
varying vec3 viewRay;
vec2 groundPoint(){
  vec3 ray=eyeToGround*viewRay;
  return localEye.xz-ray.xz*(localEye.y/min(-1e-9,ray.y));
}
float mapOpacity(vec2 q,float zoom){
  vec2 v=abs(q)/districtMask.x;
  float closeUp=1.-smoothstep(.00038,.0019,zoom);
  // A rounded outline follows the outskirts. At street level the full
  // footprint remains available, including the outermost docks.
  float radial=mix(length(v), max(v.x,v.y), .77*closeUp);
  float irregular=.048*sin(q.x*.057+q.y*.012)+.036*sin(q.y*.089-q.x*.035);
  radial+=irregular*(1.-closeUp);
  float core=mix(.26+districtMask.z*.00165,.88,closeUp);
  float visible=1.-smoothstep(core,1.,radial);
  // A big port sits at the edge of the grid. Keep its piers and vessels
  // legible as the outer streets fade, without exposing the water mesh edge.
  if(districtMask.y>12.){
    float harbor=length((q-vec2(0.,districtMask.y))/vec2(33.,37.));
    visible=max(visible,1.-smoothstep(.46,1.,harbor));
  }
  return 1.-districtMask.w*visible;
}
float beachOffset(float x){
  if(districtMask.y<8.)return sin(x*.1)*6.+sin(x*.24)*2.;
  if(districtMask.y<12.)return sin(x*.33)*1.6+cos(x*.63)*.5;
  return smoothstep(13.,52.,abs(x))*(9.*sin(x*.054)+3.*sin(x*.129)+1.25*cos(x*.35));
}
// Continue the local bed into the countryside while the detailed mesh fades.
float streamDistance(vec2 q){
 if(districtBiome.w==0.)return 1e5;
 float x=districtBiome.w>0.?sin(q.y*.079)*7.+cos(q.y*.21)*2.1:
   districtBiome.w+sin(q.y*.061)*2.6+sin(q.y*.22)*.63;
 if(districtBiome.w>1.)x-=13.*exp(-q.y*q.y*.002);
 float farBank=smoothstep(220.,620.,abs(q.y));
 x+=farBank*(29.*sin(q.y*.017)+16.*sin(q.y*.027));
 return abs(q.x-x)/(1.+1.2*farBank);
}
`;
