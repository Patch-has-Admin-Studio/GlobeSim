import {
  fitRegion,
  DETAIL_LIMIT,
  UNIT,
  clampPan,
  clearTerrain,
} from "./region.js";
import { shoreRotation } from "./bearing.js";
import {
  campaignCountries,
  capitalIndex,
  countryName,
  isCapital,
  settlementLabel,
} from "./country.js";
import { loadMesh, touchZoom } from "./mesh.js";
import { embassy } from "./diplomacy.js";
import { colonial } from "./colonial.js";
import { brush } from "./brush.js";
import { annals, historicalWorld } from "./annals.js";
import { future } from "./future.js";
import { court } from "./court.js";
import { operations } from "./operations.js";
import { observatory } from "./observatory.js";
import { explorer } from "./explorer.js";
import { cloudDeck, reflections } from "./sky.js";
import * as T from "./vendor/three.module.js";
import { terrain, atmosphere, radius } from "./terrain.js";
import { city } from "./city.js";
import { frontBrief, remembrance } from "./front.js";
import { campaignMap } from "./strategy.js";
import { miracles } from "./powers.js";
import { district } from "./marches.js";
import { council } from "./council.js";
import { transport } from "./links.js";
import { journeyLine } from "./journey.js";
import {
  transportMap,
  alignment,
  roadGuide,
  roadSummary,
  roadDetail,
  routeDetail,
  graph,
} from "./transport.js";
import { territory } from "./territory.js";
const $ = (s) => document.querySelector("#" + s),
  get = async (path) => {
    if (
      path.startsWith("timeline?start=") &&
      state?.dipSample &&
      state.samples[path]
    )
      return state.samples[path];
    const response = await fetch("/api/" + path);
    if (!response.ok) throw Error("Unable to load " + path);
    const data = await response.json();
    if (data && path.startsWith("timeline?year=")) {
      data.land = new Uint8Array(
        await (await fetch("/api/land/" + data.year)).arrayBuffer(),
      );
    }
    return data;
  },
  fmt = (n) => n.toLocaleString("en-US");
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(40, 1, 0.001, 10);
const mobile =
  matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 1;
const renderer = new T.WebGLRenderer({ canvas: $("sky"), antialias: !mobile });
renderer.setClearColor(0x030811);
const V = T.Vector3,
  axis = new V(0, 1, 0);
let historyMode = false,
  theme = "Political",
  lightMode = 0,
  weather = true,
  paths = true;
const view = {
  mobile: { value: mobile },
  layer: { value: 0 },
  day: { value: 1 },
  weather: { value: true },
  clock: { value: 0 },
  zoom: { value: 2.5 },
  year: { value: 0 },
  political: { value: true },
  territories: { value: null },
  sites: { value: null },
};
const light = new T.DirectionalLight(0xffecd2, 2.15);
const skyLight = new T.HemisphereLight(0xdbeaff, 0xd9c7ad, 1.5);
scene.add(light, light.target, skyLight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
light.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
light.shadow.bias = -0.00045;
light.shadow.normalBias = 0.00000019;

const stars = new T.BufferGeometry().setFromPoints(
  Array.from({ length: 3800 }, () =>
    new V().randomDirection().multiplyScalar(5),
  ),
);
scene.add(
  new T.Points(stars, new T.PointsMaterial({ color: 0x7187a8, size: 0.006 })),
);
function fit() {
  camera.aspect = innerWidth / innerHeight;
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.2 : 1.7));
  camera.updateProjectionMatrix();
}
fit();
function homeDistance() {
  return Math.max(
    2.52,
    1.065 / Math.sin(Math.atan(Math.tan(Math.PI / 9) * camera.aspect)) - 1,
  );
}
let [world, state] = await Promise.all([loadMesh(), get("state")]);
fit();
let live = state,
  liveWorld = world;
function surface(next) {
  if (world === next) return;
  world = next;
  dispose(planet);
  planet = terrain(world, view);
  scene.add(planet);
}
let planet = terrain(world, view),
  halo = atmosphere(view),
  town,
  detail,
  mode = "",
  selected = null,
  revision = state.revision;
const clouds = cloudDeck(view),
  reflectWater = reflections();
scene.add(planet, halo, clouds);
const point = (id) => new V(...world.points[id].slice(0, 3)),
  height = (id) => radius(world.points[id][3]);
const inhabited = (id) => state.cities.find((c) => c.tile === id && c.n);
const start = state.cities.find((c) => c.n)?.tile ?? 0;
let target = point(start),
  normal = target.clone(),
  distance = homeDistance(),
  goal = distance,
  showNames = true,
  showRoutes = true;
onresize = () => {
  const orbit = goal === homeDistance();
  fit();
  if (orbit) goal = homeDistance();
};
let azimuth = 0,
  touring = null;
const orientation = new T.Quaternion(),
  center = new V(),
  offset = new V(),
  pan = new V();
function dispose(obj) {
  if (!obj) return;
  scene.remove(obj);
  obj.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    o.geometry?.dispose();
    o.material?.dispose();
  });
}
let focusCapital = null;
let labelBoxes = [],
  labelKey = "",
  markers = [];
