import { siteNames } from "./industry.js";
import { wards, goods } from "./streets.js";
const pct = (n) => Math.round(n * 100) + "%",
  dec = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
function bar(n, color = "#7ee0bc") {
  return (
    '<div class="gauge"><i style="background:' +
    color +
    ";width:" +
    pct(Math.max(0, Math.min(1, n))) +
    '"></i></div>'
  );
}
function chart(rows) {
  if (rows.length < 2) return "<p>Price history starts after two years.</p>";
  const points = rows.map((r) => r[0]),
    low = Math.min(...points),
    high = Math.max(...points);
  const xy = points
    .map((n, i) =>
      [
        (i / (points.length - 1)) * 300,
        56 - (50 * (n - low)) / Math.max(0.001, high - low),
      ].join(","),
    )
    .join(" ");
  return (
    '<svg class="trend" viewBox="0 0 300 60" role="img" aria-label="Local price history"><polyline points="' +
    xy +
    '" fill="none" stroke="#75dabd" stroke-width="2"/></svg><small>Last ' +
    rows.length +
    " years · " +
    dec(low) +
    " to " +
    dec(high) +
    "</small>"
  );
}
export function observatory({ panel, action, grid, row, read, go, fmt }) {
  let who = null;
  const buttons = (...items) =>
    '<div class="grid">' + items.join("") + "</div>";
  function residents() {
    const { town, c, d } = read(),
      day = town?.userData.day;
    if (!day) return;
    const m = d.life.town;
    panel(
      "Daily life",
      "<h2>" +
        c.name +
        "</h2>" +
        grid([
          ["Transit riders", fmt(m.passengers)],
          ["Congestion", pct(m.congestion)],
          ["New buildings", fmt(m.added.reduce((a, b) => a + b))],
          ["Vacant sites", fmt(m.vacated.reduce((a, b) => a + b))],
        ]) +
        "<p>" +
        fmt(m.restored) +
        " sites redeveloped this year. Income is relative to local prices.</p>" +
        buttons(
          action("Fund transit", "cmdTransit network"),
          action("Street view", "visit"),
          action("Supply chains", "industry"),
          action("Food web", "ecology"),
        ) +
        (m.transit > read().s.year
          ? "<p>Transit funded through year " + (m.transit - 1) + "</p>"
          : "") +
        "<h3>Neighborhoods</h3>" +
        wards
          .map((w, i) =>
            row(
              w + " · Income " + dec(m.incomes[i]),
              pct(m.access[i]) + " access to services",
              "ward-" + i,
            ),
          )
          .join("") +
        "<h3>Follow a resident</h3><p>" +
        (read().s.tier
          ? "Representative residents from population groups."
          : "Individual residents.") +
        " The daily clock is a visual preview and does not advance the year.</p>" +
        day.list
          .map((r, i) =>
            row(
              r.job + " · " + wards[r.ward],
              r.name +
                " · " +
                (r.home === null ? "Unhoused" : "Home " + (r.home + 1)),
              "resident-" + i,
            ),
          )
          .join(""),
      "residents",
    );
  }
  function follow(index) {
    const { town, c, s } = read(),
      day = town.userData.day;
    const r = day.list[index];
    if (!r) return residents();
    who = [r.id, r.member];
    day.follow = index;
    go(r.house, 0.000046);
    panel(
      "Daily life / " + c.name,
      "<h2>" +
        r.name +
        "</h2><small>" +
        r.job +
        " · " +
        wards[r.ward] +
        "</small>" +
        '<div class="street-clock" id="street-clock">Following resident</div>' +
        buttons(
          action("07:30 · Travel", "hour-7.5"),
          action("11:00 · Day", "hour-11"),
          action("16:30 · Market", "hour-16.5"),
          action("19:00 · Leisure", "hour-19"),
          action("22:00 · Home", "hour-22"),
          action("Run day", "hour-auto"),
        ) +
        "<p>Preview a day without changing world time. The mint ring follows the selected resident.</p>" +
        grid([
          ["Home", r.home === null ? "Unhoused" : "No. " + (r.home + 1)],
          ["Income index", dec(r.income)],
          ["Commute", r.transit ? "Transit" : "On foot"],
          [s.tier ? "Group formed" : "Born", "Year " + r.born],
        ]) +
        (!s.tier
          ? action("Personal record & family", "doc-person-" + r.id)
          : "") +
        "<h3>Routine</h3><p>" +
        (r.student ? "Morning classes" : r.job) +
        " · " +
        (r.stops[2].k === 6 ? "Market" : "Food collection") +
        " · Community time · Home</p>" +
        (s.tier
          ? "<p>Representative member of population group " + r.id + ".</p>"
          : "") +
        buttons(
          action(
            "Next resident",
            "resident-" + ((index + 1) % day.list.length),
          ),
          action("All residents", "residents"),
          action("Adaptations", "ecology"),
          action("District view", "visit"),
        ),
      "follow",
    );
  }
  function ecology() {
    const { d, c, s } = read(),
      eco = d.ecosystem;
    if (!eco) return;
    const web = eco.populations,
      genes = c?.traits;
    panel(
      "Natural history",
      "<h2>" +
        (c?.name || d.zone) +
        "</h2><small>Food web · Year " +
        eco.last +
        "</small>" +
        '<div class="foodweb">' +
        web
          .map(
            (sp, i) =>
              "<div><small>" +
              ["Canopy", "Forage", "Prey", "Predator"][i] +
              "</small><strong>" +
              sp.name +
              "</strong>" +
              bar(
                sp.biomass,
                i < 2 ? "#a7d67b" : i === 2 ? "#6ac7ed" : "#f8aa7f",
              ) +
              "<span>" +
              (sp.biomass ? pct(sp.biomass) + " biomass" : "Locally extinct") +
              "</span></div>",
          )
          .join("") +
        "</div>" +
        "<p>Plants support prey, which feed predators. Harvesting and climate affect recovery. Surviving neighbors can repopulate a region.</p>" +
        grid([
          ["Local losses", fmt(eco.extinctions)],
          ["Returns", fmt(eco.recoveries)],
        ]) +
        (eco.protected > s.year
          ? "<p>Protected until year " + eco.protected + "</p>"
          : "<p>Reserves reduce logging and fishing for 100 years.</p>") +
        buttons(
          action("Observe wildlife", "site-wild"),
          action("Create reserve", "cmdNature reserve"),
          action("Rewild", "cmdRewild"),
          action("Local events", "local"),
        ) +
        "<h3>Local varieties</h3>" +
        web
          .map(
            (sp) =>
              "<p>" +
              sp.name +
              " · " +
              sp.id +
              "." +
              sp.branch +
              "<br>Established " +
              sp.since +
              " · Climate preference " +
              pct(sp.niche) +
              "</p>",
          )
          .join("") +
        (genes
          ? "<h3>Human adaptation</h3><p>One local population group. Body proportions reflect adaptation in street view.</p>" +
            [
              "Breath control",
              "Swimming",
              "Salinity tolerance",
              "Metabolic efficiency",
              "Endurance",
              "Heat tolerance",
              "Altitude tolerance",
              "Cold tolerance",
              "Climbing",
            ]
              .map(
                (name, i) =>
                  '<div class="trait">' +
                  name +
                  "<b>" +
                  pct(genes[i]) +
                  "</b></div>" +
                  bar(genes[i]),
              )
              .join("") +
            action("Residents", "residents")
          : ""),
      "ecology",
    );
  }
  function industry() {
    const { s, c, d, town } = read(),
      life = d.life,
      m = life.town,
      p = d.society,
      sites = town.userData.sites;
    const manifests = (ships, delivered) =>
      ships
        .map((ship) => {
          const other = s.cities[ship.a === life.index ? ship.b : ship.a];
          const flow = ship.cargo
            .map((v, i) =>
              v
                ? (v > 0 === (life.index === ship.a) ? "↗ " : "↙ ") +
                  goods[i] +
                  " " +
                  dec(Math.abs(v))
                : "",
            )
            .filter(Boolean);
          return row(
            other.name +
              " · " +
              (ship.sea ? "Sea" : "Land") +
              " · " +
              (delivered ? "Arrived " : "Due ") +
              ship.due +
              (ship.pact ? " · Pact" : "") +
              (ship.raid ? " · Raided" : ""),
            flow.join(" · "),
            "go" + other.tile,
          );
        })
        .join("");
    const catalog = {
      ...siteNames,
      ore: m.depleted ? "Exhausted mine" : "Ore mine",
    };
    panel(
      "Commerce",
      "<h2>" +
        c.name +
        "</h2><small>" +
        (m.crash_until > s.year
          ? "Credit crash until " + m.crash_until
          : "Local markets") +
        "</small>" +
        chart(m.history) +
        grid([
          ["Price index", dec(m.cpi)],
          ["Annual inflation", pct(m.inflation)],
          ["Timber", dec(m.logging)],
          ["Catch", dec(m.catch)],
        ]) +
        "<h3>Production sites</h3>" +
        buttons(
          ...Object.keys(sites).map((k) => action(catalog[k], "site-" + k)),
        ) +
        "<p>" +
        dec(m.extracted) +
        " ore extracted · " +
        dec(p.deposits) +
        " seam reserves<br>" +
        dec(p.made[5]) +
        " ore + " +
        dec(p.made[5] * 0.5) +
        " timber → " +
        dec(p.made[5]) +
        " steel</p>" +
        buttons(
          action("Supply ledger", "economy"),
          action("Residents", "residents"),
          action("Free trade", "cmdFree trade"),
          action("Food web", "ecology"),
        ) +
        "<p>" +
        (m.pact_until > s.year
          ? "Duty-free through year " + (m.pact_until - 1)
          : "Free trade lifts tariffs for 50 years on open routes.") +
        "</p>" +
        "<h3>Merchant houses</h3>" +
        m.firms
          .map(
            (f, i) =>
              "<p>" +
              f.name +
              " · " +
              ["Exchange", "Food", "Logistics"][i] +
              " · " +
              pct(f.share) +
              bar(f.share) +
              "Capital " +
              dec(f.capital) +
              " · Net " +
              dec(f.earnings) +
              " · Successions " +
              f.heirs +
              "</p>",
          )
          .join("") +
        "<h3>Import dependence</h3>" +
        goods
          .map(
            (g, i) =>
              '<div class="trait">' +
              g +
              "<b>" +
              pct(m.dependence[i]) +
              "</b></div>" +
              bar(m.dependence[i], "#edb675"),
          )
          .join("") +
        "<h3>In transit</h3><p>↗ Outbound · ↙ Inbound · Cargo after losses</p>" +
        (manifests(life.transit, false) || "<p>No shipments underway.</p>") +
        "<h3>Arrived this year</h3>" +
        (manifests(life.arrivals, true) || "<p>No arrivals.</p>"),
      "industry",
    );
  }
  let currentSite;
  function inspectSite(key) {
    const { town, c, d } = read(),
      p = d.society,
      m = d.life.town;
    const site = town.userData.sites[key];
    if (!site) return industry();
    currentSite = key;
    const notes = {
      timber: [
        "The clearing borders local woodland. Felling reduces tree cover. Nature reserves slow harvesting.",
        ["Canopy", pct(d.tile.forest)],
        ["Timber cut", dec(m.logging)],
      ],
      fish: [
        "Boats bring fish to shore. Local prey, available crews, damage and fishing technology limit the catch. The pier shows a sample of the fleet.",
        ["Crewed boats", fmt(m.boats)],
        ["Catch", dec(m.catch)],
      ],
      salt: [
        "Shallow coastal ponds supply salt for local use and export.",
        ["Salt made", dec(p.made[3])],
        ["Stored", dec(p.reserve[3])],
      ],
      ore: [
        m.depleted
          ? "Local seams have run out. Foundries can still use ore in storage and deliveries."
          : "Rock outcrops mark the local deposits. Industry workers extract ore until the seam runs out.",
        ["Ore mined", dec(m.extracted)],
        ["Seam left", dec(p.deposits)],
      ],
      farm: [
        d.tile.river
          ? "Fields beside the river use irrigation channels."
          : "Fields and food stores support local consumption.",
        ["Land food", dec(Math.max(0, p.made[0] - m.catch))],
        ["Food workers", fmt(d.city.district.employed[4])],
      ],
      steel: [
        "Ore and timber feed local workshops. Steel supplies military equipment and launch sites.",
        ["Steel output", dec(p.made[5])],
        ["Ore imports", dec(p.imports[2])],
      ],
      storage: [
        "Warehouse crews limit spoilage and increase reserve capacity.",
        ["Stored", dec(p.reserve.reduce((a, b) => a + b))],
        ["Workers", fmt(d.city.district.employed[7])],
      ],
      market: [
        "Merchants compete for local contracts and distribute imported goods.",
        ["Merchants", fmt(d.city.district.employed[6])],
        ["Price index", dec(m.cpi)],
      ],
      shipyard: [
        "Shipwrights service the coastal fleet and support maritime campaigns.",
        ["Workers", fmt(p.work[5])],
        ["Crewed boats", fmt(m.boats)],
      ],
    };
    const [text, a, b] = notes[key];
    const worker = town.userData.day.list.find((r) => r.work === site);

    go(
      { ...site, z: site.z + (key === "fish" ? 1.7 : 0) },
      site.inside ? 0.000042 : key === "fish" ? 0.000089 : 0.000074,
    );
    panel(
      c.name + " / Industry",
      "<h2>" +
        (key === "ore" && m.depleted ? "Exhausted mine" : siteNames[key]) +
        "</h2><p>" +
        text +
        "</p>" +
        grid([a, b]) +
        (worker
          ? action(
              "Follow " + worker.name + " / " + worker.job,
              "resident-" + worker.index,
            )
          : "") +
        "<p>Annual output and staff are district totals.</p>" +
        buttons(
          action("Supply chains", "industry"),
          action("Ledger", "economy"),
          action("Food web", "ecology"),
          action("District view", "visit"),
        ) +
        "<h3>Other sites</h3>" +
        buttons(
          ...Object.keys(town.userData.sites)
            .filter((k) => k !== key)
            .map((k) =>
              action(
                k === "ore" && m.depleted ? "Exhausted mine" : siteNames[k],
                "site-" + k,
              ),
            ),
        ),
      "site",
    );
  }
  const pages = { residents, ecology, industry };
  function handle(a) {
    const { town, d, history } = read();
    if (history || !town || !d) return;
    if (Object.hasOwn(pages, a)) pages[a]();
    else if (a.startsWith("resident-")) follow(+a.slice(9));
    else if (a.startsWith("hour-"))
      town.userData.day.hold = a === "hour-auto" ? null : +a.slice(5);
    else if (a.startsWith("ward-")) {
      const i = +a.slice(5),
        m = d.life.town;
      const l = town.userData.lots.find(
        (l) => l.k === 0 && wardAtPoint(l) === i,
      );
      if (l) go(l, 0.000091);
      panel(
        "Neighborhood",
        "<h2>" +
          wards[i] +
          "</h2>" +
          grid([
            ["Income", dec(m.incomes[i])],
            ["Access", pct(m.access[i])],
          ]) +
          action("All districts", "residents") +
          town.userData.day.list
            .filter((r) => r.ward === i)
            .map((r) => row(r.job, r.name, "resident-" + r.index))
            .join(""),
        "ward",
      );
    } else if (a.startsWith("site-")) {
      const k = a.slice(5),
        site = k === "wild" ? town.userData.wild : town.userData.sites[k];
      if (k === "wild" && site) go(site, 0.000072, true);
      else if (site) inspectSite(k);
    }
  }
  function refresh(mode) {
    const { town, d } = read();
    if (!town || !d.life) return;
    if (Object.hasOwn(pages, mode)) pages[mode]();
    else if (mode === "follow")
      follow(
        town.userData.day.list.findIndex(
          (r) => r.id === who[0] && r.member === who[1],
        ),
      );
    else if (mode === "site") inspectSite(currentSite);
    else if (mode === "ward") residents();
  }
  return { handle, refresh };
}
function wardAtPoint(l) {
  return (l.x < 0 ? 2 : 0) + (l.z > 0 ? 1 : 0);
}
