//! One political frontier for the globe, diplomatic congress and military AI.
use crate::{
    diplomacy::pair,
    sim::{City, Sim},
    travel::{can_invade, Journey, Router},
    world::{dot, Tile},
};
use serde::Serialize;
use std::collections::{BTreeMap, BinaryHeap, HashMap};

const KM: f64 = 6371.;
type Pair = [usize; 2];

#[derive(Default)]
pub(crate) struct Navigation {
    router: Option<Router>,
    epoch: (u64, u64),
    trips: HashMap<Pair, (Endpoints, Option<Journey>)>,
}

impl Navigation {
    pub(crate) fn invalidate(&mut self) {
        self.trips.clear();
    }
}

#[derive(PartialEq)]
struct Endpoints {
    tiles: Pair,
    tech: [u64; 2],
    works: u64,
    nations: Pair,
}

impl Sim {
    // Derived only. The cache is deliberately absent from saved games. Revision
    // changes invalidate every path, including paths *around* an edited ridge.
    pub(crate) fn journey(&self, i: usize, j: usize) -> Option<Journey> {
        let [a, b] = pair(i, j);
        let (x, y) = (self.cities.get(a)?, self.cities.get(b)?);
        if x.n == 0 || y.n == 0 {
            return None;
        }
        let mut nav = self.navigation.borrow_mut();
        let epoch = (self.revision, self.year / 10);
        if nav.epoch != epoch {
            nav.epoch = epoch;
            nav.trips.clear();
        }
        let tag = Endpoints {
            nations: [x.nation, y.nation],
            tiles: [x.tile, y.tile],
            tech: [x, y].map(|c| {
                c.tech.iter().fold(0u64, |bits, &k| {
                    bits | 1u64.checked_shl(k as u32).unwrap_or(0)
                })
            }),
            works: self.living.places[a]
                .infrastructure
                .min(self.living.places[b].infrastructure)
                .to_bits(),
        };
        let mut result = match nav.trips.get(&[a, b]) {
            Some((old, journey)) if *old == tag => journey.clone()?,
            _ => {
                // Range measures transport effort. Bound fruitless searches for
                // neighboring islands whose overland detour spans a continent.
                let distance = air_km(&self.tiles[x.tile], &self.tiles[y.tile]);
                let range = if x.era().max(y.era()) >= 10 {
                    7800.
                } else if x.tech.contains(&3) || y.tech.contains(&3) {
                    4600.
                } else {
                    1910.
                };
                let limit = f64::min(range, distance * 2.4 + 320.);
                let router = nav.router.get_or_insert_with(|| Router::new(&self.tiles));
                let journey = router.find(self, a, b, limit);
                nav.trips.insert([a, b], (tag, journey.clone()));
                journey?
            }
        };
        if i != a {
            result.path.reverse();
            result.tolls.reverse();
        }
        Some(result)
    }

    pub(crate) fn invasion(&self, i: usize, j: usize) -> Option<Journey> {
        let mut route = self.journey(i, j);
        let (a, b) = (self.cities.get(i)?, self.cities.get(j)?);
        if let Some(path) = &route {
            if !path
                .path
                .iter()
                .all(|&v| self.military_access(a.nation, b.nation, v))
            {
                route = None;
            } else if can_invade(a, path) {
                route.as_mut()?.tolls.clear();
                return route;
            }
        }
        let air = air_km(
            &self.tiles[self.cities[i].tile],
            &self.tiles[self.cities[j].tile],
        );
        let mut nav = self.navigation.borrow_mut();
        let router = nav.router.get_or_insert_with(|| Router::new(&self.tiles));
        let range = if a.era() >= 10 {
            7800.
        } else if a.tech.contains(&3) {
            4600.
        } else {
            1910.
        };
        router
            .military(self, i, j, (air * 2.4 + 320.).min(range))
            .or(route)
    }

