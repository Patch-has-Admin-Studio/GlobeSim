import test from "node:test";
import assert from "node:assert/strict";
import * as T from "../frontend/vendor/three.module.js";
import {
  clampPan,
  clearTerrain,
  localProfile,
  regionUniforms,
  fitRegion,
  UNIT,
  DETAIL_LIMIT,
} from "../frontend/region.js";
import { parcels } from "../frontend/industry.js";

test("the detailed beach passes through the fishing dock, from camp to metropolis", () => {
  for (const [level, extent] of [
    [0, 18],
    [1, 30],
    [3, 90],
    [5, 162],
  ]) {
    const d = {
      zone: "Coast",
      tile: {},
      life: { town: {} },
      ecosystem: { populations: [{ biomass: 0 }] },
      city: { district: { level, counts: [] } },
    };
    const profile = localProfile(d, true, extent);
    const { fish } = parcels({ n: 500, work: [], tile: 4 }, d, extent);
    assert.equal(profile.shore(fish.x), fish.z);
    const coast = Array.from({ length: 401 }, (_, i) => profile.shore(i - 200));
    assert.ok(Math.max(...coast) < profile.edge);
    assert.ok(Math.max(...coast) - Math.min(...coast) > 2);
    if (level) assert.ok(Math.min(...coast) > extent);
  }
});

test("wilderness, open sea and inland settlements have distinct terrain masks", () => {
  const wild = localProfile({ zone: "Coast" }, false, 6);
  assert.equal(wild.shore(0), 6);
  assert.ok(wild.edge < 150);
  const sea = localProfile({ zone: "Ocean" }, false, 6);
  assert.ok(sea.waterline < 0 && sea.edge < 210);
  const inland = localProfile(
    { zone: "Highlands", city: { district: { level: 2 } } },
    true,
    54,
  );
  assert.equal(inland.waterline, 0);
  assert.equal(inland.shore(100), Infinity);
});

test("dragging a port keeps the dock in view and wilderness panning stays above ground", () => {
  const pan = new T.Vector3(0, 0.62, 190).multiplyScalar(UNIT);
  const dock = pan.clone();
  clampPan(pan, { edge: 230 });
  assert.deepEqual(pan, dock);
  pan.x = 220 * UNIT;
  clampPan(pan, { edge: 148 });
  assert.ok(Math.max(pan.x, pan.z) < 148 * UNIT);
  assert.equal(pan.y, dock.y);
  const town = new T.Group();
  town.userData.floor = (x, z) => (z > 15 ? 24 : 2);
  const center = new T.Vector3(),
    up = new T.Vector3(0, 1, 0);
  const eye = new T.Vector3(0, 0.6, 0.8);
  clearTerrain(
    town,
    center,
    up,
    new T.Vector3(0, 0, 10 * UNIT),
    1,
    eye,
    10 * UNIT,
  );
  assert.ok(center.y / UNIT + 6 >= 26 - 1e-9);
});

test("the projected shoreline stays anchored through drawer offsets, pan and tilt", () => {
  const uniforms = regionUniforms();
  const planet = { material: { uniforms } };
  const town = new T.Group();
  town.position.set(0.56, 0.28, -0.79).normalize();
  town.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), town.position);
  town.rotateY(0.89);
  town.scale.setScalar(UNIT);
  town.userData.region = localProfile(
    { zone: "Coast", city: { district: { level: 3 } } },
    true,
    90,
  );
  town.updateMatrixWorld();
  const camera = new T.PerspectiveCamera(50, 922 / 901, 0.0000001, 4);
  for (const [x, y, z, drawer] of [
    [0, 1280, 0, 144],
    [56, 160, 210, 0],
    [-95, 15, 122, 92],
  ]) {
    const dock = new T.Vector3(0, 0, 118).applyMatrix4(town.matrixWorld);
    camera.position.set(x, y, z).applyMatrix4(town.matrixWorld);
    camera.up.set(0, 0, -1).applyQuaternion(town.quaternion);
    camera.setViewOffset(922, 901, drawer, 0, 922, 901);
    camera.lookAt(dock);
    camera.updateMatrixWorld();
    fitRegion(planet, camera, town, camera.position.distanceTo(dock));
    const ray = dock.clone().project(camera);
    ray.z = 0;
    ray
      .applyMatrix4(camera.projectionMatrixInverse)
      .applyMatrix3(uniforms.eyeToGround.value);
    const eye = uniforms.localEye.value;
    const ground = eye.clone().addScaledVector(ray, -eye.y / ray.y);
    assert.ok(ground.distanceTo(new T.Vector3(0, 0, 118)) < 1e-6);
  }
  assert.equal(uniforms.districtMask.value.w, 1);
  assert.equal(planet.material.depthTest, false);
  fitRegion(planet, camera, town, 0.007);
  assert.ok(
    uniforms.districtMask.value.w > 0 && uniforms.districtMask.value.w < 1,
  );
  town.visible = false;
  fitRegion(planet, camera, town, DETAIL_LIMIT);
  assert.equal(uniforms.districtMask.value.w, 0);
  assert.equal(planet.material.depthWrite, true);
  fitRegion(planet, camera, null, 1);
  assert.equal(uniforms.districtMask.value.length(), 0);
  assert.equal(planet.material.depthTest, true);
});
