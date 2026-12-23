import { dipMap, relations } from "./dip-map.js";
const labels = {
  "Offer alliance": "Send a proposal. Their leader will answer in two years.",
  "Offer territory":
    "Offer your smallest non-capital settlement for peace. The other government has two years to reply.",
  "Offer peace":
    "Ask for a negotiated end to all campaigns between the two nations. A decision takes two years.",
  Mediate: "End their campaigns immediately and guarantee peace for 25 years.",
  Alliance:
    "Guarantee mutual defense and reduce tariffs for 100 years. Allied troops can join defensive wars.",
  "Trade bloc": "Waive tariffs on eligible routes for 80 years.",
  "Secret pact":
    "Provide covert funding for 60 years. Exposure turns it into a public alliance.",
  "Non-aggression": "Guarantee 50 years of non-aggression.",
  Sanctions:
    "Halt normal bilateral commerce for 30 years, including dependent colonial exchange.",
  "Cold war":
    "Begin a 60-year arms race. Both capitals spend wealth on military readiness and back opposing proxies.",
  Protectorate:
    "Guarantee the target’s defense in exchange for a small annual tribute for 90 years.",
  Vassal:
    "Collect annual tribute and call up the target's troops for 80 years.",
  Puppet:
    "Control the target capital’s government and tariffs for 55 years. It will pay tribute and may revolt.",
  Betray: "Break this treaty and create a 45-year rivalry.",
  Release: "Release this dependent state and sign a non-aggression pact.",
  Assembly:
    "Convene an assembly or admit this member. Members mediate disputes and can vote to impose sanctions.",
  "Customs union": "Form or enlarge a tariff-free trading community.",
  "Declare war":
    "Mobilize both capitals, break any existing pact and call defenders into the war.",
};
const paired = (e, id) => e.a === id || e.b === id;
const other = (e, id) => (e.a === id ? e.b : e.a);
export function embassy({
  read,
  action,
  grid,
  row,
  panel,
  get,
  $,
  fmt,
  submit,
  notify,
  center,
  example,
}) {
  let id,
    target,
    mode = "globe",
    page = "overview",
    sort = "military",
    busy = false,
    serial = 0;
  const chart = dipMap({ pick });
  const pair = (...buttons) =>
    '<div class="grid">' + buttons.join("") + "</div>";
  const btn = (name, code, on = false) =>
    `<button data-action="dip-${code}" class="${on ? "active" : ""}">${name}</button>`;
  const names = () => read().state.diplomacy.nations;
  const nation = (k) => names().find((n) => n.id === k);
  const name = (k) => read().state.cities[k]?.name ?? "Lost nation";
  const entries = (omit, choice) =>
    names()
      .filter((n) => n.id !== omit)
      .sort((x, y) => x.name.localeCompare(y.name))
      .map(
        (n) =>
          `<option value="${n.id}" ${n.id === choice ? "selected" : ""}>${n.name}</option>`,
      )
      .join("");
  function close() {
    serial++;
    chart.close();
  }
  function open(k) {
    const { state: s, selected } = read();
    if (!s.diplomacy?.nations.length) {
      close();
      panel(
        "Diplomacy",
        "<h2>No national records</h2><p>Older maps may predate diplomacy recording.</p>" +
          action("Explore sample", "dip-sample") +
          action("Colony politics", "col-open") +
          action("Return to live", "return"),
        "diplomacy",
      );
      return;
    }
    mode = s.dipSample ? "network" : "globe";
    const choice =
      k ?? s.cities.find((c) => c.n && c.tile === selected)?.nation ?? id;
    pick(nation(choice) ? choice : names()[0].id);
  }
  function pick(k) {
    if (!nation(k)) return;
    id = k;
    target = null;
    page = "overview";
    center(nation(k).capital);
    render();
    $("drawer").scrollTop = 0;
  }
  function render() {
    const { state: s, history } = read(),
      d = s.diplomacy;
    if (!d?.nations.length) return open();
    if (!nation(id)) return pick(d.nations[0].id);
    const stamp = ++serial,
      n = nation(id),
      capital = s.cities[n.capital];
    const ties = d.ties.filter((t) => paired(t, id)),
      wars = d.wars.filter(
        (w) =>
          paired(w, id) ||
          w.allies.flat().includes(id) ||
          w.proxies.flat().includes(id),
      );
    const leagues = d.groups.filter((g) => g.members.includes(id)),
      offers = d.offers.filter((t) => paired(t, id));
    const direct = relations(d, id).direct;
    if (target === id || !nation(target))
      target =
        direct.keys().next().value ?? names().find((n) => n.id !== id)?.id;
    const active = ties.find((t) => paired(t, target)),
      battle = wars.find((w) => paired(w, id) && paired(w, target)),
      pending = offers.find((t) => paired(t, target));
    const status = history ? (s.dipSample ? "Sample" : "Archive") : "Live";
    let body = `<div class="embassy">
    <h2>World diplomacy</h2>
    <div class="dip-switch">${btn("Globe", "globe", mode === "globe")}${btn("Network", "network", mode === "network")}${action("Colonies ↗", "col-open")}</div>
    <select id="dip-nation" aria-label="Nation">${entries(null, id)}</select>
    <div class="dip-tabs">${[
      ["Relations", "overview"],
      ["Council", "council"],
      ["Power", "ranks"],
      ["History", "history"],
    ]
      .map(([label, key]) => btn(label, key, page === key))
      .join("")}</div>`;
    const info = `<small>${n.cities} settlement${n.cities === 1 ? "" : "s"} · ${fmt(n.pop)} residents</small><p>${capital.leader} · ${capital.regime}<br>Seat of government · ${capital.name}</p>`;
    const talks = offers
      .map((t) =>
        row(
          "Decision in " + t.due,
          name(t.a) +
            " offered " +
            t.terms.toLowerCase() +
            " to " +
            name(t.b) +
            (t.cession != null ? " · " + s.cities[t.cession].name : ""),
          "dip-pick-" + other(t, id),
        ),
      )
      .join("");
    if (page === "overview") {
      body += info;
      if (!s.dipSample)
        body += `<button class="primary" data-action="dip-sample">Explore sample · Year 2,450 ↗</button>`;
      body += `<div class="dip-stats">${[
        ["Contacts", direct.size],
        ["Conflicts", wars.length],
        ["Organizations", leagues.length],
      ]
        .map(([l, v]) => `<div>${v}<small>${l}</small></div>`)
        .join("")}</div>`;
      if (!history) body += btn("Negotiate or intervene", "council");
      else body += action("Back to live", "return");
      body += talks;
      for (const w of wars) {
        const detail = [0, 1]
          .map((k) =>
            [
              w.allies[k].length
                ? "Allies · " + w.allies[k].map(name).join(", ")
                : "",
              w.proxies[k].length
                ? "Sponsors · " + w.proxies[k].map(name).join(", ")
                : "",
            ]
              .filter(Boolean)
              .join(" "),
          )
          .filter(Boolean)
          .join("<br>");
        body += row(
          "War since " + w.started,
          name(w.a) + " × " + name(w.b) + (detail ? "<br>" + detail : ""),
          "war" + w.sides[0],
        );
      }
      body +=
        "<h3>Diplomatic ties</h3>" +
        ([...direct]
          .map(([k, t]) =>
            row(
              (t.group ?? t.kind) + (t.until ? " · to year " + t.until : ""),
              name(k) + (t.trust != null ? " · Trust " + t.trust : "") + " ↗",
              "dip-pick-" + k,
            ),
          )
          .join("") ||
          "<p>No contacts yet. Merchants open the first routes. Radio later connects distant governments.</p>");
      body += action("Visit capital", "go" + capital.tile);
    } else if (page === "council") {
      body += `<small>${n.name} · Counterpart</small><select id="dip-target" aria-label="Counterpart">${entries(id, target)}</select>`;
      if (target != null) {
        const subject = ["Protectorate", "Vassal", "Puppet"].includes(
          active?.kind,
        );
        const link = active
          ? `<p>${active.kind} · Trust ${active.trust}<br>Years ${active.since} – ${active.until}${subject ? "<br>" + name(active.b) + " paid " + active.tribute.toFixed(2) + " tribute to " + name(active.a) : ""}</p>`
          : "";
        body += link + talks;
        if (!history) {
          const tools = battle
            ? [
                ...(!pending
                  ? [
                      "Offer peace",
                      ...(n.cities > 1 ? ["Offer territory"] : []),
                    ]
                  : []),
                "Mediate",
              ]
            : [
                ...(!pending ? ["Offer alliance"] : []),
                "Alliance",
                "Non-aggression",
                "Secret pact",
                "Trade bloc",
                "Sanctions",
                "Cold war",
                "Protectorate",
                "Vassal",
                "Puppet",
                ...(subject ? ["Release"] : []),
                ...(active &&
                !["Neutral", "Rivalry", "Cold war", "Sanctions"].includes(
                  active.kind,
                )
                  ? ["Betray"]
                  : []),
                "Assembly",
                "Customs union",
                "Declare war",
              ];
          body +=
            "<p>Offers await a reply. Other divine orders take effect immediately. A new bilateral pact replaces the old one.</p>" +
            pair(...tools.map((t) => btn(t, "order-" + t)));
        } else
          body +=
            "<p>These are read-only records. Return to live to intervene.</p>" +
            action("Return to live", "return");
      }
      body +=
        "<h3>International organizations</h3>" +
        ([...d.groups]
          .sort(
            (a, b) =>
              Number(b.members.includes(id)) - Number(a.members.includes(id)),
          )
          .map(
            (g) =>
              `<details ${g.members.includes(id) ? "open" : ""}><summary>${g.name} · ${g.members.length}</summary><p>Since ${g.since} · ${g.resolution}</p>${g.members.map((m) => btn(name(m), "pick-" + m)).join("")}</details>`,
          )
          .join("") ||
          "<p>No international assemblies or customs unions yet.</p>");
    } else if (page === "ranks") {
      body += pair(
        btn("Military", "military", sort === "military"),
        btn("Economy", "economy", sort === "economy"),
      );
      body +=
        "<p>" +
        (sort === "military"
          ? "Estimated mobilization strength from population, readiness, technology, defenses and damage."
          : "Combined wealth, public treasuries and trade value.") +
        "</p>";
      const ranking = [...d.nations].sort((a, b) => b[sort] - a[sort]);
      body += ranking
        .map(
          (n, i) =>
            `<button class="dip-rank ${n.id === id ? "active" : ""}" data-action="dip-pick-${n.id}"><span>${i + 1} · ${n.name}</span> ${fmt(Math.round(n[sort]))}<i style="width:${Math.max(1, (100 * n[sort]) / Math.max(1, ranking[0][sort]))}%"></i></button>`,
        )
        .join("");
    } else
      body +=
        "<h3>Negotiations & treaties</h3><div id='dip-records'>Loading records…</div>";
    body += "</div>";
    panel(
      status + " · " + fmt(s.year) + " / " + d.nations.length + " nations",
      body,
      "diplomacy",
    );
    chart.set(id, mode);
    $("dip-nation").onchange = (e) => pick(+e.target.value);
    if ($("dip-target"))
      $("dip-target").onchange = (e) => {
        target = +e.target.value;
        render();
      };
    if (page === "history") records(stamp);
  }
  async function records(stamp, before) {
    const s = read().state;
    const rows = s.dipSample
      ? s.records[id]
      : await get(
          `treaties?nation=${id}&year=${s.year}` +
            (before ? "&before=" + before : ""),
        );
    if (stamp !== serial || !$("dip-records")) return;
    $("dip-records").innerHTML =
      rows
        .map(
          (r) =>
            `<div class="dip-event"><small>Year ${r.year} · ${r.kind}</small>${r.text}</div>`,
        )
        .join("") || "<p>No negotiations recorded yet.</p>";
    if (rows.length === 40)
      $("dip-records").insertAdjacentHTML(
        "beforeend",
        btn("Earlier records", "before-" + rows.at(-1).id),
      );
  }
  async function handle(a) {
    const k = a.slice(4);
    if (k === "sample") {
      await example();
      return open(10);
    }
    if (k === "home") return open();
    if (k.startsWith("pick-")) return pick(+k.slice(5));
    if (k.startsWith("before-")) {
      $("drawer").scrollTop = 0;
      return records(serial, +k.slice(7));
    }
    if (k.startsWith("order-")) {
      if (busy || read().history || target == null) return;
      const cmd = k.slice(6);
      if (!confirm(`${name(id)} → ${name(target)}\n${labels[cmd]}\nProceed?`))
        return;
      busy = true;
      try {
        await submit(cmd, id, target);
      } finally {
        busy = false;
      }
      return;
    }
    if (["network", "globe"].includes(k)) {
      mode = k;
      if (k === "globe") center(nation(id).capital);
    } else if (["military", "economy"].includes(k)) sort = k;
    else page = k;
    render();
    $("drawer").scrollTop = 0;
  }
  return {
    open,
    pick,
    handle,
    refresh: render,
    close,
    draw: chart.draw,
    network: () => mode === "network",
  };
}
