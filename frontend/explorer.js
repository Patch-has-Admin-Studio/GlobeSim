import { campaignCountries, countryName, settlementLabel } from "./country.js";

export const layers = {
  Political: ["National borders · ★ Capital", (c) => c.nation],
  Population: ["Residents · 10 to 100 million", (c) => Math.log10(1 + c.n) / 8],
  Economy: ["Wealth · 0 to 1,000", (c) => c.wealth / 1000],
  Resources: ["Iron reserve · 0 to 19,000", (c) => c.ore / 19000],
  Transport: ["Roads · Rail · Ports · Red shows overload", (c) => c.trade],
  Trade: ["Trade dependence", (c) => c.trade],
  Military: ["Training and readiness", (c) => c.troops],
  Religion: ["Shared faith", (c) => c.creed],
  Culture: ["Language community", (c) => c.dialect],
  Genetics: ["Local adaptation", (c) => Math.max(...(c.traits || [0]))],
  Technology: ["Discoveries · 0 to 36", (c) => c.advances / 36],
  Climate: ["Surface temperature · −30 to 35 °C", (c) => (c.temp + 30) / 65],
  Happiness: ["Trust in government", (c) => c.trust],
  Migration: [
    "Outflow to inflow",
    (c) =>
      0.5 +
      (Math.sign(c.migration) * Math.log10(1 + Math.abs(c.migration))) / 12,
  ],
  Unrest: ["Social strain", (c) => c.strain],
  Legacy: ["Fear to devotion", (c) => 0.5 + c.devotion * 0.5],
  Space: [
    "Satellites and habitats",
    (c) => Math.min(1, Math.log10(c.orbit + 1) / 2),
  ],
  Terrain: ["Physical geography", () => 0],
};
export function colorMetric(layer, c) {
  let v = layers[layer][1](c);
  if (["Culture", "Religion"].includes(layer))
    return (
      [...String(v)].reduce(
        (a, x) => (Math.imul(a, 31) + x.charCodeAt(0)) >>> 0,
        0,
      ) % 10000
    );
  return Math.min(1, Math.max(0, v));
}
const labels = [
  "Intelligence",
  "Curiosity",
  "Ambition",
  "Compassion",
  "Loyalty",
  "Greed",
  "Devotion",
  "Courage",
  "Leadership",
];
const extras = [
  "Universities",
  "Temples",
  "Prisons",
  "Government",
  "Barracks",
  "Shipyards",
  "Launch sites",
];
const goods = ["Food", "Timber", "Ore", "Salt", "Luxuries", "Steel"];
const percent = (n) => Math.round(n * 100) + "%",
  dec = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
