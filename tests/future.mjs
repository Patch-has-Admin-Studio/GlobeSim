import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeSpace } from "../frontend/future.js";

test("sample census counts settlers and passengers exactly once", () => {
  const sample = JSON.parse(
    readFileSync(new URL("../frontend/expedition.json", import.meta.url)),
  );
  const data = decodeSpace(sample);
  const residents = data.posts.reduce((n, p) => n + p.n, 0);
  const traveling = data.flights.reduce((n, f) => n + f.crew, 0);
  assert.equal(residents + traveling, data.population);
  assert.equal(data.population, 106228);
  assert.equal(
    new Set(data.posts.filter((p) => p.n).map((p) => p.dest)).size,
    4,
  );
  for (const r of [...data.posts, ...data.flights]) {
    assert.ok(sample.cities[r.home].name);
    assert.ok(r.parts >= 0 && r.food >= 0);
  }
  assert.ok(
    data.flights.every((f) => f.sent <= sample.year && f.due > sample.year),
  );
  assert.ok(data.posts.some((p) => p.output < p.demand && p.n > 0));
  assert.ok(data.posts.some((p) => p.returned > 0));
});
test("old atlas records remain readable without colony data", () => {
  const old = decodeSpace({ year: 40, cities: [{ orbit: 7, probes: 1 }] });
  assert.equal(old.population, 0);
  assert.equal(old.launches, 7);
  assert.equal(old.probes, 1);
  assert.deepEqual(old.posts, []);
});