function redraw() {
  labelKey = "";
  markers = [];
  $("labels").replaceChildren();
  for (const { c, capital } of state.cities
    .filter((c) => c.n)
    .map((c) => ({ c, capital: isCapital(state, c) }))
    .sort((a, b) => Number(b.capital) - Number(a.capital) || b.c.n - a.c.n)) {
    const country = countryName(state, c.nation);
    const subtitle = capital && country !== c.name;
    const btn = document.createElement("button");
    btn.className = capital ? "tag capital" : "tag";
    const townName = document.createElement("span");
    townName.textContent = c.name;
    btn.append(townName);
    if (subtitle) {
      const label = document.createElement("span");
      label.className = "tag-country";
      label.textContent = country;
      btn.append(label);
    }
    btn.title =
      country === c.name
        ? c.name + (capital ? " · Capital" : "")
        : c.name + (capital ? " · Capital of " : " · ") + country;
    btn.setAttribute("aria-label", btn.title);
    // Bound label boxes without doing layout reads on every camera frame.
    const width = Math.min(
      144,
      Math.max(
        c.name.length * 8 + (capital ? 36 : 22),
        subtitle ? country.length * 7 + 22 : 0,
      ),
    );
    btn.style.maxWidth = width + "px";
    btn.dataset.id = c.tile;
    btn.onclick = () =>
      mode === "brush"
        ? editor.add(c.tile)
        : mode === "diplomacy"
          ? diplomats.pick(c.nation)
          : select(c.tile, true);
    btn.hidden = true;
    markers.push({
      btn,
      p: point(c.tile),
      h: height(c.tile),
      capital,
      half: width / 2,
      height: subtitle ? 48 : mobile ? 40 : 34,
    });
    $("labels").append(btn);
  }
  paintTerritory();
}
const highways = transportMap();
let roadFocus = null;
function showWay(road, fly = true) {
  roadFocus = road;
  const { a, b, trip, type } = road ?? {};
  const path = road
    ? trip
      ? graph(state)?.trips.find(
          (r) => r.a === a && r.b === b && (r.type ?? 0) === (type ?? 0),
        )?.journey?.path
      : [a, b]
    : null;
  if (road) road.path = path;
  if (fly) labelKey = "";
  if (fly && path?.length) {
    selected = null;
    dispose(town);
    town = null;
    pan.setScalar(0);
    const start = point(path[0]),
      end = point(path.at(-1));
    target = start.clone().lerp(end, 0.5).normalize();
    normal.copy(target);
    goal = Math.min(
      1.4,
      Math.max(0.057, start.distanceTo(end) * (mobile ? 3.8 : 2.6)),
    );
  }
  panel(
    road
      ? trip
        ? "Journey"
        : "Traffic census · " + state.year
      : "Network · " + state.year,
    road
      ? trip
        ? routeDetail(state, a, b, type)
        : roadDetail(state, a, b)
      : roadGuide(state),
    "roads",
  );
  if (fly) $("drawer").scrollTop = 0;
}
let tracingRoute = false;
function paintTerritory() {
  const k = tracingRoute || theme === "Transport" ? "Political" : theme;
  view.layer.value =
    k === "Political" ? 0 : k === "Climate" ? 2 : k === "Terrain" ? 3 : 1;
  territory(state, world, view, k);
}
let lastDraw = 0;
function animate(time) {
  requestAnimationFrame(animate);
  if (document.hidden || (mobile && time - lastDraw < 32)) return;
  const elapsed = Math.min(0.1, Math.max(0, (time - lastDraw) / 1000));
  lastDraw = time;
  const trace = mode === "diplomacy" && diplomats.tracing();
  if (trace !== tracingRoute) {
    tracingRoute = trace;
    paintTerritory();
  }
  if (mode === "colonial" && $("col-map")) return;
  if (mode === "diplomacy" && diplomats.network())
    return diplomats.draw(state, point, camera, normal, distance);
  if (lab.view || ops.view) {
    (lab.view || ops.view).render(time);
    return;
  }
  // Ease in log space so each zoom tier gets a visible transition.
  const speed = 1 - Math.exp(-elapsed * 10);
  const scale = Math.log(goal / distance);
  distance =
    Math.abs(scale) < 0.0001
      ? goal
      : distance * Math.exp(T.MathUtils.clamp(scale * speed, -1.35, 1.35));
  normal.lerp(target, speed).normalize();
  if (normal.distanceToSquared(target) < 1e-16) normal.copy(target);
  const focused =
    town &&
    selected !== null &&
    town.userData.tile === selected &&
    normal.dot(target) > 0.99999999 &&
    target.distanceToSquared(point(selected)) < 1e-12;
  const close = distance < DETAIL_LIMIT && focused;
  orientation.setFromUnitVectors(axis, normal);
  if (close)
    orientation.slerp(
      town.quaternion,
      1 - T.MathUtils.smoothstep(distance, 0.001, 0.0038),
    );
  const pitch = close
    ? Math.max(0, Math.min(1, (0.002 - distance) * 850)) *
      (mode === "tour" ? 0.72 : 0.995)
    : 0;
  center
    .copy(normal)
    .multiplyScalar(
      1 +
        (selected === null || tracingRoute
          ? 0
          : (height(selected) - 1 + 0.000015) * Math.max(0, 1 - distance * 4)),
    );
  if (close && mode === "follow" && town.userData.day) {
    const day = town.userData.day,
      r = day.list[day.follow];
    if (r?.pos) {
      pan.set(r.pos.x, 0.46, r.pos.z).multiplyScalar(UNIT);
      const el = $("street-clock");
      if (el) {
        const minutes = Math.floor(day.hour * 60);
        el.textContent =
          String(Math.floor(minutes / 60)).padStart(2, "0") +
          ":" +
          String(minutes % 60).padStart(2, "0") +
          "  /  " +
          r.pos.activity;
      }
    }
  }
  const panWeight = close
    ? 1 - T.MathUtils.smoothstep(distance, 0.002, DETAIL_LIMIT)
    : 0;
  if (close)
    center.addScaledVector(
      pan.clone().applyQuaternion(town.quaternion),
      panWeight,
    );
  const yaw = close
    ? azimuth * (1 - T.MathUtils.smoothstep(distance, 0.001, 0.0038))
    : 0;
  offset
    .set(0, Math.cos(pitch), Math.sin(pitch))
    .applyAxisAngle(axis, yaw)
    .applyQuaternion(orientation);
  if (close && town.userData.floor)
    clearTerrain(town, center, normal, pan, panWeight, offset, distance);
  camera.position.copy(center).addScaledVector(offset, distance);
  camera.up
    .set(0, Math.sin(pitch), -Math.cos(pitch))
    .applyAxisAngle(axis, yaw)
    .applyQuaternion(orientation);
  camera.lookAt(center);
  if (
    (mode === "region" ||
      mode === "roads" ||
      mode === "council" ||
      mode === "brush" ||
      mode === "diplomacy" ||
      mode === "annals" ||
      (close && ["tour", "follow", "ward", "site"].includes(mode))) &&
    innerWidth > 850
  ) {
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      $("drawer").offsetWidth * 0.45,
      0,
      innerWidth,
      innerHeight,
    );
  } else if (
    innerWidth <= 850 &&
    !$("drawer").hidden &&
    innerHeight > innerWidth
  ) {
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      0,
      Math.min(innerHeight * 0.18, $("drawer").offsetHeight * 0.5),
      innerWidth,
      innerHeight,
    );
  } else if (camera.view?.enabled) camera.clearViewOffset();
  // Keep neighboring towers out of close building inspections.
  const inspect = close && mode === "tour" && touring && distance < 0.00025;
  camera.near = inspect
    ? Math.max(
        distance * 0.003,
        distance - Math.max(2.12, 1.15 + touring.height * 0.46) * UNIT,
      )
    : distance * 0.003;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const day = [1, 0.57, 0.095][lightMode];
  view.day.value = day;
  view.weather.value = weather;
  light.castShadow = true;
  renderer.shadowMap.autoUpdate = !!close;
  light.intensity = day * 2.7;
  skyLight.intensity = 0.24 + day * 0.94;
  light.color.setHex(lightMode === 1 ? 0xffac71 : 0xfff2db);
  light.target.position.copy(center);
  light.position
    .copy(center)
    .addScaledVector(
      new V(-0.74, lightMode === 1 ? 0.34 : 1, 0.45).applyQuaternion(
        orientation,
      ),
      0.0012,
    );
  if (close) {
    const w = Math.max(0.00016, distance * 1.12);
    Object.assign(light.shadow.camera, {
      left: -w,
      right: w,
      bottom: -w,
      top: w,
      near: 0.000001,
      far: 0.006,
    });
    light.shadow.camera.updateProjectionMatrix();
    town.userData.run?.(time / 1000, day, weather);
  }

  view.clock.value = time / 1000;
  view.zoom.value = distance;
  view.year.value = state.year;
  clouds.visible = weather && distance > 0.129;
  if (town) town.visible = !!close;
  fitRegion(planet, camera, focused ? town : null, distance);
  scene.fog = close
    ? new T.FogExp2(
        lightMode === 2 ? 0x0e1830 : lightMode === 1 ? 0xcf927a : 0xb3c8d1,
        0.28 / distance,
      )
    : null;
  halo.visible = distance > 0.1;
  view.political.value = showRoutes || tracingRoute;
  const key = [
    showNames,
    focusCapital,
    mode,
    distance,
    ...normal.toArray(),
    innerWidth,
    innerHeight,
    camera.view?.enabled,
    camera.view?.offsetY,
  ].join("/");
  if (key !== labelKey) {
    labelKey = key;
    const occupied = (labelBoxes = []),
      pos = new V();
    const horizon = 1 / (1 + distance) + Math.min(0.018, distance * 0.25);
    const focusMarker =
      mode === "diplomacy"
        ? markers.find((m) => +m.btn.dataset.id === focusCapital)
        : null;
    const ends =
      mode === "roads" && roadFocus?.path?.length
        ? [roadFocus.path[0], roadFocus.path.at(-1)]
        : [];
    const endpoint = (m) => ends.includes(+m.btn.dataset.id);
    const ordered = focusMarker
      ? [focusMarker, ...markers.filter((m) => m !== focusMarker)]
      : ends.length
        ? [...markers.filter(endpoint), ...markers.filter((m) => !endpoint(m))]
        : markers;
    const legend =
      mode === "diplomacy"
        ? document.querySelector(".dip-key")?.getBoundingClientRect()
        : null;
    for (const { btn, p, h, capital, half, height } of ordered) {
      btn.classList.toggle("focus-capital", btn === focusMarker?.btn);
      btn.classList.toggle("road-end", ends.includes(+btn.dataset.id));
      let visible = false;
      if (
        showNames &&
        distance >= 0.007 &&
        p.dot(normal) >= horizon &&
        (mode !== "diplomacy" || capital)
      ) {
        pos.copy(p).multiplyScalar(h).project(camera);
        if (Math.abs(pos.x) <= 0.95 && Math.abs(pos.y) <= 0.85) {
          const x = ((pos.x + 1) * innerWidth) / 2,
            y = ((1 - pos.y) * innerHeight) / 2 - 6;
          if (
            x >= half + 2 &&
            x <= innerWidth - half - 2 &&
            !(
              legend &&
              x >= legend.left - half &&
              x <= legend.right + half &&
              y >= legend.top - 10 &&
              y <= legend.bottom + height
            ) &&
            !occupied.some(
              ([u, v, radius, above]) =>
                Math.abs(u - x) < half + radius + 6 &&
                y > v - above &&
                y < v + height,
            )
          ) {
            visible = true;
            occupied.push([x, y, half, height]);
            btn.style.left = Math.round(x) + "px";
            btn.style.top = Math.round(y) + "px";
          }
        }
      }
      if (btn.hidden === visible) btn.hidden = !visible;
    }
  }
  // Keep the lower-resolution globe below local streets on steep slopes.
  planet.scale.setScalar(
    close
      ? 1 - 0.00032 * (1 - T.MathUtils.smoothstep(distance, 0.0008, 0.005))
      : 1,
  );
  reflectWater(scene, renderer, camera, town, time / 1000, planet);
  renderer.render(scene, camera);
  const showPower = mode === "powers" && divine.active();
  const roadway =
    state.network && (paths || mode === "council")
      ? highways.frame(
          state,
          world,
          camera,
          normal,
          distance,
          mode === "roads" ? roadFocus?.path : null,
          mobile,
          labelBoxes,
        )
      : null;
  const network =
    (showPower || mode === "council") && distance > 0.013 && state.realms;
  if (network) {
    const overlay = $("tactics"),
      ctx = overlay.getContext("2d");
    if (overlay.width !== innerWidth || overlay.height !== innerHeight) {
      overlay.width = innerWidth;
      overlay.height = innerHeight;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const cache = new Map(),
      horizon = 1 / (1 + distance);
    const project = (tile) => {
      if (cache.has(tile)) return cache.get(tile);
      const pos = point(tile);
      let screen = null;
      if (pos.dot(normal) > horizon) {
        pos.multiplyScalar(height(tile)).project(camera);
        screen = {
          x: ((pos.x + 1) * innerWidth) / 2,
          y: ((1 - pos.y) * innerHeight) / 2,
        };
      }
      cache.set(tile, screen);
      return screen;
    };
    if (showPower) divine.draw(ctx, project);
    else transport(ctx, state, office.current(), project, time, roadway);
  } else if ((showRoutes && paths) || theme === "Space" || lightMode === 2)
    campaignMap(
      $("tactics"),
      state,
      point,
      camera,
      normal,
      focus,
      frame,
      distance,
      selected,
      time,
      theme,
      lightMode === 2,
      frame === null ? null : recorded,
      roadway,
    );
  if (mode === "diplomacy")
    diplomats.draw(state, point, camera, normal, distance);
  if (mode === "brush") editor.draw(camera, normal, distance);
  $("tactics").hidden =
    !network && (!showRoutes || !paths) && theme !== "Space" && lightMode !== 2;
}
const canvas = $("sky");
let drag;
function zoom(f) {
  if (mode === "diplomacy") {
    goal = Math.min(Math.max(homeDistance(), 4), Math.max(0.04, goal * f));
    return;
  }
  if (mode === "brush") {
    goal = Math.min(3, Math.max(0.05, goal * f));
    return;
  }
  if (lab.view || ops.view) return (lab.view || ops.view).zoom(f);
  if (goal * f < 0.015 && selected === null) {
    select(nearest(target), false);
    goal = 0.012;
    return;
  }
  goal = Math.max(0.000036, Math.min(Math.max(homeDistance(), 4), goal * f));
}
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom(Math.exp(Math.max(-0.6, Math.min(0.6, e.deltaY * 0.0016))));
};
const touches = touchZoom(zoom);
let painting = false;
function dab(e) {
  const ray = new T.Raycaster();
  ray.setFromCamera(
    {
      x: (e.clientX * 2) / innerWidth - 1,
      y: 1 - (e.clientY * 2) / innerHeight,
    },
    camera,
  );
  const hit = ray.intersectObject(planet)[0];
  if (hit) editor.add(nearest(hit.point.normalize()));
}
canvas.onpointercancel = (e) => {
  touches.end(e);
  painting = false;
  drag = null;
};
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  if (touches.start(e)) {
    painting = false;
    drag = null;
    return;
  }
  painting = mode === "brush" && e.shiftKey;
  if (painting) dab(e);
  drag = [e.clientX, e.clientY, 0];
};
canvas.onpointermove = (e) => {
  if (touches.move(e)) return;
  if (!drag) return;
  if (painting && mode === "brush") return dab(e);
  const dx = e.clientX - drag[0],
    dy = e.clientY - drag[1];
  drag = [e.clientX, e.clientY, drag[2] + Math.abs(dx) + Math.abs(dy)];
  if (lab.view || ops.view) return (lab.view || ops.view).pan(dx, dy);
  if (town?.visible) {
    pan.add(
      new V(-dx, 0, -dy)
        .applyAxisAngle(
          axis,
          azimuth * (1 - T.MathUtils.smoothstep(distance, 0.001, 0.0038)),
        )
        .applyQuaternion(orientation)
        .applyQuaternion(town.quaternion.clone().invert())
        .multiplyScalar(distance / innerHeight),
    );
    clampPan(pan, town.userData.region);
    return;
  }
  const k = (distance * 0.85) / innerHeight;
  target
    .add(new V(-dx * k, 0, -dy * k).applyQuaternion(orientation))
    .normalize();
  if (drag[2] > 5 && selected !== null) {
    selected = null;
    dispose(town);
    town = null;
    if (
      [
        "region",
        "tour",
        "site",
        "industry",
        "follow",
        "residents",
        "ecology",
        "services",
        "ward",
        "architecture",
        "economy",
        "people",
        "court",
        "research",
      ].includes(mode)
    )
      hide();
  }
};
function nearest(v) {
  let best = -2,
    id = 0;
  world.points.forEach(([x, y, z], i) => {
    const d = x * v.x + y * v.y + z * v.z;
    if (d > best) {
      id = i;
      best = d;
    }
  });
  return id;
}
canvas.onpointerup = (e) => {
  touches.end(e);
  if (mode === "brush") {
    if (drag && drag[2] < 5) dab(e);
    drag = null;
    painting = false;
    return;
  }
  if (ops.view || lab.view) {
    drag = null;
    return;
  }
  if (drag && drag[2] < 5) {
    if (
      paths &&
      !town?.visible &&
      ["Transport", "Trade"].includes(theme) &&
      mode !== "council" &&
      mode !== "powers"
    ) {
      const hit = highways.pick(e.clientX, e.clientY);
      if (hit) {
        drag = null;
        return showWay({ a: hit[0], b: hit[1] }, false);
      }
    }
    const ray = new T.Raycaster();
    ray.setFromCamera(
      {
        x: (e.clientX * 2) / innerWidth - 1,
        y: 1 - (e.clientY * 2) / innerHeight,
      },
      camera,
    );
    if (town?.visible && town.userData.lots?.length) {
      const hit = ray.intersectObject(town, true)[0];
      drag = null;
      if (hit) {
        const p = town.worldToLocal(hit.point.clone());
        const site = Object.entries(town.userData.sites || {}).find(
          ([, s]) => !s.inside && Math.hypot(s.x - p.x, s.z - p.z) < s.r,
        );
        if (site && !historyMode) {
          neighborhoods.handle("site-" + site[0]);
          return;
        }
        const lot = town.userData.lots.reduce((a, b) =>
          Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z)
            ? b
            : a,
        );
        if (Math.hypot(lot.x - p.x, lot.z - p.z) < 2) tour(lot);
        else inspectRegion();
        return;
      }
    }
    const hit = ray.intersectObject(planet)[0];
    if (hit) select(nearest(hit.point.normalize()), false);
  }
  drag = null;
};
$("plus").onclick = () => zoom(0.52);
$("minus").onclick = () => zoom(1.95);
$("home").onclick = () => {
  goal = homeDistance();
  azimuth = 0;
  hide();
  pan.setScalar(0);
};
$("layers").onclick = () => $("theme").click();
$("names").onclick = () => (showNames = !showNames);
function panel(title, html, key) {
  if (key !== "council" && mode === "council") office.close();
  if (key !== "diplomacy" && mode === "diplomacy") diplomats.close();
  if (key !== "colonial" && mode === "colonial") colonies.close();
  if (key !== "brush" && mode === "brush") editor.close();
  if (key !== "annals") films.close();
  if (key !== "field") ops.close();
  if (key !== "space") lab.close();
  if (key !== "follow" && town?.userData.day) town.userData.day.follow = null;
  if (mode !== key) $("drawer").scrollTop = 0;
  mode = key;
  $("drawer").hidden = false;
  if (key !== "battle" && key !== "field") {
    focus = null;
    frame = null;
  }
  $("content").innerHTML =
    "<small>GlobeSim &nbsp; / &nbsp; " + title + "</small>" + html;
}
function hide() {
  if (mode === "council") office.close();
  diplomats.close();
  colonies.close();
  editor.close();
  films.close();
  lab.close();
  ops.close();
  if (town?.userData.day) town.userData.day.follow = null;
  focus = null;
  frame = null;
  mode = "";
  $("drawer").hidden = true;
}
document.querySelector(".close").onclick = hide;
onkeydown = (e) => {
  if (e.key === "Escape") hide();
  if (
    town?.visible &&
    !e.target.matches("input,textarea") &&
    ["q", "e"].includes(e.key.toLowerCase())
  )
    azimuth += e.key.toLowerCase() === "q" ? -0.35 : 0.35;
};
let timer;
function notify(text) {
  $("toast").hidden = false;
  $("toast").textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => ($("toast").hidden = true), 4000);
}
const grid = (entries) =>
  '<div class="grid">' +
  entries
    .map(([k, v]) => "<div><small>" + k + "</small>" + v + "</div>")
    .join("") +
  "</div>";
