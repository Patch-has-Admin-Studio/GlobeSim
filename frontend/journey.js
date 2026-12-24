const km = (n) => Math.round(n).toLocaleString("en-US") + " km";
const effects = {
  contact: "Contact",
  trade: "Cargo capacity",
  military: "Attacker supply",
};

// The route length is physical distance. Cost is its terrain-adjusted equivalent.
export function journeyInfo(journey, kind) {
  if (!Number.isFinite(journey?.km)) return;
  const terrain =
    [
      journey.mountains && "Mountains",
      journey.river && "River",
      journey.sea && "Sea",
    ]
      .filter(Boolean)
      .join(" · ") || "Overland";
  const distance = km(journey.km) + " by route";
  const cost = Number.isFinite(journey.cost)
    ? km(journey.cost) + " effective"
    : "";
  const change = Math.round((journey[kind] - 1) * 100);
  const effect = Number.isFinite(change)
    ? effects[kind] +
      (change
        ? (change < 0 ? " −" : " +") + Math.abs(change) + "%"
        : " unchanged")
    : "";
  return { terrain, distance, cost, effect };
}

export function journeyLine(report, kind) {
  const info = journeyInfo(report?.journey, kind);
  if (kind === "military" && report?.blocked) {
    const reason = report.journey?.sea
      ? "The attacker needs sailing to cross the sea."
      : "No passable route for the attacking force.";
    const route = info ? info.distance + " · " + info.terrain + "<br>" : "";
    return `<span class="journey blocked">${route}${reason} Supply cut.</span>`;
  }
  if (!info) return "";
  const { terrain, distance, cost, effect } = info;
  const works = report.journey.works || [];
  const fees =
    kind !== "military" && report.journey.tolls?.length
      ? "Transit " +
        report.journey.tolls.map(([, rate]) => rate + "%").join(" + ")
      : "";
  const assets = [...works, fees].filter(Boolean).join(" · ");
  return `<span class="journey">${[distance, cost].filter(Boolean).join(" · ")}<br>${terrain}${effect ? ` · <b>${effect}</b>` : ""}${assets ? "<br>" + assets : ""}</span>`;
}
