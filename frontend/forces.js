import { countryName, capitalIndex } from "./country.js";

const pct = (n) => Math.round((n || 0) * 100) + "%";
const qty = (n) =>
  Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
const lanes = ["Left", "Center", "Right", "Fleet"];
const colors = ["#7ad9ff", "#ffa189"];
const small = (title, value) =>
  "<div><small>" + title + "</small>" + value + "</div>";
const grid = (content) => '<div class="grid">' + content + "</div>";
const button = (cmd, label = cmd, to = "", active = false) =>
  '<button data-act="' +
  cmd +
  '"' +
  (to !== "" ? ' data-to="' + to + '"' : "") +
  (active ? ' class="active" aria-pressed="true"' : "") +
  ">" +
  label +
  "</button>";
const selector = (id, options, label) =>
  '<select id="' +
  id +
  '" aria-label="' +
  label +
  '">' +
  options
    .map(([i, name]) => '<option value="' + i + '">' + name + "</option>")
    .join("") +
  "</select>";
const gauge = (x, color = "#6aceef") =>
  '<div class="gauge"><i style="background:' +
  color +
  ";width:" +
  pct(Math.min(1, Math.max(0, x))) +
  '"></i></div>';
const division = (u) =>
  u.kind === "Fleet" ? "Fleet" : lanes[u.lane] + " division";

// Each tick is one real leg of the route. The second army approaches from the right.
export function corridor(w, names) {
  const o = w?.operations;
  if (!o || w.blocked) return "";
  const count = (w.journey?.path?.length || 2) - 1;
  const x = (k, pos) => (k === 1 ? 264 - 228 * pos : 36 + 228 * pos);
  let body = "";
  for (let l = 0; l < 3; l++) {
    const y = 21 + l * 24;
    body +=
      '<text x="5" y="' +
      (y + 3) +
      '" fill="#acc4d5" font-size="10">' +
      ["L", "C", "R"][l] +
      '</text><path d="M23 ' +
      y +
      'H277" stroke="#3f5871"/>';
    for (let i = 0; i <= count; i += Math.max(1, Math.ceil(count / 36)))
      body +=
        '<circle cx="' +
        x(0, i / count) +
        '" cy="' +
        y +
        '" r="1.4" fill="#71849a"/>';
    const f = x(0, w.fronts[l]);
    body +=
      '<path d="M' +
      f +
      " " +
      (y - 10) +
      'v20" stroke="#ffd18a" stroke-width="2" ' +
      (o.contact[l] ? "" : 'stroke-dasharray="3 3"') +
      "/>";
  }
  for (const u of o.units || []) {
    const k = w.sides.indexOf(u.home);
    if (k < 0 || !u.troops || u.order === "Escort") continue;
    const navy = u.kind === "Fleet",
      y = navy ? 95 : 21 + u.lane * 24,
      sign = k === 1 ? 1 : -1;
    const pos = x(k, u.progress) + sign * 9;
    body +=
      '<g transform="translate(' +
      pos +
      " " +
      y +
      ')" fill="#0c1f31" stroke="' +
      colors[k] +
      '" stroke-width="1.45"><title>' +
      names[k] +
      " · " +
      division(u) +
      " · " +
      u.order +
      " · " +
      qty(u.troops) +
      "</title>" +
      (navy
        ? '<path d="M-9 -1h18l-4 5h-10zM-4 -1v-4h7v4M0 -5v-3"/>'
        : '<rect x="-7" y="-5" width="14" height="10"/><path d="M-7 -5L7 5M-7 5L7 -5"/>') +
      "</g>";
  }
  for (const q of o.convoys || []) {
    const k = w.sides.indexOf(q.home);
    body +=
      '<path transform="translate(' +
      x(k, q.progress) +
      ' 7)" d="M0 -3L4 0L0 3L-4 0Z" fill="' +
      colors[k] +
      '"/>';
  }
  return (
    "<section><small>Positions · " +
    (o.contact.some(Boolean)
      ? o.contact.filter(Boolean).length + " of 3 fronts engaged"
      : "Approaching the front") +
    "</small>" +
    '<svg role="img" aria-label="Reported division positions and convoy progress" style="width:100%;margin:6px 0;background:#081828;border-radius:8px" viewBox="0 0 300 ' +
    (o.sea ? 108 : 84) +
    '">' +
    body +
    "</svg>" +
    '<small style="display:flex;justify-content:space-between"><span style="color:' +
    colors[0] +
    '">' +
    names[0] +
    '</span><span style="color:' +
    colors[1] +
    '">' +
    names[1] +
    "</span></small>" +
    "<p>Gold marks the front. Diamonds show food convoys. Divisions move from each town along the route.</p></section>"
  );
}

