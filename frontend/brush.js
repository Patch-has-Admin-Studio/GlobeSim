import { radius } from "./terrain.js";
const tools = {
  Raise: "Lift the surface up to 2,000 m.",
  Lower: "Lower the surface up to 2,000 m. Red marks land that will disappear.",
  River: "Add a river to land and increase rainfall by up to 30 points.",
  Drain: "Remove rivers and reduce rainfall by up to 30 points.",
  Rain: "Increase annual rainfall.",
  Dry: "Reduce annual rainfall. At least 3% remains.",
  Forest: "Grow woodland on land.",
  Clear: "Clear woodland. Full removal can cause local extinction.",
  Wildlife: "Restore prey populations.",
  Ore: "Enrich seams and replenish up to 18,000 units per settlement.",
};
export function brush({
  $,
  panel,
  action,
  read,
  notify,
  point,
  world,
  focus,
  fmt,
}) {
  let tool = "Raise",
    strength = 25,
    rings = 2,
    soft = true,
    centers = [],
    version = 0,
    preview,
    busy = false,
    footprint = [];
  const overlay = document.createElement("canvas");
  overlay.className = "brush-layer";
  overlay.hidden = true;
  $("tactics").after(overlay);
  const ctx = overlay.getContext("2d");
  function close() {
    ++version;
    preview = null;
    overlay.hidden = true;
    footprint = [];
    centers = [];
  }
  function draw(camera, normal, distance) {
    if (overlay.hidden) return;
    if (overlay.width !== innerWidth || overlay.height !== innerHeight) {
      overlay.width = innerWidth;
      overlay.height = innerHeight;
    }
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const [v, flood, origin, alpha] of footprint) {
      if (v.dot(normal) < 1 / (1 + distance)) continue;
      const p = v.clone().project(camera);
      const x = ((p.x + 1) * innerWidth) / 2,
        y = ((1 - p.y) * innerHeight) / 2;
      const r = Math.max(3, Math.min(68, (0.009 * innerHeight) / distance));
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = flood ? "#ff624f" : origin ? "#ffc671" : "#5bf7d1";
      ctx.globalAlpha = alpha;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = origin ? 2 : 1;
      ctx.stroke();
      if (origin) {
        ctx.fillStyle = "#fff";
        ctx.fillRect(x - 6, y - 1, 12, 2);
        ctx.fillRect(x - 1, y - 6, 2, 12);
      }
    }
  }
  function open() {
    if (read().history) return notify("Return to live to edit terrain");
    close();
    const id = read().selected;
    if (id != null) centers = [id];
    focus(id);
    panel(
      "Divine powers / Terrain",
      `<h2 class="studio-title">Terrain studio</h2>
  <p>Click to add a point or Shift-drag to paint. Drag to pan. Overlaps count once.</p>
  <div class="brush-tools">${Object.keys(tools)
    .map((k) => action(k, "brush-" + k))
    .join("")}</div>
  <p id="tool-hint"></p>
  <label class="lens">Radius <output id="reach"></output></label>
  <input type="range" id="rings" min="0" max="5" value="${rings}" aria-label="Radius">
  <label class="lens">Strength <output id="dose"></output></label>
  <input type="range" id="strength" min="1" max="100" value="${strength}" aria-label="Strength">
  <div class="grid">${action("Soft edge", "brush-soft")}${action("Even", "brush-even")}</div>
  <div id="forecast" aria-live="polite"></div>
  <div class="grid">${action("Undo point", "brush-undo")}${action("Clear points", "brush-reset")}</div>
  <button class="primary" data-action="brush-apply" id="commit" disabled>Apply changes</button>
  ${action("Divine powers", "god")}`,
      "brush",
    );
    for (const key of ["rings", "strength"])
      $(key).oninput = () => {
        rings = +$("rings").value;
        strength = +$("strength").value;
        review();
      };
    overlay.hidden = false;
    review();
  }
  function add(id) {
    if (busy || centers.includes(id)) return;
    if (centers.length >= 32)
      return notify("Apply this stroke or remove a point first");
    centers.push(id);
    review();
  }
  async function request(commit) {
    const resp = await fetch("/api/brush", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tool, rings, centers, strength, soft, commit }),
    });
    if (!resp.ok) throw Error(await resp.text());
    return resp.json();
  }
  async function review() {
    const id = ++version;
    preview = null;
    footprint = [];
    $("commit").disabled = true;
    $("reach").value = rings
      ? rings + (rings === 1 ? " ring" : " rings")
      : "One region";
    $("dose").value = ["Lower", "Raise"].includes(tool)
      ? strength * 20 + " m"
      : strength + "%";
    $("tool-hint").textContent = tools[tool];
    for (const b of $("content").querySelectorAll("[data-action^=brush-]"))
      b.classList.toggle(
        "active",
        ["brush-" + tool, "brush-" + (soft ? "soft" : "even")].includes(
          b.dataset.action,
        ),
      );
    $("forecast").textContent = centers.length
      ? "Calculating footprint…"
      : "Click the globe to preview your first point.";
    if (!centers.length) return;
    try {
      const data = await request();
      if (id !== version) return;
      preview = data;
      const deaths = data.cities.reduce((n, c) => n + (c.flooded ? c.n : 0), 0);
      footprint = data.cells.map(([i, a, b, flood]) => [
        point(i).multiplyScalar(radius(world().points[i][3])),
        flood,
        centers.includes(i),
        0.15 +
          Math.min(
            0.32,
            Math.abs(a - b) / (["Raise", "Lower"].includes(tool) ? 2000 : 100),
          ),
      ]);
      const m = data.cells.find(([i]) => i === centers.at(-1)),
        unit = ["Raise", "Lower"].includes(tool) ? " m" : "%";
      $("forecast").innerHTML =
        `<small>Preview · ${centers.length}/32 points</small><strong>${data.cells.length} regions</strong> · ${data.cities.length} settlements
      ${m ? "<br>Region " + m[0] + " · " + Math.round(m[1]) + unit + " → " + Math.round(m[2]) + unit : ""}
      ${data.cities.length ? "<br>" + data.cities.map((c) => c.name + (c.flooded ? " ⚠" : "")).join(", ") : ""}
      ${deaths ? '<p class="danger">Submersion would kill ' + fmt(deaths) + " people.</p>" : ""}`;
      $("commit").disabled = busy || !data.cells.length;
    } catch (e) {
      if (id === version) $("forecast").textContent = e.message;
    }
  }
  async function handle(a) {
    if (a === "brush") return open();
    if (busy || read().mode !== "brush") return;
    const k = a.slice(6);
    if (k === "apply") {
      if (
        !preview ||
        read().history ||
        !confirm(
          `Permanently apply ${tool} to ${preview.cells.length} regions? ${preview.cities
            .filter((c) => c.flooded)
            .map((c) => c.name + " will be submerged.")
            .join(" ")}`,
        )
      )
        return;
      busy = true;
      $("commit").disabled = true;
      const requestVersion = version;
      try {
        const result = await request(preview.token);
        notify("Recorded changes in " + result.cells.length + " regions");
        if (requestVersion === version) centers = [];
      } catch (e) {
        notify(e.message);
      } finally {
        busy = false;
        if (read().mode === "brush") review();
      }
      return;
    }
    if (k in tools) tool = k;
    if (k === "soft" || k === "even") soft = k === "soft";
    if (k === "undo") centers.pop();
    if (k === "reset") centers = [];
    review();
  }
  return { add, draw, handle, close };
}
