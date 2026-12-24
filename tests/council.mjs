import test from "node:test";
import assert from "node:assert/strict";
import { council, flag, mapKey } from "../frontend/council.js";
import { transport } from "../frontend/links.js";

test("the map key follows the selected council activity", () => {
  assert.match(mapKey("nation"), /Claim/);
  assert.doesNotMatch(mapKey("nation"), /Closed/);
  assert.match(mapKey("corridors"), /Crossing/);
  assert.match(mapKey("frontiers"), /Expedition/);
  assert.equal(mapKey("press"), "");
});

test("banners use the saved colors, symbol and country", () => {
  const state = {
    colors: ["#622", "#392", "#fea"],
    name: "Dovedor",
    symbol: 5,
  };
  const svg = flag(state);
  for (const c of state.colors) assert.ok(svg.includes(c));
  assert.match(svg, /Flag of Dovedor/);
  assert.notEqual(svg, flag({ ...state, symbol: 0 }));
});

test("old archives and empty worlds cannot issue orders", async () => {
  let warning = "";
  const old = council({
    read: () => ({ state: {}, history: true }),
    notify: (text) => {
      warning = text;
    },
  });
  old.start();
  assert.match(warning, /national records/);
  await old.enact({});
  transport({}, {}, {}, null, 0);
});

test("projection clips hidden portions of shipping lanes and saves drawing settings", () => {
  const calls = [];
  const c = new Proxy(
    {},
    {
      get:
        (_, name) =>
        (...args) =>
          calls.push([name, ...args]),
    },
  );
  const data = {
    cities: [{ nation: 0 }, { nation: 1 }],
    routes: [],
    corridors: {
      links: [{ a: 0, b: 1, path: [0, 1, 2, 3], port: true }],
      freight: [],
      chokes: [],
    },
    realms: { bonds: [] },
  };
  transport(
    c,
    data,
    { tab: "corridors", i: 0 },
    (id) => (id === 2 ? null : { x: id, y: 1 }),
    0,
  );
  assert.deepEqual(
    calls.filter((x) => x[0] === "lineTo").map((x) => x[1]),
    [1, 1],
  );
  assert.equal(calls[0][0], "save");
  assert.equal(calls.at(-1)[0], "restore");
});