export function forces(state, i) {
  const s = state.forces,
    c = state.cities[i],
    b = s?.towns?.[i];
  if (!b || !c)
    return "<p>This year has no military records for the selected town.</p>";
  const units = s.units.filter((u) => u.home === i);
  const w = state.wars.find((w) => w.sides.includes(i));
  const side = w?.sides.indexOf(i),
    o = w?.operations;
  const opponent = w && w.sides[1 - side];
  const aim = b.aim || o?.aims[side] || "Annex";
  const doctrine = b.doctrine || o?.orders[side] || "Maneuver";
  const active = s.terms.filter(
    (t) => t.until > state.year && t.nations.includes(c.nation),
  );
  const buffer = active.find(
    (t) => t.kind === "Buffer zone" && t.sides.includes(i),
  );
  const fleet = units.find((u) => u.kind === "Fleet");
  const name = (id) => state.cities[id]?.name || "Former town";
  const money = state.realms?.countries?.find((n) => n.id === c.nation)?.funds;
  const garrison = s.occupations.find((q) => q.city === i);
  const visitors = s.units.filter((u) => u.target === i && u.order === "Guard");
  const inc = s.battles
    .filter((e) => e.sides.includes(i))
    .slice(-5)
    .reverse();
  const friendly = new Set([c.nation]);
  for (const tie of state.diplomacy?.ties || []) {
    if (
      ["Alliance", "Protectorate", "Vassal", "Puppet"].includes(tie.kind) &&
      [tie.a, tie.b].includes(c.nation)
    )
      friendly.add(tie.a === c.nation ? tie.b : tie.a);
  }
  const towns = state.cities.flatMap((z, k) =>
    z.n && k !== i && friendly.has(z.nation)
      ? [[k, z.name + " · " + countryName(state, z.nation)]]
      : [],
  );
  const ships = state.routes
    .filter(
      (r) =>
        (r.sea || r.journey?.sea) &&
        [r.a, r.b].includes(i) &&
        ["Trade", "Free trade", "Alliance"].includes(r.status),
    )
    .map((r) => {
      const k = r.a === i ? r.b : r.a;
      return [k, name(k) + " · " + qty(r.journey?.km) + " km"];
    });
  const expansion = (label, content) =>
    "<details><summary>" + label + "</summary>" + content + "</details>";
  const pending = o?.offer;
  const convoy = s.convoys.filter((q) => q.home === i);
  const card = (u) =>
    "<section><small>" +
    division(u) +
    " · " +
    u.order +
    "</small><strong>" +
    qty(u.troops) +
    (u.kind === "Fleet" ? " crew · " + u.ships + " ships" : " troops") +
    "</strong>" +
    (u.target !== i
      ? "<p>" +
        name(i) +
        " → " +
        name(u.target) +
        " · " +
        pct(u.progress) +
        " of route</p>" +
        gauge(u.progress)
      : "") +
    "<small>Supply " +
    pct(u.supply) +
    " · Morale " +
    pct(u.morale) +
    "</small>" +
    gauge(u.supply, u.supply < 0.5 ? "#ff947e" : "#72d9bf") +
    "</section>";
  return (
    "<h3>Armed forces · " +
    name(i) +
    "</h3>" +
    (buffer
      ? "<p>Demilitarized until year " +
        buffer.until +
        ". Garrisons and new construction are suspended.</p>"
      : "") +
    grid(
      small("On duty", qty(units.reduce((a, u) => a + u.troops, 0))) +
        small("Food in depots", qty(b.stock)) +
        small("Military graves", qty(b.graves)) +
        small("National funds", money == null ? "—" : qty(money)),
    ) +
    (w
      ? "<h3>Campaign · " +
        name(opponent) +
        "</h3>" +
        corridor(w, w.sides.map(name)) +
        (w.blocked
          ? "<p>No accessible invasion route. Forces are holding position.</p>"
          : "") +
        (o
          ? grid(
              small("War aim", o.aims[side]) +
                small("Fatigue", pct(o.fatigue[side])) +
                small("Food delivered", qty(o.delivery[side])) +
                small(
                  "On the road",
                  qty(convoy.reduce((a, q) => a + q.amount, 0)),
                ),
            )
          : "")
      : "") +
    (garrison
      ? "<p>Occupation since year " +
        garrison.since +
        " · " +
        qty(garrison.garrison) +
        " troops · " +
        pct(garrison.control) +
        " control</p>"
      : "") +
    units.map(card).join("") +
    (visitors.length
      ? "<h3>Supporting divisions</h3>" +
        visitors
          .map(
            (u) =>
              "<p>" +
              name(u.home) +
              " · " +
              qty(u.troops) +
              (u.ready ? " defending" : " inbound") +
              "</p>",
          )
          .join("")
      : "") +
    (buffer
      ? ""
      : (!units.some((u) => u.kind === "Army")
          ? "<p>Raise three divisions from local residents. Requires 80 people.</p>" +
            button("Muster", "Muster army · 1")
          : "") +
        (b.port && !fleet
          ? b.ready > state.year
            ? "<p>Yard rebuilding until " + b.ready + "</p>"
            : button("Launch", "Launch fleet · 2 + 0.5 tools")
          : "") +
        (!w && units.some((u) => u.kind === "Army")
          ? towns.length
            ? expansion(
                "Deploy a division",
                "<p>Guard an allied or domestic town. Support begins when troops arrive.</p>" +
                  selector("guardTo", towns, "Destination") +
                  grid(
                    ["left", "center", "right"]
                      .map((t) => button("Guard " + t, "Send " + t, "guardTo"))
                      .join(""),
                  ),
              )
            : "<p>No other friendly garrisons are available.</p>"
          : "") +
        (fleet
          ? ships.length
            ? expansion(
                "Protect shipping",
                selector("escortTo", ships, "Sea route") +
                  button("Escort", "Assign convoy escort", "escortTo"),
              )
            : "<p>No active sea trade routes from this town.</p>"
          : "") +
        (units.some(
          (u) => u.target !== i && ["Guard", "Escort"].includes(u.order),
        )
          ? button("Recall", "Recall deployments")
          : "") +
        "<h3>Military works</h3><p>Costs come from the national treasury and this town’s tools. Facilities have three levels.</p>" +
        grid(
          [
            ["Depot", b.depot, "1"],
            ["Arsenal", b.arsenal, "1.5 + 0.3 tools"],
            ["Battery", b.guns, "2.5 + 0.8 tools"],
            ["Shipyard", b.port, "2 + 0.4 tools"],
          ]
            .map(([t, level, cost]) =>
              level >= 3
                ? small(t, "Level 3")
                : button(
                    t,
                    t +
                      " " +
                      level +
                      " → " +
                      (level + 1) +
                      "<br><small>" +
                      cost +
                      "</small>",
                  ),
            )
            .join("") +
            button(
              "Fortress",
              "Fortify " + pct(c.fort) + "<br><small>2 + 0.3 tools</small>",
            ),
        ) +
        "<p>Depots store food and speed supply trains. Arsenals equip troops. Steel enables artillery. Shipyards need sailing and a port.</p>" +
        "<h3>Field doctrine</h3>" +
        grid(
          [
            "Maneuver",
            "Dig in",
            ...(b.guns ? ["Bombard"] : []),
            ...(fleet ? ["Landing", "Interdict"] : []),
          ]
            .map((t) => button(t, t, "", t === doctrine))
            .join(""),
        ) +
        "<p>Dig in to build trenches. Bombardment uses tools to breach defenses. Landings require naval superiority. Interdiction targets enemy shipping.</p>" +
        "<h3>War aim</h3>" +
        grid(
          ["Annex", "Resources", "Reparations", "Regime change", "Buffer zone"]
            .map((t) => button(t, t, "", t === aim))
            .join(""),
        ) +
        "<p>Choose the outcome to pursue after a victory. Only annexation changes control of the opposing town.</p>" +
        (w && o
          ? "<h3>Negotiate peace</h3>" +
            (pending
              ? "<p>" +
                name(pending.from) +
                " proposed " +
                pending.terms.toLowerCase() +
                " in " +
                pending.year +
                ". " +
                (pending.accepted
                  ? "Accepted. Forces stand down next year."
                  : "A reply is due by " + (pending.year + 2) + ".") +
                "</p>" +
                (pending.from !== i && !pending.accepted
                  ? grid(button("Accept terms") + button("Reject terms"))
                  : "")
              : "<p>Propose a 25-year demilitarized zone, offer ten annual payments, or cede this town if it is not a capital.</p>" +
                grid(
                  button("Offer buffer", "Propose buffer") +
                    button("Offer payments", "Pay reparations") +
                    (capitalIndex(state, c.nation) !== i
                      ? button("Offer border", "Cede " + name(i))
                      : ""),
                ))
          : "")) +
    (active.length
      ? "<h3>Peace settlements</h3>" +
        active
          .map(
            (t) =>
              "<p>" +
              t.kind +
              " · " +
              t.sides.map(name).join(" / ") +
              (t.due
                ? "<br>" + qty(t.paid) + " of " + qty(t.due) + " paid"
                : "") +
              " · until " +
              t.until +
              "</p>",
          )
          .join("")
      : "") +
    (inc.length
      ? "<h3>Field dispatches</h3>" +
        inc
          .map(
            (e) =>
              "<section><small>" +
              e.year +
              " · " +
              e.kind +
              "</small>" +
              e.story +
              "</section>",
          )
          .join("")
      : "")
  );
}