const action = (label, code) =>
  '<button data-action="' + code + '">' + label + "</button>";
const row = (label, txt, code) =>
  '<button class="row" data-action="' +
  code +
  '"><small>' +
  label +
  "</small>" +
  txt +
  "</button>";
async function select(id, fly) {
  const openedFrom = mode;
  const powers = mode === "powers";
  if (mode === "annals") films.close();
  selected = id;
  azimuth = 0;
  touring = null;
  target = point(id);
  pan.setScalar(0);
  if (normal.dot(target) < -0.8) normal.copy(target);
  if (fly) goal = 0.092;
  await refreshDetail();
  if (selected !== id || !detail || mode !== openedFrom) return;
  if (powers) god();
  else inspectRegion();
}
async function refreshDetail() {
  const id = selected;
  if (id === null) return;
  const current = state;
  const d = historyMode ? {} : await get("tile/" + id);
  if (current !== state || selected !== id) return;
  if (historyMode) {
    const [, lat, , h, rain, forest, river, ore, wild] = world.points[id];
    d.tile = {
      p: world.points[id].slice(0, 3),
      h,
      rain: rain / 100,
      forest: forest / 100,
      river: !!river,
      ore: (ore ?? 0) / 100,
      wildlife: (wild ?? 0) / 100,
    };
    d.temp =
      31 -
      53 * Math.abs(lat) ** 1.65 -
      Math.max(0, h) * 0.006 +
      3 * Math.sin(current.year / 430) +
      current.warming;
    d.zone =
      h <= 0 ? "Ocean" : h < 320 ? "Coast" : h > 1850 ? "Highlands" : "Plains";
    const old = inhabited(id);
    d.society = null;
    d.court = null;
    d.lab = null;
    d.life = null;
    d.ecosystem = null;
    d.city = old?.district
      ? {
          district: old.district,
          units: [{ genes: old.traits || Array(9).fill(0) }],
        }
      : null;
  }
  if (id !== selected) return;
  const resident = inhabited(id),
    cityIndex = state.cities.indexOf(resident);
  const industry = state.corridors?.towns?.[cityIndex];
  const infrastructure =
    state.corridors?.links?.filter(
      (l) => (l.a === cityIndex || l.b === cityIndex) && !l.damaged,
    ) ?? [];
  d.realm =
    state.realms?.countries?.find((n) => n.id === resident?.nation) ?? null;
  d.isCapital = !!resident && isCapital(state, resident);
  d.influences = [];
  if (resident) {
    const known = new Set([resident.lineage]);
    const consider = (c) => {
      if (
        c?.n &&
        c.lineage != null &&
        !known.has(c.lineage) &&
        d.influences.length < 3
      ) {
        known.add(c.lineage);
        d.influences.push(c);
      }
    };
    for (const r of state.routes) {
      if (["War", "Blockade", "Sanctions"].includes(r.status)) continue;
      if (r.a === cityIndex) consider(state.cities[r.b]);
      if (r.b === cityIndex) consider(state.cities[r.a]);
    }
    for (const c of state.cities) if (c.nation === resident.nation) consider(c);
  }
  d.ruin = resident
    ? null
    : state.cities.findLast((c) => c.tile === id && !c.n);
  d.year = state.year;
  d.port = !!industry?.port;
  d.power = industry?.power ?? 0;
  d.road = infrastructure.some((l) => l.road);
  d.rail = infrastructure.some((l) => l.rail);
  const rotation = shoreRotation(world, id, d.zone === "Coast");
  const inverse = rotation.clone().invert();
  d.exits = [];
  for (const e of graph(state)?.byTile.get(id) ?? []) {
    const other = e[0] === id ? e[1] : e[0];
    if (e[7] >= 4 || world.points[other][3] <= 0) continue;
    const rail = !!(e[2] & 4),
      road = !!(e[2] & 1);
    d.rail ||= rail;
    d.road ||= road;
    const points = alignment(world, id, other, rail);
    const dir = points[3].clone().sub(points[0]).applyQuaternion(inverse);
    const scale = Math.max(Math.abs(dir.x), Math.abs(dir.z));
    if (scale > 0)
      d.exits.push({
        x: dir.x / scale,
        z: dir.z / scale,
        rail,
        road,
        bridge: e[7] === 3,
        other,
      });
  }
  detail = d;
  dispose(town);
  town = city(
    detail,
    inhabited(id),
    point(id).multiplyScalar(height(id) + 0.000015),
    rotation,
  );
  town.userData.tile = id;
  town.visible = false;
  scene.add(town);
}
function inspectRegion() {
  const c = inhabited(selected),
    d = detail,
    t = d.tile,
    u = d.city;
  const capital = c && state.cities[capitalIndex(state, c.nation)];
  const seat = !capital
    ? ""
    : capital === c
      ? '<span class="capital-badge">★ Capital</span>'
      : `<button class="capital-link" data-action="go${capital.tile}">★ Capital · ${capital.name} ↗</button>`;
  const entry =
    c && state.realms
      ? `<button class="council-launch" data-action="realm-nation-${state.cities.indexOf(c)}">${countryName(state, c.nation)} · Open council ↗</button>`
      : d.ruin
        ? `<p>Ruins of ${d.ruin.name} · Founded in ${d.ruin.founded}</p>`
        : "";
  const heading =
    `<div class="place-heading"><h2>${c?.name ?? d.zone}${historyMode ? " · " + state.year : ""}</h2>${seat}</div>` +
    entry +
    (!c ? district(state, selected) : "") +
    roadSummary(state, selected, c && u?.district.level > 0 && d.exits.length);
  if (historyMode) {
    panel(
      "Historical atlas",
      heading +
        (c
          ? grid([
              ["People", fmt(c.n)],
              ["Country", countryName(state, c.nation)],
              ["Discoveries", c.advances],
              ["Trust", percent(c.trust)],
            ]) +
            "<p>" +
            c.leader +
            " · " +
            c.creed +
            "</p>"
          : "") +
        action("Visit ground", "visit") +
        (c ? action("Architecture", "architecture") : "") +
        action("Timeline", "past") +
        action("Live", "return"),
      "region",
    );
    return;
  }
  panel(
    "Region " + selected,
    `${heading}
<div class="grid">${action("Visit ground", "visit")}${action("Divine powers", "god")}</div>
<p>${d.zone} · ${Math.round(t.h)} m · ${Math.round(d.temp)} °C ${t.river ? " · River" : ""}</p>
${
  c
    ? grid([
        ["Population", fmt(c.n)],
        ["Society", c.stage],
        ["Founded", "Year " + u.founded],
        ["Allegiance", countryName(state, c.nation)],
        ["Food supply", Math.round(u.food * 100) + "%"],
        ["Deaths", fmt(u.losses)],
      ]) +
      `
<div class="grid">${action("Daily life", "residents")}${action("Supply chains", "industry")}${action("Food web", "ecology")}${action("Architecture", "architecture")}</div><div class="grid">${action("Research", "research")}${action("Space program", "space")}${action("Diplomacy", "dip-home")}${action("Colony politics", "col-open")}</div><div class="grid">${action("City film", "doc-city")}${action("Nation film", "doc-nation")}${action("Ruling family", "doc-court")}${action("Follow ruler", "doc-ruler")}</div><div class="grid">${action("City story", "story")}${action("Nation history", "nation")}</div>
<div class="grid">${action("Buildings & jobs", "services")}${action("Supply ledger", "economy")}${action("Government", "people")}${action("Local history", "local")}</div><p>${d.society.leader.name} · ${d.society.regime}<br>${d.society.weather} · ${d.society.state}</p>${routes(c)}<h3>Knowledge</h3><p>${u.tech.join(" · ") || "No discoveries yet"}</p>
<h3>Culture & evolution</h3><p>Lineage ${u.lineage} · ${u.relic}<br>Dialect ${u.dialect} · Divine influence ${u.faith}<br>${c.species ? "Divergent lineage" : "Common ancestry"} · Local adaptation ${Math.round(Math.max(...u.units[0].genes) * 100)}%</p>
`
    : action("Local history", "local") + action("Food web", "ecology")
}
<h3>Ecosystem</h3><p>${d.ecosystem?.populations[2]?.name ?? t.fauna} · Wildlife ${Math.round(t.wildlife * 100)}% · Forest ${Math.round(t.forest * 100)}%</p>
${grid(["Food", "Timber", "Ore", "Salt", "Luxuries"].map((k, i) => [k, Math.round(d.resources[i] * 100)]))}`,
    "region",
  );
}
function god() {
  return divine.menu();
}
$("powers").onclick = () => (mode === "powers" ? hide() : god());
$("places").onclick = () =>
  panel(
    "Atlas",
    "<h2>Settlements</h2><p>★ marks each country's capital.</p>" +
      state.cities
        .filter((c) => c.n)
        .sort((a, b) => b.n - a.n)
        .map((c) =>
          row(
            c.stage + " · " + fmt(c.n),
            settlementLabel(state, c),
            "go" + c.tile,
          ),
        )
        .join(""),
    "places",
  );

