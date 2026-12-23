const pct = (n) => Math.round(n * 100) + "%";
const disposition = [
  "a scholar",
  "an explorer",
  "an ambitious ruler",
  "a conciliator",
  "a loyalist",
  "a profiteer",
  "a devotee",
  "a risk taker",
  "a strategist",
];
export function profile(person, record, action) {
  const l = person;
  const strongest = disposition[l.traits.indexOf(Math.max(...l.traits))];
  return `<div class="profile"><small>${record.accession} · Generation ${record.generation}</small>
 <h3>${l.name}</h3>
 <p>${l.party} backed ${strongest}. ${l.parent ? "Child of " + l.parent + "." : ""} ${l.rival ? "Rival of " + l.rival + "." : ""}</p>
 ${l.memories.map((m) => "<p class='deed'>" + m + "</p>").join("")}
 ${record.next ? "<p>" + record.exit + " brought " + record.next + " to power in year " + record.end + ".</p>" : ""}
 ${action("Related events", "find-" + l.name)}</div>`;
}
export function court({ read, panel, action, get, row, grid, $ }) {
  let version = 0;
  async function show() {
    const { detail: d, history } = read();
    if (history || !d?.court) return;
    const q = d.court,
      p = d.society,
      l = p.leader;
    const stamp = ++version;
    const pair = (a, b) => '<div class="grid">' + a + b + "</div>";
    panel(
      "Government / House records",
      `
    <div class="crest"><span>${l.house[0]}</span><div><small>${q.identity}</small><h2>House ${l.house}</h2></div></div>
    ${grid([
      ["Government", p.regime],
      ["In office", "Year " + l.since],
      ["Public trust", pct(p.trust)],
      ["Resistance", pct(q.resistance)],
    ])}
    ${q.plot ? `<div class="plot"><small>Conspiracy · Year ${q.plot}</small>${q.challenger} ${q.rival} is gathering supporters to remove ${l.name}.</div>` : ""}
    ${pair(action("Follow ruler", "doc-ruler"), action("Family tree", "doc-court"))}
    ${profile(l, q, action)}
    <h3>Succession · Year ${l.term}</h3>
    <p>${p.regime === "Republic" ? "An election is due." : `The family backs ${q.heir} ${l.house}.`} ${q.challenger} ${q.rival} leads the rival house.</p>
    ${pair(action("Crown heir", "cmdCrown heir"), q.plot ? action("Expose plot", "cmdExpose plot") : action("Stir rivalry", "cmdRival house"))}
    <h3>${p.creed}</h3>
    <p>${q.movement || "Reform support"} · ${pct(q.reform)}</p>
    <div class="gauge"><i style="width:${pct(q.reform)};background:var(--mint)"></i></div>
    <p>Reform can replace the faith and government. Amnesty reduces resistance and ends this settlement’s feud.</p>
    ${q.feud > 0 ? row("Occupation · Year " + q.feud_year, "Feud with " + q.enemy + " · " + pct(q.feud) + " remaining", "go" + q.enemy_tile) : ""}
    ${pair(action("Back reform", "cmdBack reform"), action("Amnesty", "cmdAmnesty"))}
    <h3>Previous rulers</h3><div id="reigns">Loading records…</div>
    ${pair(action("Government", "people"), action("Local events", "local"))}`,
      "court",
    );
    const root = $("reigns");
    async function page(before) {
      const data = await get(
        "history?reigns=" + q.city + (before ? "&before=" + before : ""),
      );
      if (stamp !== version || !root.isConnected) return;
      if (!before) root.replaceChildren();
      root.querySelector(".earlier")?.remove();
      if (!data.length)
        root.insertAdjacentHTML(
          "beforeend",
          "<p>No earlier reigns recorded.</p>",
        );
      for (const r of data) {
        root.insertAdjacentHTML(
          "beforeend",
          `<details><summary>Years ${r.person.since}–${r.end} · ${r.person.name}</summary>${profile(r.person, r, action)}</details>`,
        );
      }
      if (data.length === 24) {
        const btn = document.createElement("button");
        btn.textContent = "Earlier reigns";
        btn.className = "earlier";
        btn.onclick = () => page(data.at(-1).id);
        root.append(btn);
      }
    }
    await page();
  }
  return show;
}
