import { test } from "node:test";
import assert from "node:assert/strict";
import { colonies, options, layout } from "../frontend/colonial.js";
const s = {
  year: 3000,
  cities: [{ name: "Arana" }, { name: "Corel" }],
  space: {
    settlements: [
      [0, 0, 420, 2730, 0, 91, 306, 201, 301, 200, 50, false, 420, 7],
      [1, 3, 660, 2890, 0, 96, 440, 33, 240, 238, 0, false, 660, 5],
      [1, 0, 0, 2490, 2555, 0, 0, 0, 0, 0, 0, true, 420, 10],
    ],
  },
  colonial: {
    posts: [
      {
        id: 7,
        loyalty: 0.55,
        partner: 0,
        food: -0.4,
        parts: 0.15,
        blockade: 3000,
      },
      {
        id: 0,
        loyalty: 0.22,
        partner: 7,
        food: 0.4,
        parts: -0.15,
        blockade: 3001,
      },
      { id: 4 },
    ],
  },
};
test("political records attach by colony id, preserve cargo stocks and exclude ruins", () => {
  const [a, b, ...rest] = colonies(s);
  assert.deepEqual(rest, []);
  assert.equal(a.id, 0);
  assert.equal(a.name, "Arana · Low orbit");
  assert.equal(a.blocked, true);
  assert.equal(b.blocked, false);
  assert.equal(a.stock, 2.01);
  assert.equal(a.parts, -0.15);
  assert.equal(b.rations, 4.4);
  assert.equal(b.food, -0.4);
  assert.deepEqual(colonies({ ...s, colonial: undefined }), []);
});
test("allies cannot attack one another, and only independent governments can federate", () => {
  const [a, b] = colonies(s);
  const allowed = () => options(a, b).map(([cmd]) => cmd);
  assert(!allowed().includes("Trade"));
  assert(!allowed().includes("Federate"));
  a.ally = b.id;
  b.ally = a.id;
  assert(!allowed().includes("War"));
  assert(allowed().includes("Betray"));
  a.independent = b.independent = 2999;
  assert(allowed().includes("Federate"));
  assert(!allowed().includes("Levy"));
  a.federation = b.federation = 0;
  assert(!allowed().includes("Federate"));
});
test("large sector diagrams retain all direct relationships and bound plotted points", () => {
  const posts = Array.from({ length: 3840 }, (_, id) => ({
    id,
    dest: id % 4,
    loyalty: 0.8,
  }));
  const p = posts.at(-1);
  Object.assign(p, { enemy: 3835, partner: 3824, ally: 3810 });
  const { points, totals } = layout(posts, p, "Conflict");
  assert.deepEqual(totals, [960, 960, 960, 960]);
  assert.equal(points.size, 4 * 88);
  for (const id of [p.id, p.ally, p.enemy, p.partner]) assert(points.has(id));
  for (const { x, y } of points.values())
    assert(x > 0 && y > 0 && x < 880 && y < 625);
});