let since = Number(localStorage.getItem("globesim-v2-last") || 0),
  latest = 0;
async function history(filter = "", before = "") {
  const away = filter === "away",
    query = away ? "since=" + since : filter;
  const events = await get(
    "history?" + query + (before ? "&before=" + before : ""),
  );
  let summary = "";
  if (away) {
    const counts = await get("history?summary=" + since);
    summary =
      "<p>" +
      Object.entries(counts)
        .map(([k, v]) => v + " " + k)
        .join(" · ") +
      "</p>";
  }
  panel(
    "History",
    "<h2>" +
      (away
        ? "While you were away"
        : filter.startsWith("nation=")
          ? countryName(state, +filter.slice(7)) + " · Chronicle"
          : "Chronicle") +
      "</h2>" +
      action(
        away ? "Watch highlights" : "Documentaries & following",
        away ? "doc-away" : "doc-home",
      ) +
      (away ? studio.news() : "") +
      summary +
      (events
        .map((e) =>
          row(
            "Year " + e.year + " · " + e.kind,
            e.text +
              (e.figure
                ? "<br><small>" + e.figure + " · " + e.relic + "</small>"
                : ""),
            "go" + e.tile,
          ),
        )
        .join("") || "<p>No events in this period.</p>") +
      (events.length === 100 ? action("Earlier events", "older") : "") +
      (away ? action("Mark as read", "read") : ""),
    "history",
  );
  $("content")
    .querySelector("[data-action=older]")
    ?.addEventListener("click", () => history(filter, events.at(-1).id));
}
$("archive").onclick = () => history();
$("report").onclick = () => history("away");
async function send(cmd, tile = selected) {
  if (historyMode) return notify("Return to live to change the world");
  const resp = await fetch("/api/power", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cmd, tile: tile ?? 0 }),
  });
  if (!resp.ok) return notify(await resp.text());
  if (!/^\d+$/.test(cmd)) notify(cmd + " recorded in the chronicle");
}
$("rates").onclick = (e) => {
  if (e.target.dataset.rate) send(e.target.dataset.rate);
};
$("content").onclick = (e) => {
  const sender = e.target.closest("button");
  if (sender?.hasAttribute("data-act")) return office.enact(sender);
  const a = sender?.dataset.action;
  if (!a) return;
  if (a.startsWith("way-") || a.startsWith("traceway-")) {
    const [kind, x, y, type = "0"] = a.split("-");
    if (theme !== "Transport" || !paths) studio.theme("Transport");
    return showWay({ trip: kind === "traceway", type: +type, a: +x, b: +y });
  }
  if (a.startsWith("power-")) return divine.handle(a.slice(6));
  if (a.startsWith("realm-")) {
    const [, tab, id] = a.split("-");
    return office.start(tab, +id);
  }
  if (a.startsWith("news-")) return office.news(a.slice(5));
  if (a.startsWith("dip-"))
    return diplomats.handle(a).catch((err) => notify(err.message));
  if (a === "col-open" || a.startsWith("col-open-"))
    return colonies.open(a === "col-open" ? undefined : +a.slice(9));
  if (a.startsWith("col-")) return colonies.handle(a);
  if (a.startsWith("doc-"))
    return films.handle(a).catch((err) => notify(err.message));
  if (a === "brush" || a.startsWith("brush-")) return editor.handle(a);
  if (a === "relief" || a === "target-war") {
    const target = $("counterparty").value;
    if (!target || selected === null)
      return notify("Choose an origin and a target");
    if (
      confirm(
        (a === "relief" ? "Send supplies to " : "Start a war against ") +
          settlementLabel(state, state.cities[target]) +
          "?",
      )
    )
      send((a === "relief" ? "Relief to " : "Conflict with ") + target);
    return;
  }
  lab.handle(a);
  if (a === "court") return showCourt();
  if (a === "sample") {
    const btn = e.target.closest("button");
    btn.disabled = true;
    fetch("/sample-battle.json")
      .then((r) => r.json())
      .then((rows) => {
        if (btn.isConnected) ops.open(rows[0], null, rows);
      })
      .catch(() => notify("Unable to load the sample battle"))
      .finally(() => (btn.disabled = false));
    return;
  }
  if (a === "field") {
    clearInterval(playback);
    return ops.open(
      state.wars.find((w) => w.sides[0] === focus),
      frame,
    );
  }
  if (a.startsWith("op-")) return ops.handle(a);
  studio.handle(a);
  neighborhoods.handle(a);
  if (a.startsWith("order-")) {
    const [, tile, cmd] = a.split("-");
    send(cmd, +tile);
  }
  if (a === "story") story(selected);
  if (a === "lighting") {
    lightMode = (lightMode + 1) % 3;
    notify(["Daylight", "Dusk", "Night"][lightMode]);
  }
  if (a === "weather") {
    weather = !weather;
    notify(weather ? "Weather on" : "Weather off");
  }
  if (a === "paths") {
    paths = !paths;
    notify(paths ? "Trade routes on" : "Trade routes off");
  }
  if (a.startsWith("go") && a !== "god") select(+a.slice(2), true);
  if (a === "architecture") architecture();
  if (a.startsWith("show-")) tour(tourLots().find((l) => l.k === +a.slice(5)));
  if (a === "rotate-left" || a === "rotate-right")
    azimuth += a === "rotate-left" ? -0.57 : 0.57;
  if (a === "next-lot" || a === "previous-lot") {
    const lots = tourLots(),
      index = lots.findIndex((l) => l.k === touring?.k);
    tour(
      lots[(index + (a === "next-lot" ? 1 : -1) + lots.length) % lots.length],
    );
  }
  if (a === "approaches") {
    pan.setScalar(0);
    azimuth = 0;
    goal = mobile ? 0.00158 : 0.00164;
    hide();
    return;
  }
  if (a === "visit") {
    pan.setScalar(0);
    azimuth = 0;
    goal =
      detail.city?.district.level === 0
        ? 0.000125
        : detail.city
          ? 0.00029
          : 0.00038;
    hide();
  }
  if (a === "services" && !historyMode) facilities();
  if (a.startsWith("lot")) facilities(+a.slice(3));
  if (a === "places") $("places").click();
  if (a === "wars") campaigns();
  else if (a.startsWith("war")) battle(+a.slice(3), true);
  if (a === "replay") replay();
  if (a === "god") god();
  if (a === "local") history("tile=" + selected);
  if (a === "nation") history("nation=" + inhabited(selected).nation);
  if (a === "read") {
    since = latest;
    localStorage.setItem("globesim-v2-last", since);
    $("count").textContent = "";
    hide();
  }
  if (a.startsWith("cmd")) {
    if (selected === null) return notify("Click a region first");
    const command = a.slice(3);
    if (
      [
        "Lower",
        "Continent",
        "Lake",
        "Sabotage bridge",
        "Rival house",
        "Meteor",
        "Volcano",
        "Tsunami",
        "Earthquake",
        "Conflict",
        "Plague",
        "Rebellion",
        "Hurricane",
        "Tornado",
        "Flood",
        "Drought",
        "Blight",
      ].includes(command) &&
      !confirm(command + " will permanently affect this region. Proceed?")
    )
      return;
    send(command);
  }
};

