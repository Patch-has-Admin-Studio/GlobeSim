import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bankX, branch, frontX } from "../frontend/field.js";
import { dispatch } from "../frontend/operations.js";
const frames = JSON.parse(
  readFileSync(new URL("../frontend/sample-battle.json", import.meta.url)),
);
test("recording has annual losses, territory and a siege", () => {
  assert.equal(frames.length, 7);
  for (const [j, w] of frames.entries()) {
    assert.equal(w.year, 2030 + j);
    assert.ok(w.fronts.every((v) => Math.abs(frontX(v)) <= 38));
    for (const [k, unit] of w.theater.commands.entries()) {
      assert.equal(
        unit.casualties.reduce((sum, n) => sum + n, 0),
        w.losses[k] - (frames[j - 1]?.losses[k] || 0),
      );
      assert.equal(unit.sources.length, unit.supply_bases.length);
    }
    const story = dispatch(w, frames[j - 1], w.impact);
    assert.doesNotMatch(story, /NaN|undefined/);
    if (j === 6) assert.match(story, /Lorune took Pelis/);
  }
  assert.ok(frames.at(-1).theater.commands[0].besieged);
});
test("formations follow their terrain, including when they pass the river", () => {
  const cmd = { navy: true, armor: true };
  assert.equal(branch("Strait", cmd), "Fleet");
  assert.equal(branch("Strait", { navy: false }), "Shore guard");
  assert.equal(branch("Road", cmd), "Armor");
  assert.equal(branch("Mountain pass", cmd), "Infantry");
  for (const s of [-1, 1]) {
    const z = 17,
      river = 7 * Math.sin(z * 0.12);
    assert.ok(Math.abs(bankX(river, z, s, true) - river) > 3);
    assert.equal(bankX(-24, z, s, true), -24);
    assert.equal(bankX(0, 0, s, true), 0);
    assert.equal(bankX(river, z, s, false), river);
  }
});
