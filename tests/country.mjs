import { test } from "node:test";
import assert from "node:assert/strict";
import {
  capitalIndex,
  countryName,
  isCapital,
  campaignCountries,
} from "../frontend/country.js";

function snapshot() {
  // Arana has fallen to Dunath. Its former government now sits in Corel.
  return {
    year: 2450,
    cities: [
      { name: "Arana", nation: 3, n: 24600, tile: 31895 },
      { name: "Belos", nation: 0, n: 4200, tile: 36033 },
      { name: "Corel", nation: 0, n: 8400, tile: 20180 },
      { name: "Dunath", nation: 3, n: 8000, tile: 36845 },
      { name: "Elora", nation: 0, n: 0, tile: 16577 },
    ],
    diplomacy: {
      nations: [
        { id: 0, name: "Arana Confederation", capital: 2, cities: 2 },
        { id: 3, name: "Dunath", capital: 3, cities: 2 },
      ],
    },
  };
}

test("a town displays the country it belongs to and only its seat is a capital", () => {
  const s = snapshot();
  const [arana, belos, corel, dunath, ruins] = s.cities;
  assert.equal(countryName(s, belos.nation), "Arana Confederation");
  assert.equal(countryName(s, arana.nation), "Dunath");
  assert.equal(capitalIndex(s, 0), 2);
  assert.equal(capitalIndex(s, 3), 3);
  assert.equal(isCapital(s, corel), true);
  assert.equal(isCapital(s, dunath), true);
  for (const town of [arana, belos, ruins])
    assert.equal(isCapital(s, town), false);
});

test("older snapshots prefer a living founder, then the largest remaining town", () => {
  const s = snapshot();
  delete s.diplomacy;
  assert.equal(countryName(s, 0), "Arana");
  assert.equal(capitalIndex(s, 0), 2);
  assert.equal(capitalIndex(s, 3), 3);
  assert.equal(isCapital(s, s.cities[2]), true);
  s.cities[0].nation = 0;
  s.cities[0].n = 64;
  assert.equal(capitalIndex(s, 0), 0);
  assert.equal(isCapital(s, 0), true);
  assert.equal(isCapital(s, s.cities[2]), false);
  s.cities[0].n = 0;
  assert.equal(capitalIndex(s, 0), 2);
  s.cities[1].n = s.cities[2].n = 0;
  assert.equal(capitalIndex(s, 0), undefined);
  assert.equal(countryName(s, 99), "Independent");
});

test("recorded campaigns retain both original countries after a conquest", () => {
  const s = snapshot();
  const war = {
    sides: [3, 0],
    coalition: { a: 3, b: 0, sides: [3, 0], started: 2440 },
  };
  assert.deepEqual(campaignCountries(s, war), [
    "Dunath",
    "Arana Confederation",
  ]);
  const recorded = { sides: [3, 0], impact: [{ nation: 3 }, { nation: 0 }] };
  assert.deepEqual(campaignCountries(s, recorded), [
    "Dunath",
    "Arana Confederation",
  ]);
  assert.deepEqual(campaignCountries(s, { sides: [1, 3] }), [
    "Arana Confederation",
    "Dunath",
  ]);
});