const uses = [
  "Homes",
  "Schools",
  "Industry",
  "Community halls",
  "Food producers",
  "Clinics",
  "Markets",
  "Warehouses",
];
const roles = [
  "Housing prevents overcrowding and population decline.",
  "Teachers improve education and speed up discovery.",
  "Workers turn local materials into wealth.",
  "Community services help the city recover from shocks.",
  "Farmers, herders and fishers support the food supply.",
  "Medical care reduces mortality during recovery.",
  "Merchants contribute to employment and wealth.",
  "Logistics workers contribute to employment and wealth.",
];
const buildingNames = [
  ...uses,
  "University",
  "Temple",
  "Prison",
  "Government",
  "Barracks",
  "Shipyard",
  "Launch site",
];
function tourLots() {
  const unique = new Map();
  function score(l) {
    const [x, z] = l.street ?? [l.x, l.z];
    const setback = Math.min(
      Math.abs(x - Math.round(x / 12) * 12),
      Math.abs(z - Math.round(z / 12) * 12),
    );
    return (
      Number(!!l.ruin) * 10000 +
      Number(!!l.building) * 1000 +
      (setback > 3 ? 22 : 0) +
      Math.hypot(x, z)
    );
  }
  for (const l of town.userData.lots) {
    if (!unique.has(l.k) || score(l) < score(unique.get(l.k)))
      unique.set(l.k, l);
  }
  return [...unique.values()].sort((a, b) => a.k - b.k);
}
function designNotes() {
  const p = town.userData.profile,
    c = inhabited(selected);
  const swatches = [p.wall, p.roof, p.pigment, p.accent]
    .map(
      (color) =>
        '<i style="background:#' +
        color.toString(16).padStart(6, "0") +
        '"></i>',
    )
    .join("");
  return (
    '<div class="dyes">' +
    swatches +
    "</div><h3>" +
    p.name +
    "</h3><p>" +
    p.note +
    "</p><p>Lineage " +
    c.lineage +
    " uses " +
    p.motifName +
    " above the door. The local dialect and cultural drift shape the trim.</p>"
  );
}
function architecture() {
  const c = inhabited(selected);
  if (!c || !town?.userData.profile) return;
  const p = town.userData.profile,
    d = detail.city.district;
  panel(
    "Architecture",
    "<h2>" +
      c.name +
      "</h2><small>" +
      p.stage +
      "</small>" +
      designNotes() +
      grid([
        ["District", d.style],
        ["Material", d.material],
      ]) +
      '<h3>Visit a building</h3><p>Select a type to see it up close. Use Q and E to turn the camera.</p><div class="grid">' +
      tourLots()
        .map((l) => action(buildingNames[l.k], "show-" + l.k))
        .join("") +
      "</div><br>" +
      action("District view", "visit") +
      (historyMode
        ? ""
        : action("Buildings & jobs", "services") +
          action("City story", "story")),
    "architecture",
  );
}
function tour(lot, move = true) {
  if (!lot || !town?.userData.profile) return;
  const k = lot.k,
    d = detail.city.district,
    c = inhabited(selected);
  touring = lot;
  if (move) {
    azimuth = lot.angle || 0;
    pan.set(lot.x, lot.height * 0.45, lot.z).multiplyScalar(UNIT);
    goal = UNIT * Math.max(7.9, lot.height * 2.5);
  }
  const info =
    k < 8
      ? grid([
          ["Buildings", fmt(d.counts[k])],
          ["In use", fmt(d.used[k]) + " / " + fmt(d.capacity[k])],
          ["Workers", fmt(d.employed[k]) + " / " + fmt(d.jobs[k])],
          ["Per visible lot", "Up to " + fmt(lot.unitScale)],
        ])
      : grid([
          ["Staff", fmt(c.work[k - 8])],
          [
            "Opened",
            detail.society?.opened[k]
              ? "Year " + (detail.society.opened[k] - 1)
              : "Archived",
          ],
        ]);
  const role = [
    ...roles,
    "Researchers improve education.",
    "Clergy strengthen existing faith.",
    "Guards contain unrest.",
    "Officials collect taxes.",
    "Officers train troops.",
    "Crews support coastal forces.",
    "Engineers launch orbital missions.",
  ][k];
  panel(
    c.name + " / Year " + state.year,
    "<h2>" +
      buildingNames[k] +
      "</h2>" +
      '<div class="grid">' +
      action("Turn left", "rotate-left") +
      action("Turn right", "rotate-right") +
      action("Previous type", "previous-lot") +
      action("Next type", "next-lot") +
      "</div>" +
      (lot.building ? "<h3>Under construction</h3>" : "") +
      (lot.historic ? "<h3>Historic quarter</h3>" : "") +
      (lot.ruin ? "<h3>Damaged lot</h3>" : "") +
      "<p>" +
      role +
      (k === 2 && c.automation >= 0.3
        ? " Robots assist " + percent(c.automation) + " of industrial tasks."
        : "") +
      "</p>" +
      (!historyMode && [2, 8, 14].includes(k)
        ? action("Research", "research") +
          (k === 14 ? action("Space program", "space") : "")
        : "") +
      "<small>District totals</small>" +
      info +
      designNotes() +
      action("Architecture", "architecture") +
      action("District view", "visit"),
    "tour",
  );
}
function facilities(k = null) {
  const d = detail.city.district;
  panel(
    "City services",
    "<h2>" +
      inhabited(selected).name +
      "</h2><p>" +
      d.style +
      " · " +
      d.material +
      " · " +
      d.roof +
      " roofs</p>" +
      action("Architecture", "architecture") +
      action("Daily life", "residents") +
      (k !== null && d.counts[k] ? action("Find on map", "show-" + k) : "") +
      (k === null
        ? ""
        : "<h3>" +
          uses[k] +
          "</h3><p>" +
          roles[k] +
          "</p>" +
          grid([
            ["Buildings", fmt(d.counts[k])],
            ["Occupied", fmt(d.used[k])],
            ["Capacity", fmt(d.capacity[k])],
            ["Workers", fmt(d.employed[k]) + " / " + fmt(d.jobs[k])],
          ]) +
          "<p>" +
          (k === 0
            ? "Households"
            : k === 2 || k === 6
              ? detail.society.sponsor + " guild"
              : "Public service") +
          " · Established " +
          (detail.society.opened[k]
            ? detail.society.opened[k] - 1
            : detail.city.founded) +
          "</p><p>City totals. Each visible lot represents up to " +
          fmt(town.userData.lots.find((l) => l.k === k)?.unitScale || 0) +
          " buildings.</p>") +
      grid([
        ["Housed", percent(d.housing)],
        ["Employment", percent(d.employment)],
        ["Education", percent(d.education)],
        ["Health", percent(d.health)],
      ]) +
      "<h3>Building inventory</h3>" +
      uses
        .map((name, i) =>
          row(
            name + " · " + fmt(d.counts[i]),
            fmt(d.used[i]) +
              " / " +
              fmt(d.capacity[i]) +
              " " +
              [
                "residents",
                "students",
                "workers",
                "residents",
                "workers",
                "patients",
                "workers",
                "workers",
              ][i],
            "lot" + i,
          ),
        )
        .join("") +
      studio.civic(detail.society) +
      action("Visit ground", "visit"),
    "services",
  );
}
const percent = (x) => Math.round(100 * x) + "%";
function routes(c) {
  const id = state.cities.indexOf(c);
  const routes = state.routes.filter((r) => [r.a, r.b].includes(id));
  return (
    "<h3>Trade & supply</h3>" +
    (routes
      .map((r) => {
        const other = state.cities[r.a === id ? r.b : r.a];
        const sea = r.journey?.sea ?? r.sea;
        const cargo = (
          detail.life?.transit.find(
            (sh) => sh.a === r.a && sh.b === r.b && sh.sent === state.year,
          )?.cargo ?? r.flows
        )
          .map((n, i) =>
            n
              ? (n > 0 === (r.a === id) ? "↑ " : "↓ ") +
                ["Food", "Timber", "Ore", "Salt", "Luxuries", "Steel"][i] +
                " " +
                Math.abs(n).toFixed(2)
              : "",
          )
          .filter(Boolean)
          .join(" · ");
        return row(
          settlementLabel(state, other) +
            " · " +
            r.status +
            " · " +
            (sea ? "Sea" : "Land"),
          (cargo || "No cargo") + journeyLine(r, "trade"),
          "go" + other.tile,
        );
      })
      .join("") || "<p>No active routes</p>") +
    "<p>↑ exports &nbsp; ↓ imports · cargo dispatched this year</p>"
  );
}
let focus = null,
  frame = null,
  playback;
