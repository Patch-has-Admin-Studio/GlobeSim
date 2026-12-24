import { battleEdges } from "./front.js";
import { landOverlay } from "./marches.js";
import { drawForces } from "./forces.js";
// The server supplies the route and deployment positions. Local motion along
// commercial links illustrates traffic, while voyages follow the game clock.
function vehicle(ctx, path, f, ship, color) {
  const d = Math.min(0.99999, Math.max(f, 0)) * (path.length - 1),
    k = Math.floor(d);
  const a = path[k],
    b = path[k + 1];
  if (!a || !b) return;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  ctx.save();
  ctx.translate(a.x + (d - k) * dx, a.y + (d - k) * dy);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#001424";
  ctx.fillStyle = color;
  if (ship) {
    ctx.beginPath();
    ctx.moveTo(-8, -4);
    ctx.lineTo(4, -4);
    ctx.lineTo(10, 0);
    ctx.lineTo(4, 4);
    ctx.lineTo(-8, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#25354a";
    ctx.fillRect(-5, -2, 4, 4);
  } else
    for (let i = -1; i <= 1; i++) {
      ctx.fillRect(i * 7 - 3, -3, 6, 6);
      ctx.strokeRect(i * 7 - 3, -3, 6, 6);
    }
  ctx.restore();
}
export function transport(ctx, s, view, project, time, road) {
  const net = s.corridors;
  if (!net) return;
  if (["lands", "forces", "nation", "corridors"].includes(view.tab))
    road?.draw(ctx, time, view.tab === "corridors" ? "Transport" : "Political");
  if (view.tab === "lands")
    return landOverlay(ctx, s, view.i, project, time, road);
  const i = view.i,
    home = s.cities[i].nation;
  function line(path, color, width, dash) {
    ctx.beginPath();
    let previous = false;
    for (const p of path) {
      if (p) previous ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
      previous = !!p;
    }
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function mark(p, color, r) {
    if (!p) return;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "#071426";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.save();
  if (view.tab === "forces") {
    drawForces(ctx, s, project, i, road);
    for (const w of s.wars)
      battleEdges(ctx, w, s, project, w.sides.includes(i), 0.4);
    ctx.restore();
    return;
  }
  if (view.tab === "corridors" || view.tab === "nation") {
    const active = new Set(
      net.freight.map(
        (f) => Math.min(f.from, f.to) + "/" + Math.max(f.from, f.to),
      ),
    );
    for (const r of s.routes)
      if (r.flows.some(Boolean)) active.add(r.a + "/" + r.b);
    for (const l of net.links) {
      const selected = l.a === i || l.b === i;
      const own =
        s.cities[l.a]?.nation === home || s.cities[l.b]?.nation === home;
      if (!own && view.tab === "nation") continue;
      if (road && !selected && !l.damaged && !l.grid) continue;
      const path = road
        ? road.follow(l.path).map((p) => p && { x: p[0], y: p[1] })
        : l.path.map(project);
      if (!path.some(Boolean)) continue;
      const color = l.damaged
        ? "#fc7766"
        : l.port
          ? "#77dafa"
          : l.rail
            ? "#f3eaca"
            : "#f4c160";
      ctx.globalAlpha = selected ? 1 : own ? 0.8 : 0.44;
      line(path, "#00172bbf", l.rail ? 5 : 3, []);
      line(path, color, l.rail ? 3 : 1.6, l.port ? [6, 4] : []);
      if (l.rail) line(path, "#26394b", 1.8, [3, 4]);
      if (l.grid) {
        ctx.save();
        ctx.translate(0, -3);
        line(path, "#97f3a0", 1.6, [2, 3]);
        ctx.restore();
      }
      if (selected) {
        mark(path[0], color, 4);
        mark(path.at(-1), color, 4);
      }
      if ((l.rail || l.port) && !l.damaged && active.has(l.a + "/" + l.b))
        vehicle(ctx, path, (time / 9000 + l.a * 0.37) % 1, l.port, color);
    }
    ctx.globalAlpha = 1;
    if (view.tab === "corridors")
      for (const x of net.chokes) {
        if (x.owner === home || x.traffic || x.closed)
          mark(project(x.tile), x.closed ? "#ff674e" : "#ffc96e", 4);
      }
    for (const b of s.realms.bonds)
      if (b.dispute > s.year && [b.a, b.b].includes(home) && b.site != null) {
        mark(project(s.cities[b.site].tile), "#f2695c", 7);
      }
  }
  if (view.tab === "frontiers")
    for (const v of s.frontiers.voyages) {
      const path = v.path.map(project);
      line(path, "#14283e", 4, []);
      line(path, "#83f3df", 2, [5, 3]);
      mark(path.at(-1), "#fff6bd", 5);
      vehicle(
        ctx,
        path,
        (s.year - v.depart) / (v.due - v.depart),
        true,
        "#fbecbb",
      );
    }
  ctx.restore();
}