export function explorer({
  $,
  get,
  fmt,
  action,
  row,
  grid,
  panel,
  send,
  select,
  read,
  layer,
  restore,
  paint,
  watch,
  notify,
}) {
  const list = (...a) => '<div class="grid">' + a.join("") + "</div>";
  const visit = (c) =>
    row(
      settlementLabel(read().state, c) + " · " + c.stage,
      fmt(c.n) + " people · " + c.leader,
      "go" + c.tile,
    );
  const events = (items) =>
    items
      .map((e) => row("Year " + e.year + " · " + e.kind, e.text, "go" + e.tile))
      .join("");
  const rises = () => read().state.cities.filter((c) => c.n);
  let timer,
    request = 0;
  function theme(key) {
    layer(key);
    $("theme").textContent = key + "  ▾";
    $("legend").innerHTML =
      layers[key][0] +
      (["Political", "Terrain", "Transport", "Religion", "Culture"].includes(
        key,
      )
        ? ""
        : "<i></i>");
  }
  function map() {
    panel(
      "Map studio",
      "<h2>Map layers</h2><p>Choose a measure to color each territory. Select any city for its details.</p>" +
        list(...Object.keys(layers).map((k) => action(k, "map-" + k))) +
        "<h3>Display</h3>" +
        list(
          action("Day / night", "lighting"),
          action("Weather", "weather"),
          action("Routes", "paths"),
          action("Replay history", "past"),
        ),
      "map",
    );
  }
  function people() {
    const { detail: d } = read(),
      p = d.society;
    if (!p) return;
    const l = p.leader;
    panel(
      "Government",
      "<h2>" +
        l.name +
        "</h2><p>" +
        p.regime +
        " · " +
        l.party +
        "<br>In office since year " +
        l.since +
        " · " +
        p.state +
        "</p>" +
        grid([
          ["Trust", percent(p.trust)],
          ["Corruption", percent(p.graft)],
          ["Public strain", percent(p.strain)],
          ["Grievance", percent(p.grievance)],
        ]) +
        (d.court
          ? list(
              action("Dynasty & rivals", "court"),
              action("Local history", "local"),
            )
          : "") +
        "<h3>Character</h3>" +
        labels
          .map(
            (key, i) =>
              '<div class="meter">' +
              key +
              '<progress value="' +
              l.traits[i] +
              '" max="1"></progress>' +
              percent(l.traits[i]) +
              "</div>",
          )
          .join("") +
        "<h3>Faith</h3><p>" +
        p.creed +
        (p.sacred ? " · Sacred site" : "") +
        "<br>Divine legacy " +
        percent(p.devotion) +
        " · " +
        (p.intervention || "No interventions") +
        "</p>" +
        "<h3>House of " +
        l.house +
        "</h3><p>Founder · " +
        p.founder +
        "<br>Parent · " +
        (l.parent || "No recorded successor link") +
        "<br>Rival · " +
        (l.rival || "None") +
        "<br>" +
        l.memories.join("<br>") +
        "</p>" +
        p.former
          .map((f) =>
            row(
              "Year " + f.since + " · " + f.party,
              f.name +
                (f.parent ? "<br>Child of " + f.parent : "") +
                "<br>" +
                f.memories.join(" · "),
              "find-" + f.name,
            ),
          )
          .join("") +
        list(
          action("House records", "find-" + l.house),
          action("Local events", "local"),
        ),
      "people",
    );
  }
  function economy() {
    const { detail: d, selected, state } = read(),
      p = d.society;
    if (!p) return;
    const i = state.cities.findIndex((c) => c.n && c.tile === selected);
    panel(
      "Supply chain",
      "<h2>" +
        state.cities[i].name +
        "</h2><p>" +
        p.sponsor +
        " merchants · " +
        p.state +
        "<br>" +
        (p.shortfall || "Food needs met") +
        "</p>" +
        grid([
          ["Treasury", dec(p.treasury)],
          ["Debt", dec(p.debt)],
          ["Tariff", percent(p.toll)],
          ["Transport", percent(p.infrastructure)],
          ["Ore left", dec(p.deposits)],
          ["Trade earnings", dec(p.spoils)],
        ]) +
        list(
          action("Supply chains", "industry"),
          action("Daily life", "residents"),
        ) +
        "<h3>Reconstruction</h3><p>" +
        percent(state.cities[i].damage) +
        " damage. Fund repairs for up to 25 years using local timber and treasury funds. A new mandate replaces this one.</p>" +
        (p.mandate === "Reconstruction"
          ? "Repairs authorized until year " + p.until
          : action("Fund repairs", "cmdReconstruction")) +
        "<h3>Production ledger</h3><p>Annual cargo units. Expand any resource to trace deliveries.</p>" +
        goods
          .map(
            (g, k) =>
              "<details><summary>" +
              g +
              " · " +
              dec(p.reserve[k]) +
              " stored</summary>" +
              grid([
                ["Made", dec(p.made[k])],
                ["Used", dec(p.consumed[k])],
                ["Imports", dec(p.imports[k])],
                ["Exports", dec(p.exports[k])],
                ["Price index", dec(p.prices[k])],
                ["Waste and spoilage", dec(d.life.town.discarded[k])],
              ]) +
              (k === 5
                ? "<p>Ore and timber → foundry → equipment and launch sites</p>"
                : "") +
              d.life.arrivals
                .filter((r) => r.cargo[k])
                .map((r) => {
                  const b = state.cities[i === r.a ? r.b : r.a],
                    v = r.cargo[k] * (r.a === i ? 1 : -1);
                  return row(
                    (v > 0 ? "To " : "From ") +
                      b.name +
                      " · " +
                      (r.sea ? "Sea" : "Land"),
                    dec(Math.abs(v)) + " " + g,
                    "go" + b.tile,
                  );
                })
                .join("") +
              "</details>",
          )
          .join("") +
        "<h3>Defence & aftermath</h3><p>" +
        p.brigade +
        " · " +
        p.order +
        "<br>" +
        fmt(p.veterans) +
        " returning soldiers · " +
        fmt(p.displaced) +
        " displaced<br>" +
        p.lastwar +
        "</p>" +
        list(action("Jobs", "services"), action("War room", "wars")),
      "economy",
    );
  }
  function civic(p) {
    if (!p) return "";
    return (
      "<h3>Public institutions</h3>" +
      extras
        .map((x, k) =>
          p.work[k]
            ? row(
                x + " · " + fmt(p.work[k]) + " workers",
                "Opened " +
                  Math.max(0, p.opened[k + 8] - 1) +
                  " · " +
                  [
                    "Research",
                    "Religious influence",
                    "Public order",
                    "Tax collection",
                    "Training",
                    "Fleet support",
                    "Orbital missions",
                  ][k],
                "find-" + x,
              )
            : "",
        )
        .join("") +
      "<p>Infrastructure " +
      percent(p.infrastructure) +
      " · Merchant house " +
      p.sponsor +
      "</p>"
    );
  }
  function legacy() {
    const { state: s } = read();
    panel(
      "Divine legacy",
      "<h2>Your influence</h2>" +
        grid([
          ["Reverent", rises().filter((c) => c.devotion > 0.1).length],
          ["Fearful", rises().filter((c) => c.devotion < -0.1).length],
          ["Sacred places", rises().filter((c) => c.sacred).length],
          ["Faiths", new Set(rises().map((c) => c.creed)).size],
        ]) +
        "<h3>Pause automatically</h3><p>Stop at the first occurrence of a milestone, or when no humans remain.</p>" +
        list(
          ...[
            "War",
            "Civil war",
            "Conspiracy",
            "Assassination",
            "Cultural revolution",
            "Encirclement",
            "Conquest",
            "Nuclear strike",
            "Extinction",
            "Last survivor",
            "Industrial revolution",
            "Automation",
            "Independence",
            "Space war",
            "Federation",
            "Coalition",
            "Betrayal",
            "League",
            "Cold war",
            "Colonial revolt",
            "Spaceflight",
            "Planetfall",
            "Colony lost",
            "Colony",
            "Expedition",
          ].map((k) =>
            action((s.policies.includes(k) ? "✓ " : "") + k, "pause-" + k),
          ),
        ) +
        "<h3>Milestones</h3><p>" +
        (s.alerts.join("<br>") || "Awaiting first discoveries") +
        "</p><h3>Interventions by region</h3>" +
        Object.entries(s.wonders)
          .map(([id, v]) => row("Region " + id, v, "go" + id))
          .join(""),
      "legacy",
    );
  }
  function library(q = "") {
    panel(
      "Encyclopedia",
      '<h2>World records</h2><input id="search" placeholder="Town, country, person or event"><div id="matches"></div>',
      "library",
    );
    const input = $("search");
    input.value = q;
    input.oninput = async () => {
      const term = input.value.toLowerCase().trim(),
        snap = read().state;
      const matches = snap.cities.filter((c) =>
        [
          c.name,
          countryName(snap, c.nation),
          c.leader,
          c.creed,
          c.house,
          c.stage,
          c.state,
          c.regime,
        ].some((x) => x?.toLowerCase().includes(term)),
      );
      const data = await get(
        "search?year=" + snap.year + "&q=" + encodeURIComponent(term),
      );
      if (input !== $("search") || term !== input.value.toLowerCase().trim())
        return;
      $("matches").innerHTML =
        "<h3>Places & people · " +
        matches.length +
        "</h3>" +
        matches.slice(0, 10).map(visit).join("") +
        "<h3>Chronicle · latest 100</h3>" +
        events(data);
    };
    input.oninput();
    input.focus();
  }
  async function past() {
    const data = await get("timeline"),
      ys = data.years,
      { state: s } = read();
    const latest = ys.length - 1;
    if (latest < 0) return notify("No saved frames yet");
    panel(
      "Historical atlas",
      '<h2>World history</h2><p>Five-year intervals and bookmarks. The live clock runs independently.</p><div id="period"></div><input type="range" min="0" max="' +
        latest +
        '" value="' +
        latest +
        '" id="scrub">' +
        list(
          action("Documentaries", "doc-home"),
          action("Highlights", "doc-world"),
          action("Play / stop", "movie"),
          action("Back to live", "return"),
          action("Bookmark now", "mark"),
          action("Map layers", "themes"),
        ) +
        "<h3>Bookmarks</h3>" +
        ys
          .flatMap(([y, n, m], i) =>
            m
              ? [
                  row(
                    "Year " + y,
                    (data.firsts
                      .filter((f) => f[1] === y)
                      .map((f) => f[0])
                      .join(" · ") || "Bookmark") +
                      " · " +
                      fmt(n) +
                      " people",
                    "jump-" + i,
                  ),
                ]
              : [],
          )
          .join("") +
        "<h3>Recorded campaigns</h3>" +
        data.wars
          .map(([y, a, b, end]) =>
            row(
              "Years " + y + " – " + end,
              read().live.cities[a].name + " × " + read().live.cities[b].name,
              "film-" + [y, a, b].join("-"),
            ),
          )
          .join(""),
      "past",
    );
    const scrub = $("scrub");
    scrub.oninput = async () => {
      const [year, n] = ys[+scrub.value],
        seq = ++request;
      const frame = await get("timeline?year=" + year);
      if (seq !== request || scrub !== $("scrub")) return;
      $("period").textContent = "Year " + year + " · " + fmt(n) + " people";
      paint(frame);
    };
    $("period").textContent = "Choose a year to enter replay";
  }
  async function film(parts) {
    clearInterval(timer);
    const [start, a, b] = parts;
    const frames = await get("timeline?start=" + start + "&a=" + a + "&b=" + b);
    const s = await get("timeline?year=" + start);
    if (!frames.length || !s) return;
    const all = read().live.cities;
    while (s.cities.length <= Math.max(a, b))
      s.cities.push({ ...all[s.cities.length], n: 0 });
    s.wars = frames.slice(0, 1);
    s.year = frames[0].year ?? +start;
    paint(s);
    watch(+a, true);
    const id = setInterval(() => {
      if (read().mode !== "battle" || !read().history || frames.length < 2) {
        clearInterval(id);
        return;
      }
      frames.shift();
      s.wars = frames.slice(0, 1);
      s.year = frames[0].year ?? s.year + 1;
      paint(s);
      watch(+a, false);
    }, 1050);
  }
  function news() {
    const s = read().state,
      urgent = rises()
        .filter((c) => c.food < 0.85 || c.strain > 0.36)
        .sort((a, b) => a.food - b.food);
    return (
      "<h3>World briefing</h3>" +
      grid([
        ["Population", fmt(s.pop)],
        ["At war", s.wars.length + " campaigns"],
        [
          "Food at risk",
          fmt(urgent.filter((c) => c.food < 0.85).reduce((n, c) => n + c.n, 0)),
        ],
        [
          "Displaced this year",
          fmt(rises().reduce((n, c) => n + Math.max(0, c.migration), 0)),
        ],
      ]) +
      s.wars
        .slice(0, 3)
        .map((w) =>
          row(
            w.cause,
            campaignCountries(s, w).join(" × ") +
              " · " +
              fmt(w.losses[0] + w.losses[1]) +
              " lost",
            "war" + w.sides[0],
          ),
        )
        .join("") +
      (urgent.length
        ? "<h3>Under pressure</h3>" + urgent.slice(0, 3).map(visit).join("")
        : "") +
      "<h3>People to watch</h3>" +
      rises()
        .sort((a, b) => b.advances - a.advances || b.trade - a.trade)
        .slice(0, 2)
        .map((c) =>
          row(
            c.leader,
            c.name + " · " + c.advances + " discoveries · " + c.regime,
            "go" + c.tile,
          ),
        )
        .join("") +
      "<h3>Recent events</h3>"
    );
  }
  function handle(a) {
    if (a.startsWith("map-")) theme(a.slice(4));
    if (a.startsWith("find-")) library(a.slice(5));
    if (a.startsWith("pause-")) send("Pause at " + a.slice(6));
    if (a.startsWith("jump-")) {
      $("scrub").value = a.slice(5);
      $("scrub").oninput();
    }
    if (a.startsWith("film-")) film(a.slice(5).split("-").map(Number));
    if (a === "past") past();
    if (a === "people") people();
    if (a === "economy") economy();
    if (a === "legacy") legacy();
    if (a === "themes") map();

    if (a === "return") {
      ++request;
      clearInterval(timer);
      timer = null;
      restore();
    }
    if (a === "mark") send("Bookmark").then(past);
    if (a === "movie") {
      if (timer) {
        clearInterval(timer);
        timer = null;
        return;
      }
      const el = $("scrub");
      if (+el.value >= +el.max) el.value = 0;
      el.oninput();
      timer = setInterval(() => {
        if (!$("scrub") || +el.value >= +el.max) {
          clearInterval(timer);
          timer = null;
          return;
        }
        el.value = +el.value + 1;
        el.oninput();
      }, 1100);
    }
  }
  $("theme").onclick = map;
  $("past").onclick = past;
  $("library").onclick = () => library();
  $("legacy").onclick = legacy;
  $("return").onclick = () => handle("return");

  return { handle, civic, news, legacy, theme, people, economy };
}