async function story(tile) {
  const c = inhabited(tile);
  if (!c) return;
  const p = detail.society;
  const milestones = await get(
    "history?chapters=" + tile + "&founded=" + c.founded,
  );
  if (selected !== tile) return;
  panel(
    "Life of a city",
    "<h2>" +
      c.name +
      "</h2><p>Founded in year " +
      c.founded +
      " under " +
      p.founder +
      ". Today " +
      fmt(c.n) +
      " people live under " +
      p.leader.name +
      ".</p>" +
      (p.shortfall
        ? "<p>Pressure on food supplies · " + p.shortfall + "</p>"
        : "") +
      (p.lastwar
        ? "<p>" +
          p.lastwar +
          ". The city has seen " +
          fmt(p.displaced) +
          " people flee.</p>"
        : "") +
      action("Play chapters", "chapters") +
      action("Visit ground", "visit") +
      "<div id='chapter'></div>" +
      milestones
        .map((e) => row(e.year + " · " + e.kind, e.text, "find-" + e.text))
        .join(""),
    "story",
  );
  const play = $("content").querySelector("[data-action=chapters]");
  let timer,
    i = 0;
  play.onclick = async () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
      play.textContent = "Resume";
      return;
    }
    if (i >= milestones.length) i = 0;
    const chapter = async () => {
      if (!$("chapter") || i >= milestones.length) {
        clearInterval(timer);
        timer = null;
        play.textContent = "Play chapters";
        return;
      }
      const e = milestones[i++];
      const frame = await get("timeline?year=" + e.year);
      if (!$("chapter") || !frame) return;
      paint(frame);
      $("chapter").innerHTML =
        "<h3>Year " +
        e.year +
        " · " +
        e.kind +
        "</h3><p>" +
        e.text +
        "<br>Map from year " +
        frame.year +
        "</p>";
    };
    play.textContent = "Stop";
    timer = setInterval(chapter, 3900);
    chapter();
  };
}
function campaigns() {
  focus = null;
  frame = null;
  panel(
    "Strategy",
    "<h2>Active wars</h2>" +
      (state.wars
        .map((w) => {
          const countries = campaignCountries(state, w).join(" × ");
          const towns = w.sides.map((i) => state.cities[i].name).join(" × ");
          return row(
            "Since " + w.started + " · " + w.cause,
            countries + (countries === towns ? "" : "<br>" + towns),
            "war" + w.sides[0],
          );
        })
        .join("") || "<p>No active campaigns.</p>") +
      action("Diplomacy", "dip-home") +
      action("Watch sample battle", "sample") +
      "<p>Pelis and Lorune · Years 2030–2036. A read-only recording from a separate world.</p>" +
      "<h3>Trade network</h3><p>Gold trails run overland. Blue trails cross the sea. Select a settlement to see cargo and how terrain changes travel costs.</p>" +
      action("Settlements", "places") +
      remembrance(state),
    "wars",
  );
}
function lines(w, previous) {
  return ["Left flank", "Center", "Right flank"]
    .map((label, i) => {
      const share = w.fronts[i],
        delta = previous ? Math.round((share - previous[i]) * 100) : 0;
      return (
        '<div class="lane"><small>' +
        label +
        (delta ? " · " + (delta > 0 ? "+" : "") + delta + " pp" : "") +
        "</small><div><span>" +
        fmt(w.forces[0][i]) +
        "</span><span>" +
        fmt(w.forces[1][i]) +
        '</span></div><div class="advance"><i style="width:' +
        Math.round(share * 100) +
        '%"></i></div></div>'
      );
    })
    .join("");
}
let recorded = null;
function battle(id, fly = false) {
  const w = state.wars.find((w) => w.sides[0] === id);
  if (!w) return campaigns();
  focus = id;
  recorded = null;
  frame = null;
  showRoutes = true;
  paths = true;
  const [a, b] = w.sides.map((i) => state.cities[i]);
  const countries = campaignCountries(state, w);
  const towns = a.name + " × " + b.name;
  if (fly) {
    frame = null;
    const u = point(a.tile),
      v = point(b.tile);
    target = u.clone().lerp(v, 0.5).normalize();
    normal.copy(target);
    goal = Math.min(2.55, Math.max(0.026, u.distanceTo(v) * 2.8));
    selected = null;
    dispose(town);
    town = null;
  }
  panel(
    "Campaign · Year " + (state.year - w.started + 1),
    "<h2>" +
      towns +
      "</h2>" +
      (countries.join(" × ") === towns
        ? ""
        : "<small>" + countries.join(" × ") + "</small>") +
      "<p>Fighting over " +
      w.cause +
      ". The gold line marks the front.</p>" +
      '<div id="campaign-route">' +
      journeyLine(w, "military") +
      "</div>" +
      (w.theater
        ? action("Enter battlefield", "field") +
          frontBrief(w) +
          "<p>" +
          w.theater.terrain.join(" · ") +
          "</p>"
        : "") +
      (w.coalition
        ? w.sides
            .map((_, k) => {
              const t = w.coalition,
                names = (ids) =>
                  ids.map((n) => countryName(state, n)).join(", ");
              if (
                !t.allies[k].length &&
                !t.proxies[k].length &&
                !t.troops[k] &&
                !t.aid[k]
              )
                return "";
              return `<div class="scene-card"><small>${countries[k]} · Coalition</small>${t.allies[k].length ? "Allies · " + names(t.allies[k]) + "<br>" : ""}${t.proxies[k].length ? "Proxy sponsors · " + names(t.proxies[k]) + "<br>" : ""}${fmt(t.troops[k])} troops sent · ${t.aid[k].toFixed(2)} aid</div>`;
            })
            .join("")
        : "") +
      '<div id="fronts">' +
      lines(w, w.history.at(-2)) +
      "</div>" +
      '<div class="grid">' +
      [a, b]
        .map((c, i) => {
          const impact = w.impact?.[i];
          if (impact) c = { ...c, ...impact };
          const owner = w.coalition?.[i ? "b" : "a"] ?? c.nation;
          const nation = state.cities.filter((x) => x.nation === owner && x.n);

          return (
            '<div><small style="color:' +
            (i ? "#ed836d" : "#6aceef") +
            '">' +
            c.name +
            "</small>" +
            fmt(w.forces[i].reduce((x, y) => x + y)) +
            " troops<p>" +
            c.brigade +
            "<br>" +
            c.leader +
            " · " +
            c.weather +
            "<br>" +
            fmt(w.losses[i]) +
            " lost<br>" +
            percent(w.supply[i]) +
            " supply<br>+" +
            fmt(w.reinforcements[i]) +
            " arrivals</p><small>" +
            countries[i] +
            "</small>" +
            fmt(nation.reduce((x, y) => x + y.n, 0)) +
            " people" +
            (historyMode ? " (atlas)" : "") +
            "<p>" +
            nation.length +
            " settlements<br>" +
            fmt(Math.round(nation.reduce((x, y) => x + y.wealth, 0))) +
            " wealth<br>Orders · " +
            (c.order === "Flank" ? "Left flank" : c.order) +
            "<br>Fortification " +
            percent(c.fort) +
            "</p><small>Home front</small><p>" +
            percent(c.damage) +
            " damage<br>" +
            percent(c.food) +
            " food<br>" +
            percent(c.trade) +
            " trade" +
            (impact ? "<br>" + fmt(impact.unhoused) + " unhoused" : "") +
            "</p>" +
            (historyMode
              ? ""
              : [
                  "Flank",
                  "Right flank",
                  "Reinforce center",
                  "Balanced",
                  "Fortify",
                  "Retreat",
                  "Rally",
                  "Ceasefire",
                ]
                  .map((k) =>
                    action(
                      k === "Flank" ? "Left flank" : k,
                      "order-" + c.tile + "-" + k,
                    ),
                  )
                  .join(" ")) +
            "</div>"
          );
        })
        .join("") +
      '</div><h3>Front movement</h3><p id="frameYear">Year ' +
      state.year +
      ' · current troop strengths</p><input type="range" id="front" min="0" max="' +
      (w.history.length - 1) +
      '" value="' +
      (w.history.length - 1) +
      '" style="width:100%"><div class="grid">' +
      action("Replay fronts", "replay") +
      action("All wars", "wars") +
      "</div><p>Each year a flank order moves one eighth of the center to that side. Reinforce center draws one sixth from each wing. Balanced stops transfers. The bars show front positions and yearly change in percentage points.</p><h3>Supply bases</h3>" +
      [a, b]
        .map((c) =>
          row(c.name, "View suppliers and local impact", "go" + c.tile),
        )
        .join(""),
    "battle",
  );
  const slider = $("front");
  let annual = [];
  const scrub = () => {
    frame = +slider.value;
    const year = w.started + frame;
    recorded = annual.find((entry) => entry.year === year) || null;
    $("campaign-route").innerHTML = journeyLine(
      recorded ?? (frame === w.history.length - 1 ? w : null),
      "military",
    );
    $("fronts").innerHTML = lines(
      recorded || { ...w, fronts: w.history[frame] },
      w.history[frame - 1],
    );
    $("frameYear").textContent =
      "Year " +
      year +
      (recorded
        ? " · recorded forces on map and bars"
        : " · current troop strengths");
  };
  slider.oninput = scrub;
  if (!historyMode && w.history.length > 1) {
    get(
      "timeline?start=" + w.started + "&a=" + w.sides[0] + "&b=" + w.sides[1],
    ).then((rows) => {
      if (slider !== $("front")) return;
      annual = rows;
      if (frame !== null) scrub();
    });
  }
}
function replay() {
  clearInterval(playback);
  let t = 0;
  playback = setInterval(() => {
    const f = $("front");
    if (!f || t > +f.max) {
      clearInterval(playback);
      if (f) {
        f.value = f.max;
        f.dispatchEvent(new Event("input"));
      }
      frame = null;
      recorded = null;
      return;
    }
    f.value = t++;
    f.dispatchEvent(new Event("input"));
  }, 500);
}
$("wars").onclick = campaigns;

