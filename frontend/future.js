import { solarView } from "./system-view.js";
const pct = (n) => Math.round(n * 100) + "%";
const benefits = [
  "Crop yields and protection from disasters",
  "Production and steel recovery",
  "Automation and research speed",
  "Lower emissions and less habitat wear",
  "Cheaper launches and deep space freight",
];
const signature = [
  "24% extra crop output",
  "18 points of production efficiency",
  "18 points of discovery speed",
  "45% lower maintenance costs",
  "Lower off-world maintenance",
];
export function decodeSpace(s) {
  const a = s.space || {},
    towns = Object.values(s.cities);
  const posts = (a.settlements || []).map(
    ([
      home,
      dest,
      n,
      year,
      lost,
      health,
      food,
      parts,
      output,
      demand,
      returned,
      isolated,
      capacity,
      deaths,
    ]) => ({
      home,
      dest,
      n,
      year,
      lost,
      health,
      food: food / 100,
      parts: parts / 100,
      output: output / 100,
      demand: demand / 100,
      returned: returned / 100,
      isolated,
      capacity,
      deaths,
    }),
  );
  const flights = (a.flights || []).map(
    ([home, dest, sent, due, crew, food, parts]) => ({
      home,
      dest,
      sent,
      due,
      crew,
      food: food / 100,
      parts: parts / 100,
    }),
  );
  return {
    posts,
    flights,
    names: a.destinations || ["Low orbit", "Moon", "Mars", "Asteroid belt"],
    population: a.people || 0,
    year: s.year,
    launches: s.launches ?? towns.reduce((n, c) => n + (c.orbit || 0), 0),
    probes: s.probes ?? towns.reduce((n, c) => n + (c.probes || 0), 0),
  };
}
export function future({
  read,
  action,
  row,
  grid,
  panel,
  renderer,
  world,
  send,
  notify,
  fmt,
  $,
}) {
  let view,
    preview,
    dest = -1,
    home = -1,
    request = 0;
  const pair = (...a) => '<div class="grid">' + a.join("") + "</div>";
  function research() {
    const { detail: d, state, history } = read();
    if (history || !d?.lab) return;
    const { paths, program: l, boost, city, openness, launch } = d.lab,
      y = state.year,
      c = state.cities[city],
      k = l.focus;
    const partner = l.last_exchange;
    const focus =
      l.priority_until > y + 1
        ? "Directed through " + (l.priority_until - 1)
        : "Local priority";
    const policy =
      l.sharing_until > y
        ? (l.sharing > 0 ? "Open" : "Sealed") +
          " through " +
          (l.sharing_until - 1)
        : "Local rules";
    const track = (t, i) => {
      const level = l.levels[i],
        current = t.projects[level],
        chosen = k === i;
      return (
        '<div class="program ' +
        (chosen ? "lead" : "") +
        '"><small>' +
        t.name +
        " · " +
        level +
        "/4</small><strong>" +
        (current || "Complete") +
        "</strong>" +
        '<div class="gauge"><i style="background:#75dbd2;width:' +
        pct(current ? l.effort[i] : 1) +
        '"></i></div>' +
        (current
          ? t.needs
            ? "Requires " + t.needs
            : pct(l.effort[i]) + " researched"
          : "All projects adopted") +
        "<details><summary>Projects & effects</summary><p>" +
        benefits[i] +
        "</p>" +
        t.projects
          .map(
            (n, j) =>
              "<div>" +
              (j < level ? "✓ " : j === level ? "→ " : "· ") +
              n +
              "</div>",
          )
          .join("") +
        "</details>" +
        action(
          chosen && l.priority_until > y + 1
            ? "Renew priority"
            : "Prioritize " + t.name,
          "cmdResearch " + t.name,
        ) +
        "</div>"
      );
    };
    panel(
      "Research / " + c.name,
      "<h2>" +
        paths[k].name +
        "</h2><small>" +
        focus +
        "</small><p>" +
        d.society.leader.name +
        " · " +
        fmt(c.advances) +
        " discoveries</p>" +
        grid([
          ["Discovery rate", pct(boost)],
          ["Sharing", pct(openness)],
          ["Automated tasks", pct(l.automation)],
          ["AI laboratories", l.ai ? "Active" : "Offline"],
        ]) +
        (l.signature != null
          ? "<h3>School of " +
            paths[l.signature].name +
            "</h3><p>" +
            signature[l.signature] +
            "</p>"
          : "<p>The first field to finish three projects earns a permanent specialty.</p>") +
        pair(
          action("Research policy", "policy"),
          action("Space program", "space"),
        ) +
        "<h3>Applied research</h3><p>Set a priority for 100 years. Local leaders choose again when it expires. Basic discoveries unlock projects.</p>" +
        [k, ...paths.map((_, i) => i).filter((i) => i !== k)]
          .map((i) => track(paths[i], i))
          .join("") +
        '<section id="policy"><h3>Knowledge exchange</h3><p>' +
        policy +
        " · " +
        pct(openness) +
        " openness. Sharing rules last 100 years." +
        (partner
          ? "<br>Year " +
            partner[0] +
            " · " +
            state.cities[partner[1]].name +
            " shared " +
            paths[partner[2]].name +
            " research."
          : "") +
        "</p>" +
        pair(
          action("Open science", "cmdOpen science"),
          action("Seal research", "cmdSeal research"),
          action("Local priorities", "cmdLocal priorities"),
          action("Eureka", "cmdEureka"),
        ) +
        "<h3>Industrial transition</h3><p>" +
        pct(l.disruption) +
        " of industrial workers need training. " +
        fmt(l.retrained) +
        " retrained this year. " +
        (l.retrain_until > y
          ? "Support through " + (l.retrain_until - 1) + "."
          : "Training support lasts 50 years.") +
        "</p>" +
        pair(
          action("Retrain workers", "cmdRetrain workers"),
          action("Supply ledger", "economy"),
        ) +
        "<h3>Launch site</h3><p>" +
        launch +
        " · " +
        l.hangar.toFixed(1) +
        " steel stored<br>" +
        fmt(c.work[6]) +
        " staff · " +
        fmt(c.orbit) +
        " satellite launches · " +
        fmt(c.colonies) +
        " inhabited sites</p>" +
        pair(
          ...[2, 14]
            .filter((t) => (t === 2 ? c.buildings[2] : c.work[6]))
            .map((t) =>
              action(
                t === 2 ? "Visit industry" : "Visit spaceport",
                "show-" + t,
              ),
            ),
        ) +
        "<h3>Known technology</h3><p>" +
        (d.city.tech.join(" · ") || "No discoveries yet") +
        "</p></section>",
      "research",
    );
  }
  function close() {
    ++request;
    view?.dispose();
    view = null;
    preview = null;
    document.body.classList.remove("solar", "expedition");
  }
  function open(sample = null) {
    close();
    preview = sample;
    dest = -1;
    home = -1;
    view = solarView(renderer, world(), choose);
    document.body.classList.add("solar");
    document.body.classList.toggle("expedition", !!sample);
    redraw();
  }
  function choose(d, i = -1) {
    dest = d;
    home = i;
    redraw();
    $("drawer").scrollTop = 0;
  }
  function redraw() {
    if (!view) return;
    const { history, state } = read(),
      s = preview || state;
    const data = decodeSpace(s),
      name = (i) => s.cities[i]?.name || "Unknown";
    const { posts, flights, names } = data,
      active = posts.filter((p) => p.n),
      chosen = posts.find((p) => p.dest === dest && p.home === home);
    view.update(data, chosen, dest);
    const title =
      (preview ? "Sample" : history ? "Archive" : "Orbit") +
      " · Year " +
      s.year;
    let html = "";
    if (dest < 0) {
      html =
        "<h2>Beyond Earth</h2>" +
        grid([
          ["Off Earth", fmt(data.population)],
          ["In transit", fmt(flights.reduce((a, f) => a + f.crew, 0))],
          ["Satellite launches", fmt(data.launches)],
          ["Probes", fmt(data.probes)],
        ]) +
        "<p>" +
        (preview
          ? "A separate simulation at year " +
            s.year +
            ". Exploration is read-only."
          : !s.space
            ? "This archive predates colony records."
            : !posts.length
              ? "No settlements off Earth yet. Inspect the requirements at each destination."
              : "Select a destination to visit its settlements.") +
        "</p>" +
        action(
          preview ? "Exit sample" : "Explore sample colonies",
          preview ? "space" : "expedition",
        ) +
        (!preview ? action("Colony politics", "col-open") : "") +
        "<h3>Destinations</h3>" +
        names
          .map((n, d) =>
            row(
              n,
              fmt(active.filter((p) => p.dest === d).length) +
                " settlements · " +
                fmt(
                  active
                    .filter((p) => p.dest === d)
                    .reduce((a, p) => a + p.n, 0),
                ) +
                " people",
              "dest-" + d,
            ),
          )
          .join("") +
        (!preview
          ? pair(
              action("Globe layer", "map-Space"),
              action("Settlements", "places"),
            )
          : "");
    } else if (chosen) {
      const p = chosen,
        c = s.cities[p.home];
      html =
        "<h2>" +
        name(p.home) +
        " · " +
        names[dest] +
        "</h2>" +
        pair(
          action("All sites", "dest-" + dest),
          action("System map", "dest--1"),
        ) +
        (!preview && p.n
          ? action("Colony politics", "col-open-" + (p.home * 4 + p.dest))
          : "") +
        "<p>Founded " +
        p.year +
        " · " +
        (p.n
          ? p.isolated
            ? "Supply line cut"
            : "Connected to " + c.name
          : "Lost in " + p.lost) +
        "</p>" +
        grid([
          ["Residents", fmt(p.n) + " / " + fmt(p.capacity)],
          ["Condition", p.health + "%"],
          ["Food", p.food.toFixed(2)],
          ["Parts", p.parts.toFixed(2)],
          ["Food per year", p.output.toFixed(2)],
          ["Annual needs", p.demand.toFixed(2)],
        ]) +
        "<h3>" +
        (p.n
          ? p.output >= p.demand
            ? "Food surplus"
            : "Food deficit"
          : "Abandoned") +
        "</h3><p>" +
        p.returned.toFixed(2) +
        " steel returned this year. " +
        fmt(p.deaths) +
        " deaths since founding.</p>" +
        (!preview
          ? pair(
              action("Home city", "go" + c.tile),
              ...(!history && p.n && c.n
                ? [action("Prioritize aid", "aid-" + p.home)]
                : []),
            )
          : "") +
        "<p>Drag to rotate and scroll to zoom. The model reflects population and destination." +
        (preview || history
          ? ""
          : " Aid prioritizes food and parts for all this city's colonies for 20 years.") +
        "</p>";
    } else {
      const list = posts
        .filter((p) => p.dest === dest)
        .sort((a, b) => b.n - a.n);
      html =
        "<h2>" +
        names[dest] +
        "</h2>" +
        action("System map", "dest--1") +
        "<p>" +
        [
          "Orbital habitats need the matching discovery, a satellite, launch staff, food, steel, funding and at least 2,049 residents.",
          "The orbital settlement must have 70 people and at least 65% condition.",
          "A healthy lunar base, deep space exploration and a survey probe unlock Mars.",
          "A healthy Martian base, autonomous industry and deep space freighters unlock belt mining.",
        ][dest] +
        " Voyages take " +
        ["one year", "two years", "four years", "six years"][dest] +
        ".</p>" +
        (list.length
          ? "<h3>Choose a settlement</h3>" +
            list
              .map((p) =>
                row(
                  name(p.home) + " · Year " + p.year,
                  p.n
                    ? fmt(p.n) +
                        " people · " +
                        p.health +
                        "% condition" +
                        (p.isolated ? " · Isolated" : "")
                    : "Lost in " + p.lost,
                  "post-" + p.home,
                ),
              )
              .join("")
          : "<p>No recorded settlements</p>");
    }
    const traffic = flights.filter(
      (f) => (dest < 0 || dest === f.dest) && (home < 0 || home === f.home),
    );
    if (traffic.length)
      html +=
        "<h3>Flights in progress</h3>" +
        traffic
          .map((f) =>
            row(
              name(f.home) + " → " + names[f.dest] + " · Due " + f.due,
              fmt(f.crew) +
                " settlers · " +
                f.food.toFixed(1) +
                " food · " +
                f.parts.toFixed(1) +
                " parts",
              "dest-" + f.dest,
            ),
          )
          .join("");
    if (preview && dest >= 0) html += action("Exit sample", "space");
    panel(title, html, "space");
  }
  function handle(a) {
    if (a === "research") research();
    if (a === "policy") $("policy")?.scrollIntoView({ block: "start" });
    if (a === "space") open();
    if (a === "expedition") {
      const stamp = ++request;
      fetch("/expedition.json")
        .then((r) => r.json())
        .then((s) => {
          if (view && stamp === request) open(s);
        })
        .catch(() => notify("Sample unavailable"));
    }
    if (!view) return;
    if (a.startsWith("dest-")) choose(+a.slice(5));
    if (a.startsWith("post-")) choose(dest, +a.slice(5));
    if (a.startsWith("aid-") && !preview && !read().history)
      send("Resupply", read().state.cities[home].tile);
  }
  $("space").onclick = () => open();
  return {
    research,
    redraw,
    handle,
    close,
    get view() {
      return view;
    },
  };
}
