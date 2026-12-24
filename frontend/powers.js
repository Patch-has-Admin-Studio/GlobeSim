// One server catalogue. Preview runs the command on an isolated snapshot.
export function miracles({ read, $, get, action, panel, notify, aim }) {
  let entries = null,
    preview = null,
    pending = null,
    token = 0,
    menuScroll = 0;
  const fmt = (n) => n.toLocaleString("en-US"),
    guard = () => read().mode === "powers" && !read().history;
  const api = async (path, body) => {
    const res = await fetch("/api/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw Error(await res.text());
    return res.json();
  };
  async function menu(back = false) {
    const { state: s, selected: v, history } = read();
    if (history) return notify("Return to live to use divine powers");
    const id = ++token;
    pending = preview = null;
    const i = s.cities.findIndex((c) => c.n && c.tile === v),
      town = s.cities[i];
    if (!entries) {
      panel(
        "Intervention",
        "<h2>Divine powers</h2><p>Loading the guide…</p>",
        "powers",
      );
      try {
        entries = await get("powers");
      } catch (e) {
        return notify(e.message);
      }
      if (!guard() || id !== token) return;
    }
    const target =
      town?.name ??
      (v == null ? "Choose a region on the globe" : "Region " + v);
    const historyList =
      s.land?.past
        .filter((n) => n.subject === "Intervention")
        .reverse()
        .slice(0, 8) ?? [];
    panel(
      "Intervention",
      `<div class="powers-ui"><h2>Divine powers</h2><p>${target} · Preview a change before applying it.</p>
   <button class="primary" data-action="brush">Terrain studio · Preview a brush</button>
   ${
     town
       ? `<details><summary>Direct aid or declare war</summary><select aria-label="Target settlement" id="counterparty">${s.cities.map((c, k) => (c.n && k !== i ? `<option value="${k}">${c.name} · ${fmt(c.n)}</option>` : "")).join("")}</select>
   <p>Send a quarter of the town’s food and timber reserves or declare war on an available foreign town.</p><div class="grid">${action("Send relief", "relief")}${action("Start war", "target-war")}</div></details>`
       : ""
   }
   <input id="find-power" placeholder="Find a power or effect" aria-label="Find a power or effect" type="search">
   ${[...new Set(entries.map((x) => x[0]))]
     .map(
       (group) =>
         `<section><h3>${group}</h3>${entries
           .map(([g, name, type, period, desc], k) => {
             if (g !== group) return "";
             const why =
               v == null
                 ? "Select a region"
                 : type !== "region" && !town
                   ? "Requires a town"
                   : null;
             return `<button class="power-card" data-action="power-${k}" ${why ? "disabled" : ""}><b>${name} ↗</b><small>${why || period}</small><span>${desc}</span></button>`;
           })
           .join("")}</section>`,
     )
     .join("")}
   <h3>Recent interventions</h3>${historyList.map((n) => action(n.year + " · " + n.text, "go" + n.tile)).join("") || "<p>New powers used here will appear in this history.</p>"}</div>`,
      "powers",
    );
    $("find-power").oninput = (e) => {
      const q = e.target.value.trim().toLowerCase();
      for (const section of $("content").querySelectorAll(
        ".powers-ui section",
      )) {
        for (const btn of section.querySelectorAll("button"))
          btn.hidden = !btn.textContent.toLowerCase().includes(q);
        section.hidden = !section.querySelector("button:not([hidden])");
      }
    };
    $("drawer").scrollTop = back ? menuScroll : 0;
  }
  async function handle(code) {
    if (!guard()) return;
    if (code === "back") return menu(true);
    if (code === "apply" && pending && preview) {
      const req = pending;
      pending = preview = null;
      $("apply-power").disabled = true;
      try {
        await api("intervene", req);
        notify(req.name + " recorded in the chronicle");
      } catch (e) {
        notify(e.message);
      }
      if (guard()) return menu(true);
      return;
    }
    const id = ++token,
      { state: s, selected: tile } = read();
    if (code !== "target") menuScroll = $("drawer").scrollTop;
    const k =
      code === "target"
        ? Number($("chosen-power").dataset.index)
        : Number(code);
    const [group, name, type, period, desc] = entries[k];
    const origin = s.cities.find((c) => c.n && c.tile === tile);
    let target = code === "target" ? Number($("power-dest").value) : null;
    const needs = type === "route" || type === "foreign";
    const choices = needs
      ? s.cities.flatMap((c, i) =>
          c.n &&
          c !== origin &&
          (type !== "foreign" || origin.nation !== c.nation)
            ? [i]
            : [],
        )
      : [];
    if (needs && target == null) target = choices[0] ?? null;
    preview = pending = null;
    panel(
      "Preview · " + s.year,
      `<div class="powers-ui" id="chosen-power" data-index="${k}">${action("‹ All powers", "power-back")}<h2>${name}</h2>
   <small>${origin?.name ?? "Region " + tile} · ${period}</small><p>${desc}</p>
   ${needs ? `<label>Destination<select id="power-dest">${choices.map((i) => `<option value="${i}" ${target === i ? "selected" : ""}>${s.cities[i].name} · ${fmt(s.cities[i].n)}</option>`).join("")}</select></label>` : ""}
   <div id="effect"><p>Checking this target…</p></div></div>`,
      "powers",
    );
    $("drawer").scrollTop = 0;
    if (needs) $("power-dest").onchange = () => handle("target");
    const request = { name, tile, target, year: s.year, revision: s.revision };
    try {
      const p = await api("preview", request);
      if (!guard() || id !== token || !$("effect")) return;
      preview = p;
      pending = request;
      aim(tile, p.tiles.length > 20 ? 0.55 : 0.18);
      $("effect").innerHTML =
        `<article class="border-story"><small>Projected · ${p.tiles.length} regions</small>
      ${p.towns.map(([c, a, b, , country]) => `<p><b>${c} · ${country}</b> · ${fmt(a)}${a !== b ? " → " + fmt(b) : " residents"}</p>`).join("")}
      ${p.height[0] !== p.height[1] ? `<p>Elevation · ${Math.round(p.height[0])} → ${Math.round(p.height[1])} m</p>` : ""}
      <p>${p.routes} trade routes cross this area</p>${p.wars[0] !== p.wars[1] ? `<p>Wars · ${p.wars[0]} → ${p.wars[1]}</p>` : ""}
      ${p.events
        .filter((x) => !x.includes("in region"))
        .slice(0, 3)
        .map((x) => `<p>${x}</p>`)
        .join("")}</article>
      <p>Applies to year ${s.year} only. The change will be recorded in the live world.</p>
      <div class="grid">${action("Cancel", "power-back")}<button class="primary" id="apply-power" data-action="power-apply">Apply power</button></div>`;
    } catch (e) {
      if (guard() && id === token && $("effect"))
        $("effect").textContent = e.message;
    }
  }
  return {
    menu,
    handle,
    refresh() {
      if (
        pending &&
        (read().state.year !== pending.year ||
          read().state.revision !== pending.revision)
      ) {
        pending = preview = null;
        if ($("effect"))
          $("effect").innerHTML =
            "<p>The world has moved on.</p>" +
            action(
              "Update preview",
              "power-" + $("chosen-power").dataset.index,
            );
      }
    },
    active: () => !!preview,
    draw(ctx, project) {
      if (!preview) return;
      ctx.save();
      ctx.fillStyle = "#fed57377";
      ctx.strokeStyle = "#ffdb81";
      ctx.lineWidth = 2;
      for (const v of preview.tiles) {
        const p = project(v);
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, preview.tiles.length > 10 ? 10 : 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    },
  };
}
