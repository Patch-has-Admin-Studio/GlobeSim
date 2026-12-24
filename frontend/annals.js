import { profile } from "./court.js";
import { countryName, settlementLabel } from "./country.js";

export function unpack(row) {
  const n = row[0] + (row[1] << 8);
  return [
    n > 32767 ? n - 65536 : n,
    row[2] & 127,
    row[3],
    row[2] >> 7,
    row[4],
    row[5],
  ];
}
export function historicalWorld(base, frame) {
  if (!frame.sample && frame.land?.length !== 6 * base.points.length)
    return base;
  const points = base.points.slice();
  function set(i, data) {
    points[i] = [...points[i].slice(0, 3), ...unpack(data)];
  }
  if (frame.sample) {
    for (const c of frame.cities) set(c.tile, c.surface);
  } else
    for (let i = 0; i < points.length; i++)
      set(i, frame.land.subarray(6 * i, 6 * i + 6));
  return { points, faces: base.faces };
}

export function compare(a, b, tile) {
  const measure = (s) => {
    const c = s.cities.find((c) => c.n && c.tile === tile);
    return {
      people: c?.n || 0,
      homes: c?.buildings?.[0] || 0,
      advances: c?.advances || 0,
      realm: c ? countryName(s, c.nation) : "Uninhabited",
      leader: c?.leader,
      creed: c?.creed,
    };
  };
  return [measure(a), measure(b)];
}
export function branches(lines, house) {
  return lines
    .filter((r) => r.person.house === house)
    .reverse()
    .map((r) => ({
      ...r,
      child: lines.find((d) => d.person.parent === r.person.name)?.person.name,
    }));
}
const genres = [
  "Turning points",
  "Wars & conquest",
  "Disasters",
  "Invention",
  "Divine events",
  "Politics",
  "Diplomacy & colonies",
];
const key = "globesim-watch-v1";
const pct = (n) => Math.round(n * 100) + "%";
const escape = (x) =>
  String(x).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

