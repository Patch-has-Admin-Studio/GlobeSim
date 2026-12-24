import { detailed, sectorFrame, commandDesk, roster } from "./front.js";
import { inspectRolls, fromRoll } from "./service.js";
import { fieldView, branch } from "./field.js";
import { journeyLine } from "./journey.js";
import { campaignCountries } from "./country.js";
import { corridor } from "./forces.js";
const pct = (n) => Math.round(n * 100) + "%";
const names = ["Left flank", "Center", "Right flank"];
export function dispatch(w, prev, cities) {
  const o = w.operations;
  if (o?.outcome) return o.outcome + ".";
  if (w.blocked)
    return "The supply route is closed. Troops are holding position.";
  if (o?.actions?.length) return o.actions.at(-1).story + ".";
  if (o?.landing?.some(Boolean))
    return (
      cities[o.landing.findIndex(Boolean)].name +
      " has naval superiority. Landing parties are moving ashore."
    );
  if (o && !o.contact.some(Boolean))
    return "The armies are moving into position. No divisions have made contact this year.";
  if (!prev)
    return w.year === w.started
      ? "Both sides mobilize over " + w.cause + "."
      : "First surviving report of the campaign.";
  const held = cities.findIndex(
    (c, k) =>
      prev.impact?.[k] &&
      c.nation !== prev.impact[k].nation &&
      c.nation === cities[1 - k].nation,
  );
  const changes = w.fronts.map((p, j) => p - prev.fronts[j]);
  const lane = changes.reduce(
    (best, v, j) => (Math.abs(v) > Math.abs(changes[best]) ? j : best),
    0,
  );
  const shift = changes[lane],
    victor = shift > 0 ? 0 : 1;
  const move =
    Math.abs(shift) < 0.005
      ? "The fronts held."
      : cities[victor].name +
        " advanced " +
        pct(Math.abs(shift)) +
        " of the corridor on the " +
        names[lane].toLowerCase() +
        ".";
  const cut = w.theater.commands.findIndex((c) => c.besieged || c.isolated);
  if (held >= 0)
    return (
      cities[1 - held].name +
      " took " +
      cities[held].name +
      ". Damage reached " +
      pct(cities[held].damage) +
      " and " +
      pct(cities[held].infrastructure) +
      " of infrastructure remained."
    );
  if (cut >= 0)
    return (
      move +
      " " +
      cities[cut].name +
      (w.theater.commands[cut].besieged
        ? " is under siege."
        : " lost supply access to the center.")
    );
  const losses = w.losses.map((n, k) => n - prev.losses[k]);
  return (
    move +
    " " +
    (losses[0] + losses[1]).toLocaleString() +
    " troops lost this year."
  );
}
export function operations({
  read,
  panel,
  action,
  get,
  renderer,
  $,
  send,
  back,
  order,
}) {
  let v,
    currentTerrain,
    sample = false,
    field,
    key,
    current,
    rows = [],
    lane = -1,
    chosen = 0,
    playing,
    at = 0,
    generation = 0,
    follow = true;
  let inspect;
  function stop() {
    clearInterval(playing);
    playing = null;
  }
  function close() {
    if (!field) return;
    generation++;
    stop();
    field.dispose();
    field = null;
    sample = false;
    document.body.classList.remove("field", "sample");
  }
  function select(j, k = chosen) {
    lane = j;
    chosen = k;
    if (v.side !== k) {
      v.side = k;
      v.unit = -1;
      v.track = false;
    }
    field.sector(j);
    draw();
  }
  function open(w, offset, demo) {
    if (!w?.theater) return;
    close();
    key = w.started + "-" + w.sides.join("-");
    current = { ...w, year: w.year ?? read().state.year };
    lane = -1;
    v = { sector: 0, q: 3, side: 0, unit: -1, rate: 1, dest: 0, track: false };
    const token = v;
    inspect = inspectRolls(get, () => {
      if (field && token === v) draw();
    });
    chosen = 0;
    sample = !!demo;
    rows = demo || [current];
    at = 0;
    follow = !read().history;
    document.body.classList.add("field");
    document.body.classList.toggle("sample", sample);
    currentTerrain = current.theater.terrain.join();
    field = fieldView(renderer, current, select);
    draw();
    if (!sample) load(offset);
  }
  async function load(offset) {
    const keepYear = rows[at]?.year;
    const stamp = ++generation;
    const {
      started,
      sides: [a, b],
    } = current;
    const data = await get("timeline?start=" + started + "&a=" + a + "&b=" + b);
    if (!field || generation !== stamp) return;
    rows = data.filter((r) => r.theater);
    if (!rows.length) rows = [current];
    if (offset !== null && offset !== undefined) follow = false;
    const index = rows.findIndex(
      (f) => f.year === (offset == null ? keepYear : started + offset),
    );
    at = follow || index < 0 ? rows.length - 1 : index;
    draw();
  }
  function draw() {
    const { state, history, live } = read();
    const raw = rows[at];
    v.canLive =
      !sample &&
      !history &&
      state.wars.some((f) => f.started + "-" + f.sides.join("-") === key);
    if (detailed(raw)) {
      v.inspect = inspect;
      const data = inspect(raw, v.side);
      v.units = raw.line.register
        ? fromRoll(data, v.q)
        : roster(raw.line, v.side, v.q);
      v.pending = raw.line.register && !data;
      if (v.track && !v.pending) {
        const b = v.units.find((b) => b.id === v.unit);
        if (b) {
          v.sector = b.k;
          lane = b.wing;
          field.sector(lane);
        } else v.track = false;
      }
      if (v.sector >= raw.line.lines.length) v.sector = 0;
      if (v.dest >= raw.line.lines.length) v.dest = v.sector;
    }
    const w = sectorFrame(raw, v.sector, v.q),
      t = w.theater;
    const cities = w.sides.map((id, k) => ({
      ...(sample ? {} : live.cities[id]),
      ...(sample ? {} : state.cities[id]),
      ...w.impact?.[k],
    }));
    const towns = cities.map((c) => c.name).join(" × ");
    const countries = sample ? "" : campaignCountries(state, w).join(" × ");
    const editable =
      follow &&
      !playing &&
      v.q === 3 &&
      !sample &&
      !history &&
      at === rows.length - 1 &&
      w.year === state.year &&
      state.wars.some((f) => f.started + "-" + f.sides.join("-") === key);
    if (t.terrain.join() !== currentTerrain) {
      field.dispose();
      field = fieldView(renderer, w, select);
      field.sector(lane);
      currentTerrain = t.terrain.join();
    }
    if (v.track && detailed(raw)) {
      const b = v.units.find((b) => b.id === v.unit);
      if (b) w.following = { ...b, side: v.side };
    }
    field.update(w);
    const view =
      lane < 0
        ? detailed(w)
          ? "Sector strength"
          : "All fronts"
        : names[lane] + " · " + t.terrain[lane];
    const scale = (k) => (k ? "#ff947e" : "#6aceef");
    const orderButtons = editable
      ? "<h3>Orders for " +
        cities[chosen].name +
        '</h3><div class="grid">' +
        [
          "Flank",
          "Reinforce center",
          "Right flank",
          "Balanced",
          "Fortify",
          "Retreat",
        ]
          .map((cmd) =>
            action(cmd === "Flank" ? "Left flank" : cmd, "op-order-" + cmd),
          )
          .join("") +
        "</div>"
      : "";
    const districts = cities
      .map((c, k) => {
        const m = t.commands[k],
          n =
            lane < 0 ? w.forces[k].reduce((a, b) => a + b) : w.forces[k][lane],
          lost =
            lane < 0
              ? m.casualties.reduce((a, b) => a + b)
              : m.casualties[lane];
        const supplies =
          m.sources?.join(", ") ??
          m.supply_bases
            .map((i) => (state.cities[i] || live.cities[i]).name)
            .join(", ");
        const active =
          lane < 0
            ? [
                ...new Set(
                  t.terrain
                    .map((g, i) => (w.forces[k][i] ? branch(g, m) : ""))
                    .filter(Boolean),
                ),
              ].join(" · ")
            : branch(t.terrain[lane], m);
        const o = w.operations;
        const military = o
          ? "<p><small>Objective</small>" +
            o.aims[k] +
            "<br>" +
            o.orders[k] +
            "<br>Fatigue " +
            pct(o.fatigue[k]) +
            (o.bombard[k] ? "<br>Bombarding defenses" : "") +
            (o.landing[k] ? "<br>Landing troops" : "") +
            (lane >= 0 ? "<br>Entrenched " + pct(o.trenches[k][lane]) : "") +
            "<br>Depot level " +
            o.depots[k] +
            "<br>" +
            o.delivery[k].toFixed(2) +
            " food delivered" +
            "<br>" +
            o.graves[k].toLocaleString() +
            " military graves</p>"
          : "";
        return (
          '<div class="force"><small style="color:' +
          scale(k) +
          '">' +
          c.name +
          "</small><strong>" +
          n.toLocaleString() +
          "</strong><br>" +
          (n ? active : "Routed") +
          (m.air && n ? " · Air support" : "") +
          "<p>" +
          m.general +
          "<br>" +
          m.doctrine +
          "<br>" +
          lost.toLocaleString() +
          (detailed(w) ? " lost through Q" + (v.q + 1) : " lost this year") +
          (lane < 0
            ? ""
            : "<br>" + pct(m.efficiency[lane]) + " combat modifier") +
          "</p><small>Supply · " +
          pct(w.supply[k]) +
          '</small><div class="gauge"><i style="background:' +
          scale(k) +
          ";width:" +
          Math.min(100, w.supply[k] * 100) +
          '%"></i></div>' +
          (m.isolated ? "<em>Center isolated</em>" : "") +
          (m.besieged ? "<em>Under siege</em>" : "") +
          "<p>+" +
          w.reinforcements[k].toLocaleString() +
          " arrivals" +
          (supplies ? " from " + supplies : "") +
          "<br>" +
          w.losses[k].toLocaleString() +
          " total lost</p><small>Home front</small>" +
          pct(c.damage) +
          " damage<br>" +
          pct(c.food) +
          " food<br>" +
          (c.unhoused != null
            ? c.unhoused.toLocaleString() + " unhoused<br>"
            : "") +
          (c.order === "Flank" ? "Left flank" : c.order) +
          " order" +
          military +
          "</div>"
        );
      })
      .join("");
    panel(
      (sample ? "Sample" : editable ? "Live" : "Record") +
        " · Year " +
        w.year +
        (detailed(raw) ? " · Q" + (v.q + 1) : ""),
      "<h2>" +
        towns +
        "</h2><small>" +
        (countries && countries !== towns ? countries + "<br>" : "") +
        w.cause +
        "</small><p class='dispatch'>" +
        (detailed(raw)
          ? w.blocked
            ? "Holding position"
            : "Sector " +
              (v.sector + 1) +
              " · " +
              raw.line.lines[v.sector].tactic.join(" / ")
          : dispatch(raw, rows[at - 1], cities)) +
        "</p>" +
        (detailed(raw) ? "" : journeyLine(w, "military")) +
        '<div class="grid">' +
        action(playing ? "Pause replay" : "Replay", "op-play") +
        action(sample ? "Exit sample" : "Campaign map", "op-back") +
        '</div><input aria-label="Battle year" id="fieldYear" type="range" min="0" max="' +
        (rows.length - 1) +
        '" value="' +
        at +
        '"><div id="commandDesk"></div><div class="grid">' +
        [detailed(raw) ? "All wings" : "All fronts", ...names]
          .map((s, j) => action(s, "op-lane-" + j))
          .join("") +
        "</div>" +
        corridor(
          w,
          cities.map((c) => c.name),
        ) +
        (editable && state.forces
          ? '<div class="grid">' +
            w.sides
              .map((id, k) =>
                action("Command " + cities[k].name, "realm-forces-" + id),
              )
              .join("") +
            "</div>"
          : "") +
        "<h3>" +
        view +
        '</h3><div class="grid">' +
        districts +
        "</div>" +
        (editable
          ? '<div class="grid">' +
            cities.map((c, k) => action(c.name, "op-side-" + k)).join("") +
            "</div>"
          : "") +
        orderButtons +
        "<p>Select a formation to follow its sector. Drag to pan and scroll to zoom. The gold line follows the front. Dashed lines trace supply routes. Models illustrate the selected report.</p>",
      "field",
    );
    $("content")
      .querySelector('[data-action="op-lane-' + (lane + 1) + '"]')
      .classList.add("active");
    $("content")
      .querySelector('[data-action="op-side-' + chosen + '"]')
      ?.classList.add("active");
    const slider = $("fieldYear");
    // Preserve pointer capture during scrubbing by committing the new year on release.
    slider.onchange = () => {
      stop();
      at = +slider.value;
      v.q = 3;
      follow = false;
      draw();
    };
    commandDesk(
      $("commandDesk"),
      raw,
      v,
      cities,
      state,
      editable,
      (key, value) => {
        const resume = playing && key === "rate";
        stop();
        if (key === "live") {
          v.q = 3;
          follow = v.canLive;
          at = rows.length - 1;
        } else v[key] = value;
        if (key === "q") follow = false;
        if (key === "side" || key === "sector") {
          chosen = v.side;
          v.unit = -1;
          v.track = false;
          v.dest = v.sector;
          lane = -1;
          field.sector(-1);
        }
        if (key.startsWith("part")) {
          v.track = true;
        }
        if (key === "unit") {
          v.track = true;
          v.part0 = v.part1 = v.part2 = 0;
        }
        if (resume) play();
        else draw();
      },
      order,
    );
  }
  function play() {
    follow = false;
    if (at === rows.length - 1 && (!detailed(rows[at]) || v.q === 3)) {
      at = 0;
      v.q = 0;
    }
    playing = setInterval(() => {
      if (detailed(rows[at]) && v.q < 3) v.q++;
      else if (at < rows.length - 1) {
        at++;
        v.q = 0;
      }
      if (at === rows.length - 1 && (!detailed(rows[at]) || v.q === 3)) stop();
      draw();
    }, 1200 / v.rate);
    draw();
  }
  function handle(a) {
    if (!field) return;
    if (a === "op-back") {
      const id = sample ? null : current.sides[0];
      close();
      back(id);
      return;
    }
    if (a.startsWith("op-lane-")) select(+a.slice(8) - 1);
    if (a.startsWith("op-side-")) {
      v.side = chosen = +a.slice(8);
      v.track = false;
      v.unit = -1;
      draw();
    }
    if (
      follow &&
      v.q === 3 &&
      !playing &&
      !sample &&
      !read().history &&
      at === rows.length - 1 &&
      a.startsWith("op-order-")
    )
      send(a.slice(9), read().state.cities[current.sides[chosen]].tile);
    if (a === "op-play") {
      if (playing) {
        stop();
        draw();
        return;
      }
      play();
    }
  }
  function refresh() {
    if (!field || sample) return;
    const active = read().state.wars.find(
      (f) => f.started + "-" + f.sides.join("-") === key,
    );
    if (active) current = { ...active, year: read().state.year };
    load();
  }
  return {
    open,
    close,
    handle,
    refresh,
    get view() {
      return field;
    },
  };
}