    // A route can be initiated by either end. Rank by transport cost, using
    // straight-line distance only to prune places that cannot enter the top 3.
    pub(crate) fn trade_links(&self) -> BTreeMap<Pair, Journey> {
        let mut links = BTreeMap::new();
        let mut candidates = Vec::new();
        for (i, c) in self.cities.iter().enumerate().filter(|(_, c)| c.n > 0) {
            let p = self.tiles[c.tile].p;
            candidates.clear();
            for (j, b) in self.cities.iter().enumerate() {
                if j == i || b.n == 0 {
                    continue;
                }
                let d = 2. * (1. - dot(p, self.tiles[b.tile].p)).max(0.);
                candidates.push((d.to_bits(), j));
            }
            // On mature worlds almost all routes end within a few towns.
            let mut best = Vec::<(u32, usize, Journey)>::new();
            if candidates.len() > 12 {
                candidates.select_nth_unstable(12);
            }
            let mut shortlist = candidates.len().min(12);
            candidates[..shortlist].sort_unstable();
            let mut k = 0;
            while k < candidates.len() {
                if k == shortlist {
                    let bound =
                        best.last()
                            .map_or(7800., |b| if best.len() == 3 { b.0 as f64 } else { 7800. });
                    if f64::from_bits(candidates[k].0).sqrt() * KM * 0.6 > bound {
                        break;
                    }
                    candidates[k..].sort_unstable();
                    shortlist = candidates.len();
                }
                let (d, j) = candidates[k];
                let lower = f64::from_bits(d).sqrt() * KM * 0.60;
                if lower > 7800. || (best.len() == 3 && lower > best[2].0 as f64) {
                    break;
                }
                k += 1;
                let Some(path) = self.journey(i, j) else {
                    continue;
                };
                best.push((path.cost, j, path));
                best.sort_unstable_by_key(|(cost, j, _)| (*cost, *j));
                best.truncate(3);
            }
            for (_, j, mut path) in best {
                if i > j {
                    path.path.reverse();
                }
                links.insert(pair(i, j), path);
            }
        }
        links
    }

    pub(crate) fn route_report(&self) -> Vec<serde_json::Value> {
        self.routes
            .iter()
            .filter_map(|route| {
                let journey = self.journey(route.a, route.b)?;
                let mut value = serde_json::json!(route);
                value["sea"] = journey.sea.into();
                value["journey"] = serde_json::json!(journey);
                Some(value)
            })
            .collect()
    }

    // Discard routes severed by a changed coast before dispatching more cargo.
    pub(crate) fn refresh_geography(&mut self) {
        let stranded: std::collections::BTreeSet<_> = self
            .systems
            .freight
            .iter()
            .filter(|m| self.journey(m.a, m.b).is_none())
            .map(|m| pair(m.a, m.b))
            .collect();
        if !stranded.is_empty() {
            self.systems.recall(&mut self.living.places, |i, j| {
                stranded.contains(&pair(i, j))
            });
        }
        let routes = std::mem::take(&mut self.routes);
        self.routes = routes
            .into_iter()
            .filter_map(|mut r| {
                r.sea = self.journey(r.a, r.b)?.sea;
                Some(r)
            })
            .collect();
    }
}

pub(crate) fn air_km(a: &Tile, b: &Tile) -> f64 {
    2. * KM * ((1. - dot(a.p, b.p).clamp(-1., 1.)) * 0.5).sqrt().asin()
}

impl City {
    pub(crate) fn reach_km(&self) -> f64 {
        KM * (0.003 + (self.n as f64 + 1.).log10() * 0.0055 + (self.trade * 0.004).min(0.006))
            * (1. - self.damage * 0.38)
    }
}

// Each edge has a fixed effort shared by all claimants. A weighted wave from a
// valley can spread around a mountain. Nothing propagates through an ocean.
fn effort(a: &Tile, b: &Tile) -> f64 {
    let km = KM * (2. * (1. - dot(a.p, b.p).clamp(-1., 1.))).sqrt();
    let rise = (a.h - b.h).abs();
    let high = (a.h.max(b.h) - 1550.).max(0.);
    let river = if a.river != b.river {
        0.24
    } else if a.river && rise < 400. {
        -0.16
    } else {
        0.
    };
    km * (1. + rise / 2350. + high / 3000. + river).max(0.8)
}

// claims = [terrain vertex, controlling city]. cuts describe the end of
// control from A and start from B in ten-thousandths of each mesh edge.
// One crossing is a shared frontier. Two crossings leave neutral ground.
#[derive(Default, Serialize)]
pub(crate) struct Control {
    pub claims: Vec<Pair>,
    pub cuts: Vec<[usize; 4]>,
    #[serde(skip)]
    pub borders: BTreeMap<Pair, Vec<Pair>>,
}

impl Sim {
    pub(crate) fn control(&self) -> Control {
        self.control_field(true)
    }

