// Nation IDs identify founding towns. The government can move without
// changing its name or the ID used by treaties, wars and older recordings.
const indexes = new WeakMap();
function nation(state, id) {
  const nations = state.diplomacy?.nations;
  if (!nations) return;
  if (!indexes.has(nations))
    indexes.set(nations, new Map(nations.map((n) => [n.id, n])));
  return indexes.get(nations).get(id);
}

export function countryName(state, id) {
  return nation(state, id)?.name || state.cities[id]?.name || "Independent";
}

export function capitalIndex(state, id) {
  if (id == null) return;
  const seat = nation(state, id)?.capital;
  if (seat != null && state.cities[seat]) return seat;
  // The earliest atlas frames predate diplomacy reports.
  const founder = state.cities[id];
  if (founder?.n && founder.nation === id) return id;
  let best;
  state.cities.forEach((c, i) => {
    if (c.nation === id && c.n > (state.cities[best]?.n ?? 0)) best = i;
  });
  return best;
}

export function isCapital(state, city) {
  const c = typeof city === "number" ? state.cities[city] : city;
  return !!c && state.cities[capitalIndex(state, c.nation)] === c;
}

export function settlementLabel(state, c) {
  const country = countryName(state, c.nation);
  return (
    (isCapital(state, c) ? "★ " : "") +
    c.name +
    (country === c.name ? "" : " · " + country)
  );
}

export function campaignCountries(state, war) {
  return war.sides.map((i, k) =>
    countryName(
      state,
      war.coalition?.[k ? "b" : "a"] ??
        war.impact?.[k]?.nation ??
        state.cities[i]?.nation,
    ),
  );
}