export function annals({
  read,
  get,
  $,
  panel,
  action,
  row,
  grid,
  fmt,
  notify,
  show,
  select,
  follow,
  since,
  restore,
}) {
  let pins = JSON.parse(localStorage.getItem(key) || "[]");
  let seq = 0,
    timer,
    playing = false,
    index = 0,
    items = [],
    subject = null,
    ground = false,
    genre = 0,
    from = 0,
    to = 0,
    sample = false,
    away = false,
    after = false;
  const match = (a, b) =>
    a.kind === b.kind && a.city === b.city && a.id === b.id;
  const pinned = (s) => pins.some((p) => match(p, s));
  const pair = (...x) => '<div class="grid">' + x.join("") + "</div>";
  const pin = (s) => action(pinned(s) ? "Unfollow" : "＋ Follow", "doc-pin");
  const invalid = (stamp) => stamp !== seq;
  function stop() {
    clearTimeout(timer);
    playing = false;
  }
  function close() {
    stop();
    seq++;
  }
  function toggle(s) {
    pins = pinned(s)
      ? pins.filter((p) => !match(p, s))
      : [{ ...s, year: read().live.year }, ...pins];
    localStorage.setItem(key, JSON.stringify(pins));
    notify(
      pinned(s)
        ? "Added to Following on this browser"
        : "Removed from Following",
    );
  }
  function shelf() {
    close();
    const { live, history } = read();
    panel(
      "Timeline / Following",
      `<h2>Documentaries</h2>
   <p>Trace a place or a family through the atlas. The world clock runs independently.</p>
   ${row("Read-only sample · Years 0 – 490", "Arana and the sea  ▶", "doc-sample")}
   ${pair(action("World highlights", "doc-world"), action("While away", "doc-away"))}
   ${history ? action("Back to live", "return") : ""}
   <h3>Following · ${pins.length}</h3>
   ${
     pins
       .map((p, i) => {
         const c = live.cities[p.city];
         let status = "";
         if (c) {
           if (p.kind === "city") status = c.n ? fmt(c.n) + " people" : "Ruins";
           if (p.kind === "nation")
             status =
               fmt(
                 live.cities
                   .filter((x) => x.nation === p.city)
                   .reduce((sum, x) => sum + x.n, 0),
               ) + " residents";
           if (p.kind === "house")
             status = c.n && c.house === p.id ? "In power" : "Out of power";
           if (p.kind === "ruler")
             status = c.n && c.leader === p.id ? "In office" : "Past reign";
           if (p.kind === "person")
             status = live.tier ? "Population grouped" : "Individual record";
         }
         const title =
           p.kind === "nation" && c ? countryName(live, p.city) : p.name;
         return `<div class="pinrow">${row(escape(p.kind) + " · " + status, escape(title), "doc-open-" + i)}${action("Remove", "doc-drop-" + i)}</div>`;
       })
       .join("") ||
     "<p>Open a settlement, a ruler or a resident and choose Follow. This list stays on this browser.</p>"
   }
   <h3>Choose a settlement</h3><select id="subject" aria-label="Settlement">${live.cities.map((c, i) => `<option value="${i}">${settlementLabel(live, c)} · ${c.stage}</option>`).join("")}</select>
   ${pair(action("City film", "doc-choice"), action("Ruling family", "doc-family"))}
   ${action("Full timeline", "past")}`,
      "annals",
    );
    const selected = live.cities.findIndex(
      (c) => c.tile === read().selected && c.n,
    );
    if (selected >= 0) $("subject").value = selected;
  }
  async function dossier(s) {
    close();
    const stamp = seq;
    const { live, history } = read(),
      c = live.cities[s.city];
    if (!c) return shelf();
    subject = s;
    panel("Following", "<h2>Loading records…</h2>", "annals");
    const back = action("Following", "doc-home");
    const controls = () => pair(pin(s), back);
    if (s.kind === "person") {
      const record = await get("person/" + s.id);
      if (invalid(stamp)) return;
      if (!record) return notify("Individual records are unavailable here");
      const u = record.unit;
      panel(
        "Following / Residents",
        `<h2>${escape(s.name)}</h2><p>${c.name} · Person ${s.id} · Born in year ${record.born}</p>
     ${controls()}
     ${
       u
         ? grid([
             ["Ambition", pct(u.ambition)],
             ["Trust", pct(u.trust)],
             ["Goods", u.goods.toFixed(1)],
             ["Memory", u.memory],
           ])
         : `<div class="plot">Year ${record.end} · ${record.reason}. Individual observation ended here.</div>`
     }
     ${u && !history ? action("Follow on the street", "doc-street") : ""}
     <h3>Recorded kin</h3>
     ${record.parent ? row("Parent", "Person " + record.parent, "doc-person-" + record.parent) : "<p>No recorded parent</p>"}
     ${record.children.map((id) => row("Child", "Person " + id, "doc-person-" + id)).join("")}
     <p>Kinship follows the recorded parent of each population unit. Individual tracking ends when the population is grouped.</p>
     ${action("City during this life", "doc-life")}`,
        "annals",
      );
      s.start = record.born;
      s.end = record.end;
      return;
    }
    const lines = await get("line/" + s.city);
    if (invalid(stamp)) return;
    const record = lines.find((r) => r.person.name === s.id);
    const house = s.kind === "house" ? s.id : record?.person.house;
    if (!house) return shelf();
    const tree = branches(lines, house);
    if (!tree.length) return shelf();
    s.start = record?.person.since ?? tree[0].person.since;
    s.end = record ? record.end : tree.at(-1).end;
    const ruler = (name, label) => {
      const i = lines.findIndex((r) => r.person.name === name);
      return i >= 0 ? row(label, name, "doc-line-" + i) : "";
    };
    panel(
      "Following / " + c.name,
      `<div class="crest"><span>${escape(house[0])}</span><div><small>${tree.length} recorded reign${tree.length === 1 ? "" : "s"}</small><h2>House ${escape(house)}</h2></div></div>
   <select id="house-chooser" aria-label="Ruling house">${Array.from(
     new Set(lines.map((r) => r.person.house)),
   )
     .map((h) => `<option ${h === house ? "selected" : ""}>${h}</option>`)
     .join("")}</select>
   ${controls()}
   ${record ? profile(record.person, record, action) : ""}
   ${pair(action(record ? "Reign film" : "Family era film", "doc-life"), record ? action("View family", "doc-same") : action("City film", "doc-hometown"))}
   <h3>Line of succession</h3><div class="kin">
   ${tree.map((r) => ruler(r.person.name, `${r.person.since} – ${r.end ?? (r.ruins ? "ruins" : "present")} · ${r.person.parent ? "Heir" : "New line"} · Gen ${r.generation}`) + (r.person.parent ? `<p>Child of ${r.person.parent}</p>` : "")).join("")}</div>
   <p>Shared house names can recur across separate lines. Parent links appear only where recorded.</p>`,
      "annals",
    );
    $("house-chooser").onchange = (e) => family(s.city, e.target.value);
    $("drawer").scrollTop = 0;
    for (const btn of $("content").querySelectorAll(
      '[data-action^="doc-line-"]',
    )) {
      const l = lines[+btn.dataset.action.slice(9)].person;
      btn.onclick = (e) => {
        e.stopPropagation();
        dossier({ kind: "ruler", city: s.city, id: l.name, name: l.name });
      };
    }
    if (record)
      $("content").querySelector('[data-action="doc-same"]').onclick = (e) => {
        e.stopPropagation();
        family(s.city, house);
      };
  }
  function family(city, id = read().live.cities[city].house) {
    return dossier({ kind: "house", city, id, name: "House " + id });
  }
  function cityFilm(city, nation = false) {
    const { live } = read();
    return begin({
      kind: nation ? "nation" : "city",
      city,
      name: nation ? countryName(live, city) : live.cities[city].name,
    });
  }
  async function begin(s, example = false, unread = false) {
    subject = s;
    genre = 0;
    sample = example;
    away = unread;
    from = s.start ?? read().live.cities[s.city]?.founded ?? 0;
    to = s.end ?? read().live.year;
    ground = example;
    await load();
  }
  async function load() {
    close();
    const stamp = seq;
    panel("Timeline", "<h2>Finding highlights…</h2>", "annals");
    const s = subject,
      c = read().live.cities[s.city];
    const params = new URLSearchParams({ start: from, end: to, genre });
    if (away) params.set("since", since());
    if (c)
      params.set(
        s.kind === "nation" ? "nation" : "tile",
        s.kind === "nation" ? s.city : c.tile,
      );
    try {
      const data = sample
        ? await (await fetch("/arana.json")).json()
        : await get("stories?" + params);
      if (invalid(stamp)) return;
      items = data;
      index = 0;
      after = false;
      if (!items.length) {
        render(null);
        return;
      }
      return scene(0);
    } catch (e) {
      if (!invalid(stamp)) notify("Unable to open these records. " + e.message);
    }
  }
  function render(frame, previous, next) {
    const s = subject,
      e = items[index],
      c = frame?.cities.find((t) => t.tile === e.tile && t.n);
    const impact = e?.impact;
    const change = (a, b, format = fmt) => format(a) + " → " + format(b);
    const stats = () => {
      const last = next ?? frame;
      const [a, b] = compare(previous, last, e.tile);
      return `<h3>${c?.name ?? "Region " + e.tile} · ${previous.year} → ${last.year}</h3>${grid(
        [
          ["People", change(a.people, b.people)],
          ["Homes", change(a.homes, b.homes)],
          ["Discoveries", change(a.advances, b.advances)],
          [
            "Rule",
            a.realm === b.realm ? b.realm : change(a.realm, b.realm, String),
          ],
        ],
      )}${b.leader ? `<p>${b.leader} · ${b.creed}</p>` : ""}`;
    };
    const controls = sample
      ? ""
      : `<details><summary>${genres[genre]} · Years ${from} – ${to}</summary>
     <select id="genre" aria-label="Story type">${genres.map((g, i) => `<option value="${i}" ${genre === i ? "selected" : ""}>${g}</option>`).join("")}</select>
     <div class="grid"><label>From<input id="from" type="number" value="${from}" min="0"></label><label>Through<input id="to" type="number" value="${to}" min="0"></label></div>
     ${action("Update film", "doc-filter")}</details>`;
    panel(
      sample ? "Sample / Read only" : "Timeline / Documentary",
      `<h2>${escape(s.name)}</h2>${s.city != null ? pin(s) : ""}${controls}
    ${
      !e
        ? "<p>No highlights in this interval. Try a different subject or a longer period.</p>"
        : `
    <div class="scene-card">
    <small>${index + 1} / ${items.length} &nbsp; · &nbsp; Year ${e.year} &nbsp; · &nbsp; ${e.kind}</small>
    <p>${e.text.replace(/\d{4,}/g, (n) => fmt(+n))}</p><small>Map · Year ${frame.year}${!sample && !frame.land?.length ? " · present terrain" : ""}</small>
    </div>
    <input id="film-index" aria-label="Chapter" type="range" min="0" max="${items.length - 1}" value="${index}">
    <div class="film-controls">${action("◀", "doc-prev")}${action(playing ? "Pause" : "Play", "doc-play")}${action("▶", "doc-next")}${action(ground ? "Map" : "Ground", "doc-view")}</div>
    ${
      impact
        ? `${next ? `<button class="map-swap" data-action="doc-after">${after ? "Before · Year " + previous.year : "After · Year " + next.year} ↔</button>` : ""}<h3>Immediate impact</h3>${grid(
            [
              ["Population", change(impact.before[0], impact.after[0])],
              ["Damage", change(impact.before[1], impact.after[1], pct)],
              ["Wealth", change(impact.before[2], impact.after[2], Math.round)],
              ["Lives lost", fmt(impact.before[0] - impact.after[0])],
            ],
          )}`
        : ""
    }
    ${stats()}
    ${e.figure ? `<p>Recorded figure · ${e.figure}<br>Heirloom · ${e.relic}</p>` : ""}`
    }
    ${pair(action("Following", "doc-home"), action("Back to live", "return"))}
    ${e && !sample ? action("Inspect region", "go" + e.tile) : ""}
    <h3>Chapters</h3>
    ${items.map((item, i) => row("Year " + item.year + " · " + item.kind, item.text, "doc-scene-" + i)).join("")}`,
      "annals",
    );
    if (e) {
      $("film-index").oninput = (event) => {
        stop();
        scene(+event.target.value);
      };
      $("content")
        .querySelector('[data-action="doc-scene-' + index + '"]')
        .classList.add("active");
    }
    $("drawer").scrollTop = 0;
  }
  async function scene(i) {
    clearTimeout(timer);
    const stamp = ++seq;
    const pos = (i + items.length) % items.length,
      e = items[pos];
    if (pos !== index) after = false;
    const frame = e.frame ?? (await get("timeline?year=" + e.year));
    if (invalid(stamp)) return;
    if (!frame) {
      stop();
      return notify("No earlier map for this event");
    }
    const previous =
      e.impact && frame.year < e.year
        ? frame
        : sample
          ? items[Math.max(0, pos - 1)].frame
          : frame.year
            ? await get("timeline?year=" + (frame.year - 1))
            : frame;
    const later = !e.impact
      ? null
      : sample
        ? e.after
        : frame.year === e.year
          ? frame
          : await get("timeline?year=" + Math.ceil(e.year / 5) * 5);
    const next =
      later?.year >= e.year && previous && later.year > previous.year
        ? later
        : null;
    const view = next ? (after ? next : previous) : frame;
    if (invalid(stamp)) return;
    index = pos;
    if (index === items.length - 1) stop();
    render(view, previous ?? frame, next);
    show(view, e.tile, ground);
    if (playing)
      timer = setTimeout(
        () =>
          scene(index + 1).catch(() => {
            stop();
            notify("Playback stopped. Could not load the next map.");
          }),
        5000,
      );
  }
  async function handle(a) {
    const [_, cmd, arg] = a.split("-");
    const { live, selected } = read(),
      i = live.cities.findIndex((c) => c.n && c.tile === selected);
    if (cmd === "home") return shelf();
    if (cmd === "world")
      return begin({ kind: "world", name: "World highlights" });
    if (cmd === "away")
      return begin({ kind: "world", name: "While away" }, false, true);
    if (cmd === "sample")
      return begin({ kind: "sample", name: "Arana and the sea" }, true);
    if (cmd === "choice") return cityFilm(+$("subject").value);
    if (cmd === "family") return family(+$("subject").value);
    if (cmd === "city" && i >= 0) return cityFilm(i);
    if (cmd === "nation" && i >= 0)
      return cityFilm(live.cities[i].nation, true);
    if (cmd === "court" && i >= 0) return family(i);
    if (cmd === "ruler" && i >= 0) {
      const name = live.cities[i].leader;
      return dossier({ kind: "ruler", city: i, id: name, name });
    }
    if (cmd === "person") {
      const id = +arg,
        record = await get("person/" + id);
      if (!record) return notify("Individual record unavailable");
      const name =
        read().town?.userData.day?.list.find((r) => r.id === id)?.name ??
        "Person " + id;
      return dossier({ kind: "person", city: record.city, id, name });
    }
    if (cmd === "street") {
      const s = subject;
      if (read().history) restore();
      await select(live.cities[s.city].tile, true);
      return follow(s.id);
    }
    if (cmd === "drop") {
      toggle(pins[arg]);
      return shelf();
    }
    if (cmd === "open") {
      const s = pins[arg];
      if (s.kind === "nation") return cityFilm(s.city, true);
      return s.kind === "city" ? begin(s) : dossier(s);
    }
    if (cmd === "pin") {
      toggle(subject);
      $("content").querySelector('[data-action="doc-pin"]').textContent =
        pinned(subject) ? "Unfollow" : "＋ Follow";
      return;
    }
    if (cmd === "life") return begin(subject);
    if (cmd === "hometown") return cityFilm(subject.city);
    if (cmd === "filter") {
      const start = +$("from").value,
        end = +$("to").value;
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < 0 ||
        start > end ||
        end > live.year
      )
        return notify("Choose years between 0 and " + live.year);
      from = start;
      to = end;
      genre = +$("genre").value;
      return load();
    }
    if (cmd === "play") {
      if (playing) {
        stop();
        $("content").querySelector('[data-action="doc-play"]').textContent =
          "Play";
        return;
      }
      playing = true;
      return scene(index === items.length - 1 ? 0 : index);
    }
    stop();
    if (cmd === "after") {
      after = !after;
      return scene(index);
    }
    if (cmd === "view") {
      ground = !ground;
      return scene(index);
    }
    if (cmd === "scene") return scene(+arg);
    if (cmd === "next" || cmd === "prev")
      return scene(index + (cmd === "next" ? 1 : -1));
  }
  return { close, handle, shelf };
}