    // Annual passage checks need the controlling settlements, but not
    // thousands of mesh edge splits and the entire diplomatic adjacency graph.
    pub(crate) fn corridor_claims(&self) -> Vec<Pair> {
        self.control_field(false).claims
    }
    fn control_field(&self, boundaries: bool) -> Control {
        let mut owner = vec![usize::MAX; self.tiles.len()];
        let mut power = vec![0.; self.tiles.len()];
        let mut seat = vec![false; self.tiles.len()];
        let mut frontier = BinaryHeap::new();
        let mut occupied = Vec::new();
        for (i, c) in self.cities.iter().enumerate() {
            if c.n == 0 || self.tiles[c.tile].h <= 0. {
                continue;
            }
            seat[c.tile] = true;
            frontier.push((c.reach_km().to_bits(), c.tile, i));
        }
        // A surveyed district has a fixed administrative core, supplied from
        // a real settlement. Competing claims cannot displace an existing seat.
        for (&v, d) in &self.marches.districts {
            let i = d.home;
            if !seat[v] && self.tiles[v].h > 0. && self.cities[i].n > 0 {
                seat[v] = true;
                // Give adjoining districts enough reach to meet on their boundary.
                let reach = 65.0 + 0.66 * d.strength as f64;
                frontier.push((reach.to_bits(), v, i));
            }
        }
        // A campaign may occupy the land it has actually reached. Ships
        // cannot claim the sea and a stranded invasion projects no control.
        for w in &self.wars {
            let [a, b] = w.sides;
            if self.front.shared_border(w) {
                continue;
            }
            let Some(j) = self.invasion(a, b) else {
                continue;
            };
            if !can_invade(&self.cities[a], &j) {
                continue;
            }
            for (side, &id) in w.sides.iter().enumerate() {
                if !can_invade(&self.cities[id], &j) {
                    continue;
                }
                for (lane, &front) in w.fronts.iter().enumerate() {
                    if w.forces[side][lane] == 0 {
                        continue;
                    }
                    let f = (front + if side == 0 { -0.135 } else { 0.135 }).clamp(0., 1.);
                    let tile = j.path[(f * (j.path.len() - 1) as f64).round() as usize];
                    if seat[tile] || self.tiles[tile].h <= 0. {
                        continue;
                    }
                    let strength = (j.km as f64 * 0.46).min(220.) * (0.7 + 0.25 * w.supply[side]);
                    if strength > 0. {
                        frontier.push((strength.to_bits(), tile, id));
                    }
                }
            }
        }
        while let Some((bits, v, id)) = frontier.pop() {
            if owner[v] != usize::MAX {
                continue;
            }
            let remaining = f64::from_bits(bits);
            owner[v] = id;
            power[v] = remaining;
            occupied.push(v);
            for &u in &self.tiles[v].near {
                if seat[u] || owner[u] != usize::MAX || self.tiles[u].h <= 0. {
                    continue;
                }
                let left = remaining - effort(&self.tiles[v], &self.tiles[u]);
                if left > 0. {
                    frontier.push((left.to_bits(), u, id));
                }
            }
        }

        for (&v, h) in &self.front.held {
            if self.tiles[v].h > 0.
                && self.cities[h.home].n > 0
                && !self.cities.iter().any(|c| c.n > 0 && c.tile == v)
            {
                if owner[v] == usize::MAX {
                    occupied.push(v);
                }
                owner[v] = h.home;
                power[v] = 115.;
            }
        }
        let mut map = Control::default();
        occupied.sort_unstable();
        for v in occupied {
            let i = owner[v];
            let a = self.cities[i].nation;
            map.claims.push([v, i]);
            if !boundaries {
                continue;
            }
            for &u in &self.tiles[v].near {
                let j = owner[u];
                if j != usize::MAX && v > u {
                    continue;
                }
                let ta = &self.tiles[v];
                let tb = &self.tiles[u];
                let cost = effort(ta, tb).max(0.001);
                if j == usize::MAX {
                    let limit = if tb.h <= 0. { ta.h / (ta.h - tb.h) } else { 1. };
                    let t = ((power[v] / cost).min(limit) * 10000.)
                        .round()
                        .clamp(1., 9999.) as usize;
                    map.cuts.push([v, u, t, 10000]);
                    continue;
                }
                let b = self.cities[j].nation;
                if power[v] + power[u] < cost {
                    let lo = (power[v] / cost * 10000.).floor().clamp(1., 9997.) as usize;
                    let hi = ((1. - power[u] / cost) * 10000.)
                        .ceil()
                        .clamp((lo + 1) as f64, 9999.) as usize;
                    map.cuts.push([v, u, lo, hi]);
                } else if a != b {
                    // Solve equal remaining influence on the actual edge.
                    // Retain a small capital core even under occupation.
                    let t = ((0.5 + 0.5 * (power[v] - power[u]) / cost).clamp(0.08, 0.92) * 10000.)
                        .round() as usize;
                    map.cuts.push([v, u, t, t]);
                    let towns = if a < b { [i, j] } else { [j, i] };
                    map.borders.entry(pair(a, b)).or_default().push(towns);
                }
            }
        }
        for pairs in map.borders.values_mut() {
            pairs.sort_unstable();
            pairs.dedup();
        }
        map
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sim::Route;

    // A narrow strip with no way around the middle tile, and two towns
    // whose nominal reach would overlap across it.
    fn strip() -> Sim {
        let mut s = Sim::new(721);
        for c in &mut s.cities {
            c.n = 0;
        }
        for i in 0..3 {
            let t = &mut s.tiles[i];
            let theta = i as f64 * 105. / KM;
            t.p = [theta.cos(), theta.sin(), 0.];
            t.near = match i {
                0 => vec![1],
                1 => vec![0, 2],
                _ => vec![1],
            };
            t.h = 100.;
            t.river = false;
            s.cities[i].tile = i;
            s.cities[i].nation = i;
            s.cities[i].tech.clear();
            s.cities[i].n = if i == 1 { 0 } else { 20000 };
        }
        s
    }

    #[test]
    fn the_map_and_diplomats_only_share_actual_land_crossings() {
        let mut s = strip();
        let before = s.control();
        assert_eq!(before.borders[&[0, 2]], [[0, 2]]);
        assert!(before.cuts.iter().any(|c| c[2] == c[3]));
        assert_eq!(s.diplomacy_report()["neighbors"][0]["border"], true);

        s.cities[1].n = 10000;
        let map = s.control();
        assert_eq!(
            map.borders.keys().copied().collect::<Vec<_>>(),
            [[0, 1], [1, 2]]
        );
        let d = s.diplomacy_report();
        assert!(d["neighbors"]
            .as_array()
            .unwrap()
            .iter()
            .any(|n| n["a"] == 0 && n["b"] == 2 && n["border"] == false));
        s.cities[1].n = 0;
        s.tiles[1].h = 4100.;
        s.revision += 1;
        assert!(s.control().borders.is_empty());
        assert!(s.diplomacy_report()["neighbors"]
            .as_array()
            .unwrap()
            .is_empty());
        s.tiles[1].h = 100.;
        s.revision += 1;
        assert!(s.control().borders.contains_key(&[0, 2]));
    }

    #[test]
    fn a_strait_breaks_contact_and_recalls_goods_until_a_fleet_opens_trade() {
        let mut s = strip();
        s.routes.push(Route {
            a: 0,
            b: 2,
            value: 1.,
            status: "Trade".into(),
            sea: false,
            flows: [0.; 5],
        });
        s.living.places[0].reserve[2] = 100.;
        s.goods();
        let cargo = s.systems.freight[0].cargo[2];
        let stock = s.living.places[0].reserve[2];
        assert!(cargo > 0.);
        s.tiles[1].h = -150.;
        s.revision += 1;
        s.refresh_geography();
        assert!(s.routes.is_empty() && s.systems.freight.is_empty() && s.trade_links().is_empty());
        assert!((s.living.places[0].reserve[2] - stock - cargo).abs() < 1e-8);
        assert!(s.diplomacy_report()["neighbors"]
            .as_array()
            .unwrap()
            .is_empty());
        s.cities[2].tech.insert(3);
        let links = s.trade_links();
        let route = &links[&[0, 2]];
        assert!(route.sea && !can_invade(&s.cities[0], route));
        assert_eq!(route.path, [0, 1, 2]);
        assert_eq!(s.journey(2, 0).unwrap().path, [2, 1, 0]);
        assert!(s.control().borders.is_empty());
        assert_eq!(s.diplomacy_report()["neighbors"][0]["border"], false);
    }

    #[test]
    fn map_cuts_and_national_contacts_agree_on_a_generated_world() {
        let mut s = Sim::new(721);
        let a = s.cities[0].tile;
        for (i, &tile) in s.tiles[a].near.iter().enumerate() {
            let c = &mut s.cities[i + 1];
            if s.tiles[tile].h > 0. {
                c.tile = tile;
                c.n = 25000;
            }
        }
        let d = s.diplomacy_report();
        let map = s.control();
        let cities: HashMap<_, _> = map
            .claims
            .iter()
            .map(|&[v, i]| (v, s.cities[i].nation))
            .collect();
        let mut count = 0;
        for [i, j, x, y] in map.cuts {
            assert!(x <= y && y <= 10000 && s.tiles[i].near.contains(&j));
            if x == y {
                let [a, b] = pair(cities[&i], cities[&j]);
                assert_ne!(a, b);
                assert!(d["neighbors"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|n| n["border"] == true && n["a"] == a && n["b"] == b));
                count += 1;
            }
        }
        assert!(count > 0);
    }
}