// Supports the logistics overlay's {x,y} as well as the campaign canvas's [x,y].
export function drawForces(ctx, state, project, selected = null, road = null) {
  const s = state.forces;
  if (!s) return;
  const pixel = (id) => {
    const p = project(id);
    return p && [p.x ?? p[0], p.y ?? p[1]];
  };
  const pos = (u) => {
    if (!u.path?.length) return null;
    const v = u.progress * (u.path.length - 1),
      k = Math.floor(v),
      p = pixel(u.path[k]);
    if (!p || k === v || k === u.path.length - 1) return p;
    if (road) {
      const path = road.segment(u.path[k], u.path[k + 1]),
        t = (v - k) * (path.length - 1),
        a = path[Math.floor(t)],
        b = path[Math.ceil(t)];
      return a && b && a.map((x, i) => x + (b[i] - x) * (t % 1));
    }
    const q = pixel(u.path[k + 1]);
    return q && p.map((v0, i) => v0 + (q[i] - v0) * (v - k));
  };
  ctx.save();
  if (state.cities?.[selected]) {
    const home = state.cities[selected];
    const nearby = new Set([selected]);
    for (const u of s.units)
      if (u.home === selected || u.target === selected) {
        nearby.add(u.home);
        nearby.add(u.target);
      }
    for (const t of s.terms)
      if (
        t.kind === "Buffer zone" &&
        t.until > state.year &&
        t.nations.includes(home.nation)
      ) {
        for (const i of t.sides) {
          const p = pixel(state.cities[i].tile);
          if (!p) continue;
          ctx.beginPath();
          ctx.arc(...p, 23, 0, Math.PI * 2);
          ctx.strokeStyle = "#f5b769";
          ctx.setLineDash([3, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    for (const i of nearby) {
      const c = state.cities[i],
        base = s.towns[i],
        p = pixel(c.tile);
      if (!base || !p) continue;
      const [x, y] = p;
      const friendly = c.nation === home.nation;
      const color = friendly ? "#91e0c3" : "#ffac97";
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = color;
      ctx.fillStyle = "#071728";
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const rad = (Math.PI / 3) * k,
          dx = x + 14 * Math.cos(rad),
          dy = y + 14 * Math.sin(rad);
        if (k === 0) ctx.moveTo(dx, dy);
        else ctx.lineTo(dx, dy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillRect(x - 6, y - 2, 12, 7);
      for (let n = -1; n <= 1; n++) ctx.fillRect(x + n * 5 - 1.5, y - 6, 3, 6);
      ctx.fillStyle = "#071728";
      ctx.fillRect(x - 1.5, y + 1, 3, 4);
      if (i !== selected) continue;
      const roles = [
        base.depot && "Depot " + base.depot,
        base.port && "Yard " + base.port,
        base.guns && "Guns " + base.guns,
      ].filter(Boolean);
      ctx.fillStyle = "#071728ed";
      ctx.fillRect(x - 82, y + 25, 164, 40);
      ctx.font = "600 12px Segoe UI";
      ctx.textAlign = "center";
      ctx.fillStyle = "#e9f5ff";
      ctx.fillText(c.name, x, y + 41, 156);
      ctx.fillStyle = color;
      ctx.font = "11px Segoe UI";
      ctx.fillText(roles.join(" · ") || "Local command", x, y + 56, 156);
    }
  }
  const cache = new Set();
  for (const u of [...s.units, ...s.convoys]) {
    if (!u.path?.length || u.order === "Reserve" || u.troops === 0) continue;
    const convoy = u.amount != null,
      ship = u.kind === "Fleet";
    const p = pos(u);
    if (!p) continue;
    const side = state.wars
      ?.find((w) => w.sides.includes(u.home))
      ?.sides.indexOf(u.home);
    const color = convoy ? "#ffdc93" : side == null ? "#94e6c8" : colors[side];
    const key = u.home + "-" + u.target;
    if (!convoy && !cache.has(key)) {
      cache.add(key);
      ctx.beginPath();
      let prev = false;
      for (const v of road?.follow(u.path) ?? u.path.map(pixel)) {
        if (v) {
          if (prev) ctx.lineTo(...v);
          else ctx.moveTo(...v);
        }
        prev = !!v;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const x = p[0],
      y = p[1] + (convoy ? 0 : ship ? -24 : (u.lane - 1) * 13);
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color;
    ctx.fillStyle = "#081627";
    ctx.lineWidth = 1.55;
    ctx.beginPath();
    if (convoy) {
      ctx.moveTo(0, -4);
      ctx.lineTo(4, 0);
      ctx.lineTo(0, 4);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fillStyle = color;
    } else if (ship) {
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.lineTo(6, 5);
      ctx.lineTo(-6, 5);
      ctx.closePath();
      ctx.rect(-4, -4, 8, 4);
      ctx.moveTo(0, -4);
      ctx.lineTo(0, -8);
    } else {
      ctx.rect(-7, -5, 14, 10);
      ctx.moveTo(-7, -5);
      ctx.lineTo(7, 5);
      ctx.moveTo(-7, 5);
      ctx.lineTo(7, -5);
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}
