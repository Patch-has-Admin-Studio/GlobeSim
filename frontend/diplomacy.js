import { dipMap, proximity, relations } from "./dip-map.js";
import { traceRoute, routePanel } from "./crossing.js";
import { journeyLine } from "./journey.js";
import { capitalIndex, countryName } from "./country.js";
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
  focusRoute,
  example,
}) {
  let lastPath = "";
  let id,
    target,
    currentSeat,
    mode = "globe",
    page = "overview",
    tracing = null,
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
  const name = (k) => countryName(read().state, k);
  function centerSeat() {
    currentSeat = capitalIndex(read().state, id);
    if (currentSeat != null) center(currentSeat);
  }
  function entries(omit, choice) {
    const s = read().state;
    return names()
      .filter((n) => n.id !== omit)
      .map(({ id }) => ({
        id,
        country: countryName(s, id),
        city: s.cities[capitalIndex(s, id)]?.name,
      }))
      .sort((x, y) => x.country.localeCompare(y.country))
      .map(({ id, country, city }) => {
        const seat = city && city !== country ? " · ★ " + city : "";
        return `<option value="${id}" ${id === choice ? "selected" : ""}>${country}${seat}</option>`;
      })
      .join("");
  }
  function close() {
    tracing = null;
    serial++;
    chart.close();
  }
  function open(k) {
    const { state: s, selected } = read();
    if (!s.diplomacy?.nations?.length) {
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
    tracing = null;
    id = k;
    target = null;
    page = "overview";
    centerSeat();
    render();
    $("drawer").scrollTop = 0;
  }
  function render() {
    const { state: s, history } = read(),
      d = s.diplomacy;
    if (!d?.nations?.length) return open();
    if (!nation(id)) return pick(d.nations[0].id);
    const stamp = ++serial,
      n = nation(id),
      seat = capitalIndex(s, id),
      capital = s.cities[seat],
      government = s.realms?.countries?.find((x) => x.id === id);
    if (tracing === null && seat !== currentSeat) centerSeat();
    const ties = d.ties.filter((t) => paired(t, id)),
      wars = d.wars.filter(
        (w) =>
          paired(w, id) ||
          w.allies.flat().includes(id) ||
          w.proxies.flat().includes(id),
      );
    const leagues = d.groups.filter((g) => g.members.includes(id)),
      offers = d.offers.filter((t) => paired(t, id));
    const { direct, neighbors } = relations(d, id);
    if (tracing !== null) {
      const neighbor = direct.get(tracing)?.neighbor;
      if (neighbor?.journey?.path.length >= 2 && d.control) {
        const route = traceRoute(s, neighbor, id, read().world);
        const key = route.tiles.join("/");
        if (key !== lastPath) {
          lastPath = key;
          focusRoute(route.tiles);
        }
        panel(
          "Diplomacy · " + fmt(s.year),
          '<div class="embassy route-inspect">' +
            pair(
              btn("← Relations", "back"),
              history
                ? btn("Network", "network")
                : btn("Talks", "talk-" + tracing),
            ) +
            routePanel(route, neighbor, fmt) +
            "</div>",
          "diplomacy",
        );
        chart.set(id, "trace", route);
        return;
      }
      tracing = null;
      centerSeat();
      notify("This route has closed.");
    }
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
    const info =
      `<small>${n.cities} settlement${n.cities === 1 ? "" : "s"} · ${fmt(n.pop)} residents</small>` +
      (capital
        ? `<p><b>★ Capital · ${capital.name}</b><br>${government?.leader ?? capital.leader} · ${government?.form ?? capital.regime}</p>`
        : "");
    const contact = (k, t) => {
      const near = proximity(t, s.cities, id);
      const relation = t.contactOnly ? "" : (t.group ?? t.kind);
      const status =
        page === "council" && active?.kind === t.kind
          ? ""
          : [relation + (t.until ? " · to year " + t.until : ""), near.trust]
              .filter(Boolean)
              .join(" · ");
      return `<div class="dip-neighbor">
        <button class="row" data-action="dip-pick-${k}">
          <small>${near.reason} · ${near.distance}</small>
          ${name(k)} ↗
          ${near.towns ? `<span>${t.neighbor.journey ? "Route" : "Closest towns"} · ${near.towns}</span>` : ""}
          ${journeyLine(t.neighbor, "contact")}
          ${status ? `<span>${status}</span>` : ""}
        </button>
        <div class="neighbor-tools">
         ${t.neighbor.journey?.path?.length >= 2 && d.control ? btn("Trace", "trace-" + k) : ""}
         ${history || page === "council" ? "" : btn("Talks", "talk-" + k)}
        </div>
      </div>`;
    };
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
      if (neighbors.length) {
        const borders = neighbors.some(([, t]) => t.neighbor.border);
        body += `<h3>Neighbors · ${neighbors.length}</h3>
          <p class="dip-impact">${
            borders
              ? "Shared borders open talks before trade begins. Shortages and competing claims can fuel rivalry."
              : "Nearby towns can open talks before they trade. Their influence grows when borders meet."
          }</p>`;
        body += neighbors.map(([k, t]) => contact(k, t)).join("");
      }
      if (direct.size > neighbors.length)
        body +=
          (neighbors.length
            ? "<h3>Other diplomatic ties</h3>"
            : "<h3>Diplomatic ties</h3>") +
          [...direct]
            .filter(([, t]) => !t.neighbor)
            .map(([k, t]) =>
              row(
                (t.group ?? t.kind) + (t.until ? " · to year " + t.until : ""),
                name(k) +
                  (t.trust != null ? " · Trust " + t.trust : "") +
                  " ↗",
                "dip-pick-" + k,
              ),
            )
            .join("");
      if (!direct.size)
        body +=
          "<p>No contacts yet. Nearby settlements, trade routes and later radio can bring governments into contact.</p>";
      if (capital)
        body += action("Visit capital · " + capital.name, "go" + capital.tile);
      if (government)
        body += action("National council", "realm-nation-" + seat);
    } else if (page === "council") {
      body += `<small>${name(id)} · Counterpart</small><select id="dip-target" aria-label="Counterpart">${entries(id, target)}</select>`;
      if (target != null) {
        const subject = ["Protectorate", "Vassal", "Puppet"].includes(
          active?.kind,
        );
        const link = active
          ? `<p>${active.kind} · Trust ${active.trust}<br>Years ${active.since} – ${active.until}${subject ? "<br>" + name(active.b) + " paid " + active.tribute.toFixed(2) + " tribute to " + name(active.a) : ""}</p>`
          : "";
        const counterpart = direct.get(target);
        if (counterpart?.neighbor) body += contact(target, counterpart);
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
            `<button class="dip-rank ${n.id === id ? "active" : ""}" data-action="dip-pick-${n.id}"><span>${i + 1} · ${name(n.id)}</span> ${fmt(Math.round(n[sort]))}<i style="width:${Math.max(1, (100 * n[sort]) / Math.max(1, ranking[0][sort]))}%"></i></button>`,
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
    if (k.startsWith("trace-")) {
      tracing = +k.slice(6);
      lastPath = "";
      render();
      $("drawer").scrollTop = 0;
      return;
    }
    if (tracing !== null) {
      const previous = tracing;
      tracing = null;
      if (mode === "globe") centerSeat();
      page = "overview";
      if (k === "back") {
        render();
        $("drawer")
          .querySelector('[data-action="dip-trace-' + previous + '"]')
          ?.scrollIntoView({ block: "center" });
        return;
      }
    }
    if (k === "sample") {
      await example();
      return open(10);
    }
    if (k === "home") return open();
    if (k.startsWith("pick-")) return pick(+k.slice(5));
    if (k.startsWith("talk-")) {
      target = +k.slice(5);
      page = "council";
      render();
      $("drawer").scrollTop = 0;
      return;
    }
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
      if (k === "globe") centerSeat();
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
    network: () => tracing === null && mode === "network",
    tracing: () => tracing !== null,
  };
}
