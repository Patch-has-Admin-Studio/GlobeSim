import * as T from "./vendor/three.module.js";
export function campaignMap(
  canvas,
  state,
  point,
  camera,
  normal,
  focus,
  frame,
  zoom,
  selected,
  time,
  theme,
  night,
  recorded,
) {
  const ctx = canvas.getContext("2d"),
    W = innerWidth,
    H = innerHeight;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  ctx.clearRect(0, 0, W, H);
  if (zoom < 0.006) return;
  const proj = (i) => {
    const v = point(state.cities[i].tile);
    if (v.dot(normal) < 1 / (1 + zoom)) return null;
    const p = v.multiplyScalar(1.003).project(camera);
    return [((1 + p.x) * W) / 2, ((1 - p.y) * H) / 2];
  };
  function line(x, y, X, Y, color, width, dash = []) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(X, Y);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (night || theme === "Space") {
    for (let i = 0; i < state.cities.length; i++) {
      const c = state.cities[i],
        pos = proj(i);
      if (!pos || !c.n) continue;
      if (night && c.era >= 9) {
        const [x, y] = pos,
          g = ctx.createRadialGradient(x, y, 1, x, y, 14);
        g.addColorStop(0, "#ffe7ac");
        g.addColorStop(1, "#ffb34900");
        ctx.fillStyle = g;
        ctx.fillRect(x - 14, y - 14, 28, 28);
      }
      if (theme === "Space" && c.orbit && i % 4 === 0) {
        const a = i * 4.32 + time * 0.00018;
        const p = new T.Vector3(
          Math.cos(a),
          Math.sin(a) * Math.cos(i),
          Math.sin(a) * Math.sin(i),
        ).multiplyScalar(1.085 + (i % 7) * 0.018);
        if (p.dot(normal) > 0.07 && zoom > 0.66) {
          p.project(camera);
          const x = ((p.x + 1) * W) / 2,
            y = ((1 - p.y) * H) / 2;
          ctx.fillStyle = c.colonies ? "#ffd896" : "#92e5fd";
          ctx.fillRect(x - 2, y - 2, 4, 4);
          ctx.fillRect(x - 7, y - 1, 14, 2);
        }
      }
    }
  }
  for (const r of state.routes) {
    if (!["Trade", "Alliance", "Free trade"].includes(r.status) || zoom > 0.42)
      continue;
    const a = proj(r.a),
      b = proj(r.b);
    if (!a || !b) continue;
    const has = [r.a, r.b].some((i) => state.cities[i].tile === selected);
    const c = has ? "#ffda8b" : r.sea ? "#75d5ff" : "#fae5ad";
    line(...a, ...b, c, has ? 2 : 1, [4, 5]);
    if (!r.flows.some((v) => v !== 0)) continue;
    const delta = state.speed ? (time * 0.00011) % 1 : 0.5;
    const t = r.flows.reduce((x, y) => x + y, 0) > 0 ? delta : 1 - delta;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      has ? 4 : 2,
      0,
      7,
    );
    ctx.fill();
  }
  for (const current of state.wars) {
    const w = recorded && current.sides[0] === focus ? recorded : current;
    const [a, b] = w.sides.map(proj);
    if (!a || !b) continue;
    let [x, y] = a,
      [X, Y] = b,
      dx = X - x,
      dy = Y - y,
      L = Math.hypot(dx, dy);
    line(x, y, X, Y, "#ff765a", 3, [7, 4]);
    if (L < 100 || focus !== w.sides[0]) continue;
    const idx =
      frame == null
        ? w.history.length - 1
        : Math.min(frame, w.history.length - 1);
    const fronts = w.history[idx];
    const positions = [];
    for (let j = 0; j < 3; j++) {
      const lane = (j - 1) * Math.min(85, L * 0.25);
      const u = x + dx * fronts[j] - (dy / L) * lane,
        v = y + dy * fronts[j] + (dx / L) * lane;
      positions.push([u, v]);
      for (let k = 0; k < 2; k++) {
        const col = k ? "#ed836d" : "#6aceef",
          sign = k ? 1 : -1;
        const px = u + ((sign * dx) / L) * 46,
          py = v + ((sign * dy) / L) * 46;
        line(...(k ? b : a), px, py, col, 2, [3, 4]);
        const strength = w.forces[k][j];
        const number = strength
          ? Math.min(21, Math.ceil(Math.log10(strength + 1) * 4))
          : 0;
        const base = k ? b : a;
        if (w.reinforcements[k] && strength) {
          const t = (time * 0.0003 + j / 3) % 1;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(
            base[0] + (px - base[0]) * t,
            base[1] + (py - base[1]) * t,
            3.5,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.save();
        ctx.translate(u, v);
        ctx.rotate(Math.atan2(dy, dx));
        for (let m = 0; m < number; m++) {
          const colX =
              sign *
              (9 + Math.floor(m / 7) * 5 + 1.2 * Math.cos(time * 0.002 + m)),
            rowY = ((m % 7) - 3) * 5;
          ctx.fillStyle = col;
          ctx.strokeStyle = "#102633";
          ctx.lineWidth = 1;
          ctx.fillRect(colX - 2, rowY - 2, 4, 4);
          ctx.strokeRect(colX - 2, rowY - 2, 4, 4);
        }
        ctx.restore();
        ctx.fillStyle = "#081827";
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.fillRect(px - 22, py - 13, 44, 26);
        ctx.strokeRect(px - 22, py - 13, 44, 26);
        ctx.textAlign = "center";
        ctx.font = "bold 12px Segoe UI";
        ctx.fillStyle = col;
        ctx.fillText(w.forces[k][j].toLocaleString(), px, py + 4);
      }
    }
    for (let k = 0; k < 2; k++)
      line(...positions[k], ...positions[k + 1], "#ffe2a2", 3);
  }
}