async function update(s) {
  $("wars").textContent = "Wars · " + s.wars.length;
  const replace = revision !== s.revision;
  if (replace) {
    const resp = await fetch("/api/surface", { cache: "no-store" });
    const land = new Uint8Array(await resp.arrayBuffer());
    if (!resp.ok || land.length !== liveWorld.points.length * 6)
      throw Error("Map download interrupted");
    if (live !== s || historyMode) return;
    liveWorld = historicalWorld(liveWorld, { land });
    revision = s.revision;
  }
  state = s;
  if (historyMode) return;
  surface(liveWorld);
  if (state !== s) return;
  $("year").textContent = "Year " + fmt(s.year);
  $("connection").textContent = s.speed
    ? s.rate * s.speed + " years / day"
    : "Paused";
  $("stats").innerHTML = [
    ["Population", fmt(s.pop)],
    ["Settlements", s.cities.filter((c) => c.n).length],
    ["Scale", ["Individuals", "Families", "Clans", "Cohorts"][s.tier]],
  ]
    .map(([k, v]) => "<div><small>" + k + "</small>" + v + "</div>")
    .join("");
  for (const b of $("rates").children)
    b.classList.toggle("active", +b.dataset.rate === s.speed);
  redraw();
  await refreshDetail();
  if (historyMode || state !== s) return;
  if (mode === "region" && selected !== null) inspectRegion();
  if (mode === "council") office.refresh();
  if (mode === "field") ops.refresh();
  if (mode === "research") {
    if (detail?.lab && inhabited(selected)) lab.research();
    else hide();
  }
  if (mode === "space") lab.redraw();
  if (mode === "diplomacy") diplomats.refresh();
  if (mode === "colonial") colonies.refresh();
  if (mode === "court") {
    if (detail?.court) showCourt();
    else hide();
  }
  if (mode === "roads") showWay(roadFocus, false);
  if (mode === "wars") campaigns();
  if (mode === "battle") battle(focus);
  if (mode === "architecture" || mode === "tour") {
    if (!inhabited(selected)) hide();
    else if (mode === "tour") {
      const lot = town.userData.lots.find(
        (l) => l.k === touring.k && l.x === touring.x && l.z === touring.z,
      );
      if (lot) tour(lot, false);
      else architecture();
    } else architecture();
  }
  if (mode === "services") {
    if (inhabited(selected)) facilities();
    else hide();
  }
  if (
    ["residents", "ecology", "industry", "follow", "ward", "site"].includes(
      mode,
    )
  ) {
    if (!inhabited(selected) && mode !== "ecology") hide();
    else if (mode === "ecology" && detail?.ecosystem)
      neighborhoods.handle("ecology");
    else neighborhoods.refresh(mode);
  }
  if (mode === "legacy") studio.legacy();
  if (mode === "economy" && detail?.society) studio.economy();
  if (mode === "people" && detail?.society) studio.people();
  if (mode === "powers") divine.refresh();
  const events = await get("history");
  latest = events[0]?.id || 0;
  $("count").textContent = latest > since ? fmt(latest - since) : "";
}
let socket, retry;
function disconnect() {
  clearTimeout(retry);
  touches.reset();
  drag = null;
  painting = false;
  const old = socket;
  socket = null;
  old?.close();
}
function recover() {
  disconnect();
  if (!historyMode) $("connection").textContent = "Reconnecting";
  if (!document.hidden) retry = setTimeout(connect, 2400);
}
function connect() {
  if (document.hidden || socket) return;
  clearTimeout(retry);
  const seen = [state.year, state.revision, state.speed].join(",");
  const codec = typeof DecompressionStream === "function" ? "deflate" : "json";
  const ws = (socket = new WebSocket(
    (location.protocol === "https:" ? "wss" : "ws") +
      "://" +
      location.host +
      "/ws" +
      "?codec=" +
      codec +
      (historyMode ? "" : "&seen=" + seen),
  ));
  ws.onopen = () => {
    if (socket === ws && !historyMode)
      $("connection").textContent = live.speed
        ? live.rate * live.speed + " years / day"
        : "Paused";
  };
  // Decode in sequence. Two snapshots can arrive during a terrain rebuild.
  let frames = Promise.resolve();
  ws.onmessage = (e) => {
    frames = frames
      .then(async () => {
        if (socket !== ws) return;
        const json =
          typeof e.data === "string"
            ? e.data
            : await new Response(
                e.data.stream().pipeThrough(new DecompressionStream("deflate")),
              ).text();
        if (socket !== ws) return;
        const next = JSON.parse(json);
        if (next.year < live.year || next.revision < live.revision) return;
        live = next;
        if (!historyMode) await update(live);
      })
      .catch(() => {
        if (socket === ws) recover();
      });
  };
  ws.onclose = () => {
    if (socket === ws) recover();
  };
}
document.addEventListener("visibilitychange", () =>
  document.hidden ? disconnect() : connect(),
);
addEventListener("pagehide", disconnect);
addEventListener("pageshow", connect);
addEventListener("offline", recover);
addEventListener("online", () => {
  disconnect();
  connect();
});
function paint(frame) {
  historyMode = true;
  surface(historicalWorld(liveWorld, frame));
  state = frame;
  state.speed = 0;
  $("return").hidden = false;
  $("connection").textContent = frame.sample
    ? "Sample · read only"
    : "Historical atlas";
  $("return").textContent = frame.sample
    ? "Sample · Return to live"
    : "Replay · Return to live";
  $("year").textContent = "Year " + fmt(state.year);
  $("stats").innerHTML =
    "<small>Historical population</small>" + fmt(state.pop);
  $("wars").textContent = "Wars · " + state.wars.length;
  redraw();
  if (selected !== null) refreshDetail();
}
const readWorld = () => ({
  world,
  town,
  state,
  selected,
  detail,
  live,
  history: historyMode,
  mode,
});
const aimAt = (tile, range = 0.14) => {
  target = point(tile);
  if (normal.dot(target) < -0.8) normal.copy(target);
  pan.setScalar(0);
  goal = range;
};
const divine = miracles({
  read: readWorld,
  $,
  get,
  action,
  panel,
  notify,
  aim: aimAt,
});
const office = council({
  read: readWorld,
  panel,
  notify,
  action,
  grid,
  get,
  $,
  aim: aimAt,
  focus: (i, tab) => {
    const tile = state.cities[i].tile;
    aimAt(tile, tab === "frontiers" ? 0.55 : 0.21);
    if (selected !== tile) {
      selected = tile;
      refreshDetail().catch((e) => notify(e.message));
    }
  },
  apply: async (next) => {
    if (historyMode || next.year < live.year || next.revision < live.revision)
      return;
    if (live.year !== next.year || live.revision !== next.revision) {
      live = next;
      await update(live);
    }
  },
});
$("council").onclick = () => office.start();
const submitTreaty = (colonial) => async (cmd, a, b) => {
  if (historyMode || state.sample) {
    notify("Return to live to intervene");
    return false;
  }
  const resp = await fetch("/api/diplomacy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      cmd,
      a,
      b,
      colonial,
      year: state.year,
      revision: state.revision,
    }),
  });
  if (!resp.ok) {
    notify(await resp.text());
    return false;
  }
  notify(cmd + " recorded in the chronicle");
  return true;
};
const colonies = colonial({
  $,
  panel,
  action,
  grid,
  row,
  read: readWorld,
  fmt,
  notify,
  submit: submitTreaty(true),
});
const diplomats = embassy({
  $,
  panel,
  action,
  grid,
  row,
  read: readWorld,
  fmt,
  notify,
  get,
  submit: submitTreaty(false),
  focusRoute: (tiles) => {
    const positions = tiles.map(point);
    target = positions.reduce((a, b) => a.add(b), new V()).normalize();
    const span = Math.max(...positions.map((v) => v.distanceTo(target))) * 2;
    const portrait = innerWidth <= 850 && innerHeight > innerWidth;
    const room = portrait
      ? Math.min(0.31, (innerWidth / innerHeight) * 0.65)
      : Math.min(
          0.59,
          ((innerWidth - $("drawer").offsetWidth) * 0.72) / innerHeight,
        );
    goal = Math.max(
      0.044,
      Math.min(2, span / (0.728 * Math.max(0.18, room)) + 0.008),
    );
    if (normal.dot(target) < -0.8) normal.copy(target);
    pan.setScalar(0);
  },
  center: (i) => {
    focusCapital = state.cities[i].tile;
    target = point(focusCapital);
    if (normal.dot(target) < -0.8) normal.copy(target);
    goal = 1.48;
    pan.setScalar(0);
  },
  example: async () => {
    const resp = await fetch("/pacts.json");
    if (!resp.ok) throw Error("Sample unavailable");
    const sample = await resp.json();
    selected = null;
    dispose(town);
    town = null;
    paint(sample);
  },
});
$("diplomacy").onclick = () => diplomats.open();
const editor = brush({
  $,
  action,
  panel,
  read: readWorld,
  point,
  notify,
  fmt,
  world: () => world,
  focus: (id) => {
    if (id != null) target = point(id);
    goal = 0.24;
  },
});
const films = annals({
  $,
  get,
  panel,
  action,
  row,
  grid,
  fmt,
  read: readWorld,
  notify,
  select,
  since: () => since,
  restore: () => $("return").click(),
  follow: (id) => {
    const idx = town?.userData.day?.list.findIndex((r) => r.id === id);
    if (idx >= 0 && state.tier === 0) neighborhoods.handle("resident-" + idx);
    else notify("That resident is no longer modeled individually");
  },
  show: (frame, id, ground) => {
    selected = id;
    target = point(id);
    pan.setScalar(0);
    azimuth = ground ? -0.49 : 0;
    const city = frame.cities.find((c) => c.tile === id && c.n);
    goal =
      ground && city ? (city.district?.level === 0 ? 0.00014 : 0.00046) : 0.28;
    if (normal.dot(target) < 0.9999 && (ground || distance < 0.006)) {
      normal.copy(target);
      distance = goal;
    }
    paint(frame);
  },
});
$("following").onclick = films.shelf;
const lab = future({
  read: readWorld,
  action,
  row,
  grid,
  panel,
  renderer,
  world: () => world,
  send,
  notify,
  fmt,
  $,
});
const showCourt = court({ read: readWorld, panel, action, get, row, grid, $ });
const ops = operations({
  read: readWorld,
  panel,
  action,
  get,
  renderer,
  $,
  send,
  async order(w, side, type, dest, unit) {
    if (historyMode || state.year !== w.year || mode !== "field")
      return notify("Return to the live front");
    const i = w.sides[side],
      cmd = [type, w.started, w.sides[1 - side], dest, unit].join("/");
    try {
      const r = await fetch("/api/council", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tab: "line",
          i,
          to: i,
          cmd,
          year: w.year,
          revision: state.revision,
        }),
      });
      if (!r.ok) throw Error(await r.text());
      const next = await r.json();
      if (
        !historyMode &&
        next.revision >= live.revision &&
        next.year >= live.year
      ) {
        live = next;
        await update(live);
      }
      notify(
        type === "Auto"
          ? "Autonomous command restored"
          : "Orders received for next year",
      );
    } catch (e) {
      notify(e.message);
    }
  },
  back: (id) => (id == null ? campaigns() : battle(id, true)),
});
const neighborhoods = observatory({
  panel,
  action,
  grid,
  row,
  fmt,
  read: () => ({
    s: state,
    c: inhabited(selected),
    town,
    d: detail,
    history: historyMode,
  }),
  go: (lot, zoom, close) => {
    pan.set(lot.x, 0.62, lot.z).multiplyScalar(UNIT);
    azimuth = 0;
    goal = zoom;
    if (close) hide();
  },
});
const studio = explorer({
  $,
  get,
  fmt,
  action,
  row,
  grid,
  panel,
  send,
  select,
  read: () => ({ state, selected, detail, live, history: historyMode, mode }),
  layer: (k) => {
    theme = k;
    showRoutes = k !== "Terrain";
    paths = ["Transport", "Trade", "Political", "Military"].includes(k);
    if (k === "Transport") {
      if (distance > 0.65) goal = 0.25;
      showWay(null);
    } else if (mode === "roads") hide();
    if (k === "Space") goal = 2.65;
    redraw();
  },
  restore: () => {
    historyMode = false;
    $("return").hidden = true;
    hide();
    update(live).catch(recover);
  },
  paint,
  watch: battle,
  notify,
});
update(live).catch(recover);
connect();
animate(0);
