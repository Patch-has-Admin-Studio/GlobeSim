import { fieldView, branch } from "./field.js";
const pct = (n) => Math.round(n * 100) + "%";
const names = ["Left flank", "Center", "Right flank"];
export function dispatch(w, prev, cities) {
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
}) {
  let currentTerrain,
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
    field.sector(j);
    draw();
  }
  function open(w, offset, demo) {
    if (!w?.theater) return;
    close();
    key = w.started + "-" + w.sides.join("-");
    current = { ...w, year: w.year ?? read().state.year };
    lane = -1;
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
    const w = rows[at],
      t = w.theater;
    const cities = w.sides.map((id, k) => ({
      ...(sample ? {} : live.cities[id]),
      ...(sample ? {} : state.cities[id]),
      ...w.impact?.[k],
    }));
    const editable =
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
    field.update(w);
    const view =
      lane < 0 ? "All fronts" : names[lane] + " · " + t.terrain[lane];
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
          " lost this year" +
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
          " order</div>"
        );
      })
      .join("");
    panel(
      (sample ? "Sample" : editable ? "Live" : "Record") + " · Year " + w.year,
      "<h2>" +
        cities.map((c) => c.name).join(" × ") +
        "</h2><small>" +
        w.cause +
        "</small><p class='dispatch'>" +
        dispatch(w, rows[at - 1], cities) +
        '</p><div class="grid">' +
        action(playing ? "Pause replay" : "Replay", "op-play") +
        action(sample ? "Exit sample" : "Campaign map", "op-back") +
        '</div><input aria-label="Battle year" id="fieldYear" type="range" min="0" max="' +
        (rows.length - 1) +
        '" value="' +
        at +
        '"><div class="grid">' +
        ["All fronts", ...names]
          .map((s, j) => action(s, "op-lane-" + j))
          .join("") +
        "</div><h3>" +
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
        "<p>Select a formation to follow its sector. Drag to pan and scroll to zoom. The gold line follows the front. Dashed lines trace supply routes. Models illustrate annual results.</p>",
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
      follow = at === rows.length - 1;
      draw();
    };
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
      chosen = +a.slice(8);
      draw();
    }
    if (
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
      if (at === rows.length - 1) at = 0;
      follow = false;
      playing = setInterval(() => {
        if (at < rows.length - 1) at++;
        if (at === rows.length - 1) {
          stop();
          follow = true;
        }
        draw();
      }, 1900);
      draw();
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
