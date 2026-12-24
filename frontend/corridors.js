import { countryName } from "./country.js";
const amount = (n) =>
  Number(n || 0).toLocaleString("en-US", {
    maximumFractionDigits: n && n < 1 ? 4 : 2,
  });
const percent = (n) => Math.round((n || 0) * 100) + "%";
const list = (rows, fallback) =>
  rows.length ? rows.join("") : "<p>" + fallback + "</p>";
const button = (cmd, to, title = cmd) =>
  '<button data-act="' +
  cmd +
  '"' +
  (to == null ? "" : ' data-to="' + to + '"') +
  ">" +
  title +
  "</button>";
const section = (title, content, open = false) =>
  "<details" +
  (open ? " open" : "") +
  "><summary>" +
  title +
  "</summary>" +
  content +
  "</details>";
const choice = (id, title, options) =>
  '<select id="' +
  id +
  '" aria-label="' +
  title +
  '">' +
  options
    .map(
      ([value, text]) => '<option value="' + value + '">' + text + "</option>",
    )
    .join("") +
  "</select>";

export function corridors(state, i) {
  const d = state.corridors,
    c = state.cities[i],
    t = d?.towns?.[i];
  if (!t || !c)
    return "<p>Infrastructure records are unavailable for this year.</p>";
  const country = (n) => countryName(state, n),
    town = (k) => state.cities[k]?.name || "Former settlement";
  const name = country(c.nation);
  const links = d.links.filter((l) => l.a === i || l.b === i);
  const linkNames = (l) =>
    [
      l.rail ? "Railway" : l.road ? "Road" : "",
      l.bridge && "Bridge",
      l.port && "Shipping lane",
      l.canal && "Canal",
      l.grid && "Grid",
    ]
      .filter(Boolean)
      .join(" · ");
  const assets = links.map((l) => {
    const other = l.a === i ? l.b : l.a;
    return (
      "<p><b>" +
      town(other) +
      "</b> · " +
      country(state.cities[other].nation) +
      "<br>" +
      linkNames(l) +
      (l.damaged ? " · Under repair" : "") +
      "<br>" +
      l.operator +
      (l.international ? " · Foreign contract" : "") +
      (l.successor ? " · Under new management" : "") +
      (l.capital != null ? " · Company funds " + amount(l.capital) : "") +
      " · Since " +
      l.since +
      "</p>"
    );
  });
  const local = state.cities
    .map((x, k) => [x, k])
    .filter(([x, k]) => x.n && k !== i);
  const routes = (state.routes || []).filter((r) => r.a === i || r.b === i);
  const connected = new Map(routes.map((r) => [r.a === i ? r.b : r.a, r]));
  const projects = local
    .sort(
      ([a, x], [b, y]) =>
        Number(connected.has(y)) - Number(connected.has(x)) ||
        a.name.localeCompare(b.name),
    )
    .map(([x, k]) => [
      k,
      x.name +
        " · " +
        country(x.nation) +
        (connected.has(k) ? (connected.get(k).sea ? " · Sea" : " · Land") : ""),
    ]);
  const build = projects.length
    ? choice("corridor-target", "Town to connect", projects) +
      '<div class="grid">' +
      [
        "Build road",
        "Build bridge",
        "Build railway",
        "Build grid",
        "Shipping lane",
        "Build canal",
      ]
        .map((x) => button(x, "corridor-target"))
        .join("") +
      "</div>"
    : "";
  const currents = d.currency.find((x) => x.nation === c.nation);
  const markets = d.currency
    .filter((x) => x.nation !== c.nation)
    .map((x) => [x.nation, x]);
  const contacts = new Set(
    (state.diplomacy?.neighbors || [])
      .filter((n) => n.a === c.nation || n.b === c.nation)
      .map((n) => (n.a === c.nation ? n.b : n.a)),
  );
  const gov = (state.diplomacy?.nations || [])
    .filter((n) => n.id !== c.nation)
    .sort(
      (a, b) =>
        Number(contacts.has(b.id)) - Number(contacts.has(a.id)) ||
        a.name.localeCompare(b.name),
    )
    .map((n) => [
      n.capital,
      n.name +
        " · " +
        town(n.capital) +
        (contacts.has(n.id) ? " · Neighbor" : ""),
    ]);
  const access = gov.length
    ? choice("corridor-government", "Country requesting passage", gov) +
      '<div class="grid">' +
      [
        "Army access",
        "Civilian only",
        "Open transit",
        "Raise tolls",
        "Close transit",
        "Normal tariffs",
      ]
        .map((x) =>
          button(
            x,
            "corridor-government",
            x === "Normal tariffs" ? "Reset rules" : x,
          ),
        )
        .join("") +
      "</div>"
    : "";
  const gates = d.chokes
    .filter((x) => x.owner === c.nation)
    .sort(
      (a, b) => Number(b.closed) - Number(a.closed) || b.traffic - a.traffic,
    );
  const policy = d.access
    .filter((p) => p.a === c.nation || p.b === c.nation)
    .map(
      (p) =>
        "<p><b>" +
        country(p.a) +
        " → " +
        country(p.b) +
        "</b><br>" +
        p.mode +
        " · Until " +
        p.until +
        "</p>",
    );
  const crossings = gates.map(
    (g) =>
      "<p><b>" +
      g.kind +
      " · " +
      g.tile +
      "</b> · " +
      (g.closed ? "Sealed" : g.traffic + " routes") +
      "</p>" +
      button(
        (g.closed ? "Reopen " : "Seal ") + g.tile,
        null,
        (g.closed ? "Reopen" : "Seal") + " crossing",
      ),
  );
  const grid = d.towns.filter((x) => x.grid === t.grid && x.demand > 0);
  const fuel =
    t.demand > 0
      ? "<p><b>" +
        percent(t.power) +
        " of electricity demand served</b><br>Produced " +
        amount(t.generation) +
        " · Needed " +
        amount(t.demand) +
        "<br>" +
        grid.length +
        " connected " +
        (grid.length === 1 ? "town" : "towns") +
        " · Grid " +
        town(t.grid) +
        "</p>"
      : "<p>Electric grids become available after both towns discover electricity.</p>";
  const localDeposits = d.deposits.filter((x) => x.owner === c.nation);
  const stocks = d.goods.map((good, k) => {
    const source = t.supplier[k],
      share = currents?.shares[k];
    const mines = localDeposits.filter((x) => x.kind === k);
    return (
      "<p><b>" +
      good +
      " · " +
      amount(t.stock[k]) +
      " stored</b><br>Made " +
      amount(t.produced[k]) +
      " · In " +
      amount(t.imports[k]) +
      " · Out " +
      amount(t.exports[k]) +
      (source != null
        ? "<br>Import reliance " +
          percent(t.dependency[k]) +
          " · Last supplier " +
          town(source)
        : "") +
      (mines.length
        ? "<br>" +
          name +
          " · " +
          mines.length +
          " deposits · " +
          amount(mines.reduce((n, x) => n + x.remaining, 0)) +
          " left"
        : "") +
      (share > 0
        ? "<br>" +
          percent(share) +
          " of world extraction" +
          (share > 0.5 ? " · Dominant supplier" : "")
        : "") +
      "</p>"
    );
  });
  const freight = d.freight
    .filter((x) => x.from === i || x.to === i)
    .map(
      (x) =>
        "<p><b>" +
        d.goods[x.kind] +
        " · " +
        amount(x.quantity) +
        "</b><br>" +
        town(x.from) +
        " → " +
        town(x.to) +
        " · Due " +
        x.due +
        "<br>Payment held " +
        amount(x.price) +
        " · Carrier from " +
        town(x.carrier) +
        "</p>",
    );
  const exchange = markets
    .sort(
      ([a], [b]) =>
        Number(contacts.has(b)) - Number(contacts.has(a)) ||
        country(a).localeCompare(country(b)),
    )
    .map(
      ([, x]) =>
        "<p>" +
        x.name +
        " · " +
        amount((currents?.rate || 1) / x.rate) +
        "</p>",
    );
  const dominant = d.goods
    .slice(0, 5)
    .map((g, k) => {
      const top = d.currency.find((x) => x.shares[k] > 0.5);
      return top
        ? "<p><b>" +
            g +
            "</b> · " +
            country(top.nation) +
            " · " +
            percent(top.shares[k]) +
            "</p>"
        : "";
    })
    .filter(Boolean);
  return (
    "<section><h3>" +
    c.name +
    " · " +
    name +
    "</h3><p>" +
    links.length +
    " improved routes · " +
    (t.port ? "Merchant port" : "No merchant port") +
    "<br>Transit paid " +
    amount(t.transit) +
    " · Tariffs collected " +
    amount(t.tariffs) +
    "</p>" +
    section(
      "Public works",
      (t.port ? "" : button("Build port", null, "Build local port")) +
        "<p>Choose a town to connect. Projects spend wealth and timber. Rail, canals and power lines use steel. Rail also needs a road and steam power.</p>" +
        build +
        "<p>Bridges need a river. Sea lanes need a port and sailing. Canals need a controlled strip of land between inlets.</p>" +
        assets.join(""),
      true,
    ) +
    section(
      "Transit and military access",
      "<p>" +
        name +
        " grants passage to the selected country for 50 years. Armies need permission or an alliance. Open transit waives the visitor’s fee. Civilian only bars its armies.</p>" +
        access +
        list(
          policy,
          "Default rules apply. Transit costs 4% for neutral parties and 12% for rivals. Raised tolls cost 18%. The two trading partners share fees.",
        ) +
        "<p>Transit fees awaiting the national treasury · " +
        amount(d.tolls?.[c.nation]) +
        "</p>",
    ) +
    section(
      "Strategic crossings · " + gates.length,
      "<p>Sealing a crossing forces foreign traffic to find another way. Local routes stay open.</p>" +
        list(crossings, "No strategic crossings controlled."),
    ) +
    section(
      "Energy and manufacturing",
      fuel +
        "<p>Coal, fuel, uranium and local renewables produce power. Oil becomes fuel. Copper and rare earths supply components. Components and steel become machinery.</p>" +
        stocks.join(""),
    ) +
    section(
      "Industrial freight · " + freight.length,
      list(freight, "No industrial shipments in transit."),
    ) +
    section(
      "Currencies and resource markets",
      "<p><b>One " +
        (currents?.name || "local unit") +
        "</b> buys the amounts below. Trade, trust, inflation and debt change purchasing power. A country supplying more than half the world's output of a resource can charge a premium on exports.</p>" +
        list(
          dominant,
          "No country controls most output of a strategic resource.",
        ) +
        section(
          "Exchange rates",
          list(exchange, "No other currencies in circulation."),
        ),
    ) +
    "</section>"
  );
}
