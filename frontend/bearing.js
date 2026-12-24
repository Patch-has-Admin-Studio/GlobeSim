import { Matrix4, Quaternion, Vector3 } from "./vendor/three.module.js";

const axis = new Vector3(0, 1, 0);
const neighborhoods = new WeakMap();

// Historical frames share the mesh, but the heights can change. Cache only
// the neighbors of coastal tiles the player actually visits.
function neighbors(faces, id) {
  let cache = neighborhoods.get(faces);
  if (!cache) neighborhoods.set(faces, (cache = new Map()));
  if (!cache.has(id)) {
    const near = new Set();
    for (const face of faces) {
      if (face.includes(id)) for (const i of face) near.add(i);
    }
    near.delete(id);
    cache.set(id, near);
  }
  return cache.get(id);
}

export function shoreRotation({ points, faces }, id, coastal) {
  const up = new Vector3().fromArray(points[id]);
  const rotation = new Quaternion().setFromUnitVectors(axis, up);
  if (!coastal) return rotation;

  const sea = new Vector3();
  const lowest = new Vector3();
  const direction = new Vector3();
  let low = Infinity;
  for (const i of neighbors(faces, id)) {
    const h = points[i][3];
    direction.fromArray(points[i]).projectOnPlane(up);
    const distance = direction.length();
    if (distance < 1e-10) continue;
    direction.normalize();
    if (h < low) {
      low = h;
      lowest.copy(direction);
    }
    // Steeper drops reach the shoreline sooner along the same mesh edge.
    if (h <= 0) sea.addScaledVector(direction, (points[id][3] - h) / distance);
  }
  if (low === Infinity) return rotation;
  const forward = sea.lengthSq() < 1e-12 ? lowest : sea;
  const right = new Vector3().crossVectors(up, forward).normalize();
  forward.crossVectors(right, up);
  return rotation.setFromRotationMatrix(
    new Matrix4().makeBasis(right, up, forward),
  );
}
