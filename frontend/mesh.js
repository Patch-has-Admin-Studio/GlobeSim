import { unpack } from "./annals.js";

// Little-endian counts, unit vectors, six-byte atlas cells, triangle indices.
export function decodeMesh(bytes) {
  const data = new DataView(bytes);
  if (bytes.byteLength < 8) throw Error("Missing globe header");
  const n = data.getUint32(0, true),
    m = data.getUint32(4, true);
  if (!n || n > 65536 || bytes.byteLength !== 8 + n * 18 + m * 6)
    throw Error("Incomplete globe");
  const points = new Array(n),
    faces = new Array(m);
  for (let i = 0; i < n; i++) {
    const start = 8 + i * 12;
    const x = data.getFloat32(start, true),
      y = data.getFloat32(start + 4, true),
      z = data.getFloat32(start + 8, true);
    // Preserve street-scale precision after transmission as floats.
    const r = Math.hypot(x, y, z);
    points[i] = [
      x / r,
      y / r,
      z / r,
      ...unpack(new Uint8Array(bytes, 8 + n * 12 + i * 6, 6)),
    ];
  }
  for (let i = 0; i < m; i++) {
    const start = 8 + n * 18 + i * 6;
    faces[i] = [
      data.getUint16(start, true),
      data.getUint16(start + 2, true),
      data.getUint16(start + 4, true),
    ];
  }
  return { points, faces };
}

export async function loadMesh() {
  const reply = await fetch("/api/mesh");
  if (!reply.ok) throw Error("Unable to load the world map");
  return decodeMesh(await reply.arrayBuffer());
}

// A gesture can end with one remaining finger. Only a new contact can
// start a tap, so releasing a pinch cannot also select or edit a region.
export function touchZoom(zoom) {
  const fingers = new Map();
  const distance = () => {
    const [a, b] = fingers.values();
    return Math.max(
      8,
      Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    );
  };
  return {
    start(e) {
      if (e.pointerType !== "touch") return false;
      fingers.set(e.pointerId, e);
      return fingers.size > 1;
    },
    move(e) {
      if (!fingers.has(e.pointerId)) return false;
      const old = fingers.size === 2 ? distance() : 0;
      fingers.set(e.pointerId, e);
      if (old) zoom(old / distance());
      return fingers.size > 1;
    },
    end(e) {
      fingers.delete(e.pointerId);
    },
    reset() {
      fingers.clear();
    },
  };
}
