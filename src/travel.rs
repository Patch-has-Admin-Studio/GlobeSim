//! Least-cost journeys over the same triangular mesh used by the globe.
use crate::{
    sim::{City, Sim},
    world::{dot, Tile},
};
use serde::Serialize;
use std::{cmp::Reverse, collections::BinaryHeap};

const EARTH_KM: f64 = 6371.;
const SAILING: usize = 3;
const PASS_LINE: f64 = 1850.;

#[derive(Clone, Debug, Serialize)]
pub(crate) struct Journey {
    pub path: Vec<usize>,
    pub km: u32,
    pub cost: u32,
    pub mountains: bool,
    pub river: bool,
    pub sea: bool,
    pub trade: f64,
    pub military: f64,
    pub contact: f64,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub works: Vec<&'static str>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub tolls: Vec<[usize; 2]>,
    // Directional clearance for this civilian path. An army can still look
    // for a detour through states that granted permission.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub denied: Vec<[usize; 2]>,
}

pub fn can_invade(city: &City, journey: &Journey) -> bool {
    !journey.sea || city.tech.contains(&SAILING)
}

// Distances on the unit sphere. The chord is a lower bound, even across the date line.
fn chord(a: &Tile, b: &Tile) -> f64 {
    (2. * (1. - dot(a.p, b.p).clamp(-1., 1.))).sqrt()
}

pub(crate) fn distance(a: &Tile, b: &Tile) -> f64 {
    let d = chord(a, b);
    // Real edges are short. Expand 2 asin(d/2) here to avoid a trig call per relaxation.
    if d < 0.03 {
        let q = d * d;
        EARTH_KM * d * (1. + q * (1. / 24. + q * 3. / 640.))
    } else {
        2. * EARTH_KM * (0.5 * d).asin()
    }
}

// A merchant can use either partner's vessels. Mobilization separately checks
// the attacking city, so an army cannot borrow its opponent's fleet.
struct Transport {
    sail: bool,
    road: f64,
    sea: f64,
    river: f64,
    embark: f64,
    ocean: f64,
    climb: f64,
    ford: f64,
}

impl Transport {
    fn new(s: &Sim, i: usize, j: usize) -> Self {
        let tech = |k| s.cities[i].tech.contains(&k) || s.cities[j].tech.contains(&k);
        let works = s.living.places[i]
            .infrastructure
            .min(s.living.places[j].infrastructure)
            .clamp(0., 1.);
        let tunnels = u8::from(tech(8)) as f64;
        let barriers = u8::from(tech(11)) as f64;
        let steel = u8::from(tech(14)) as f64;
        let navigation = u8::from(tech(16)) as f64;
        let steam = u8::from(tech(18)) as f64;
        let engines = u8::from(tech(21)) as f64;
        let road = 1.15 - 0.19 * works - 0.05 * steel - 0.07 * steam - 0.10 * engines;
        Self {
            sail: tech(SAILING),
            road,
            sea: 1.08 - 0.10 * works - 0.17 * navigation - 0.10 * steam - 0.08 * engines,
            river: (road - 0.18).max(0.65),
            embark: 0.52 - 0.20 * works - 0.10 * navigation,
            ocean: 0.28 - 0.23 * navigation,
            climb: 1.15 - 0.22 * works - 0.40 * tunnels - 0.14 * barriers - 0.11 * engines,
            ford: 0.29 - 0.10 * works - 0.13 * steel,
        }
    }

    fn minimum(&self) -> f64 {
        // All other costs are nonnegative. Keep this above the caller's 0.60 lower bound.
        if self.sail {
            self.river.min(self.sea)
        } else {
            self.river
        }
    }

    fn rate(&self, a: &Tile, b: &Tile) -> f64 {
        let high = a.h.max(b.h);
        let low = a.h.min(b.h);
        if low <= 0. {
            if !self.sail {
                return f64::INFINITY;
            }
            return self.sea
                + if high > 0. { self.embark } else { 0. }
                + if low < -800. { self.ocean } else { 0. };
        }
        let rise = high - low;
        if a.river && b.river && high <= PASS_LINE && rise <= 450. {
            return self.river;
        }
        // Climbing into a pass is cheaper than cresting an adjacent peak.
        // Continuous high ground remains difficult even when the next leg is level.
        let relief = rise / 1800. + ((high + low) * 0.5 - 1400.).max(0.) / 1900.;
        self.road + relief * self.climb + if a.river || b.river { self.ford } else { 0. }
    }
}

#[derive(Clone, Copy)]
struct Visit {
    cost: f64,
    parent: usize,
    settled: bool,
}
const UNSEEN: Visit = Visit {
    cost: f64::INFINITY,
    parent: usize::MAX,
    settled: false,
};

/// Scratch space used by many A* searches. No terrain or technology is cached.
pub(crate) struct Router {
    visits: Vec<Visit>,
    touched: Vec<usize>,
    queue: BinaryHeap<Reverse<(u64, usize)>>,
}

impl Router {
    pub(crate) fn new(tiles: &[Tile]) -> Self {
        Self {
            visits: vec![UNSEEN; tiles.len()],
            touched: Vec::new(),
            queue: BinaryHeap::new(),
        }
    }

    pub(crate) fn find(&mut self, s: &Sim, i: usize, j: usize, limit: f64) -> Option<Journey> {
        self.search(s, i, j, limit, false)
    }

    // An attacker whose merchants use a foreign fleet must look for a pass
    // or land bridge before conceding that the opposing shore is unreachable.
    pub(crate) fn military(&mut self, s: &Sim, i: usize, j: usize, limit: f64) -> Option<Journey> {
        self.search(s, i, j, limit, true)
    }

    fn search(
        &mut self,
        s: &Sim,
        i: usize,
        j: usize,
        limit: f64,
        military: bool,
    ) -> Option<Journey> {
        let (x, z) = (s.cities.get(i)?, s.cities.get(j)?);
        if limit.is_nan() || limit < 0. || x.n == 0 || z.n == 0 {
            return None;
        }
        let (start, end) = (x.tile, z.tile);
        let tiles = &s.tiles;
        let (source, target) = (tiles.get(start)?, tiles.get(end)?);
        if source.h <= 0. || target.h <= 0. {
            return None;
        }
        let mut transport = Transport::new(s, i, j);
        transport.sail &= !military || x.tech.contains(&SAILING);
        // Infrastructure can make an indirect route preferable. Bound the
        // heuristic by the fastest constructed railway.
        let min_rate = if s.corridors.built() {
            0.60
        } else {
            transport.minimum()
        };
        let air = if start == end {
            0.
        } else {
            distance(source, target)
        };
        if air * min_rate > limit {
            return None;
        }
        // Reset only the handful of nodes touched by the previous search.
        self.queue.clear();
        for k in self.touched.drain(..) {
            self.visits[k] = UNSEEN;
        }
        self.visits.resize(tiles.len(), UNSEEN);
        self.visits[start].cost = 0.;
        self.touched.push(start);
        self.queue.push(Reverse((0, start)));
        while let Some(Reverse((_, u))) = self.queue.pop() {
            if self.visits[u].settled {
                continue;
            }
            let cost = self.visits[u].cost;
            if u == end {
                let mut journey = self.describe(tiles, start, end, cost, air);
                journey.works = s.route_features(&journey.path);
                let service = s.network.throughput(&journey.path);
                if service < 1. {
                    journey.works.push("Congested");
                    journey.trade *= service;
                    journey.military *= service.sqrt();
                }
                if !military {
                    for &tile in &journey.path {
                        let fee = s.passage_rate(x.nation, z.nation, tile)?;
                        if let Some(n) = s
                            .transit_owner(tile)
                            .filter(|&n| n != x.nation && n != z.nation)
                        {
                            for (source, target) in [(x.nation, z.nation), (z.nation, x.nation)] {
                                if !s.military_access(source, target, tile)
                                    && !journey.denied.contains(&[source, n])
                                {
                                    journey.denied.push([source, n]);
                                }
                            }
                        }
                        if fee != 0 {
                            let n = s.transit_owner(tile)?;
                            if !journey.tolls.contains(&[n, fee]) {
                                journey.tolls.push([n, fee]);
                            }
                        }
                    }
                }
                return Some(journey);
            }
            self.visits[u].settled = true;
            let from = &tiles[u];
            for &v in &from.near {
                if self.visits[v].settled {
                    continue;
                }
                let to = &tiles[v];
                let rate = transport.rate(from, to);
                if !rate.is_finite() {
                    continue;
                }
                let fee = if military {
                    if !s.military_access(x.nation, z.nation, v) {
                        continue;
                    }
                    0
                } else {
                    let Some(fee) = s.passage_rate(x.nation, z.nation, v) else {
                        continue;
                    };
                    fee
                };
                let rate = s.improved_cost(u, v, rate)
                    * (1. + fee as f64 * 0.01)
                    * (1. + 0.60 * (1. / s.network.share(u, v) - 1.));
                let next = cost + distance(from, to) * rate;
                if next >= self.visits[v].cost || next > limit {
                    continue;
                }
                let estimate = next + chord(to, target) * EARTH_KM * min_rate;
                if estimate > limit {
                    continue;
                }
                if self.visits[v].cost.is_infinite() {
                    self.touched.push(v);
                }
                self.visits[v].cost = next;
                self.visits[v].parent = u;
                // Nonnegative IEEE floats sort by their bits. Tile id breaks ties.
                self.queue.push(Reverse((estimate.to_bits(), v)));
            }
        }
        None
    }

    fn describe(
        &self,
        tiles: &[Tile],
        start: usize,
        mut end: usize,
        cost: f64,
        air: f64,
    ) -> Journey {
        let mut path = vec![end];
        let mut km = 0.;
        while end != start {
            let prev = self.visits[end].parent;
            km += distance(&tiles[end], &tiles[prev]);
            path.push(prev);
            end = prev;
        }
        path.reverse();
        let mountains = path.iter().any(|&k| tiles[k].h > PASS_LINE);
        let river = path.iter().any(|&k| tiles[k].h > 0. && tiles[k].river);
        let sea = path.iter().any(|&k| tiles[k].h <= 0.);
        // Effort per direct kilometre accounts for both terrain and circuitous paths.
        // A long line of supply is more fragile than diplomatic communication.
        let ease = if cost > 0. { air / cost } else { 1. };
        let trade = ease / (1. + km / 6500.);
        let military = ease * if sea { 0.81 } else { 1. } / (1. + km / 3600.);
        let contact = ease.sqrt() / (1. + cost / 8500.);
        Journey {
            tolls: Vec::new(),
            denied: Vec::new(),
            works: Vec::new(),
            path,
            km: km.round() as u32,
            cost: cost.ceil() as u32,
            mountains,
            river,
            sea,
            trade: trade.clamp(0.10, 1.20),
            military: military.clamp(0.10, 1.20),
            contact: contact.clamp(0.10, 1.20),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // A controlled fragment of the real tile graph. The coordinates straddle
    // the longitude seam so a planar distance calculation would fail.
    fn graph(points: &[(f64, f64)], edges: &[(usize, usize)]) -> Sim {
        let mut s = Sim::new(721);
        for (i, &(x, y)) in points.iter().enumerate() {
            let lon = std::f64::consts::PI + (x - 50.) / EARTH_KM;
            let lat = y / EARTH_KM;
            let t = &mut s.tiles[i];
            t.p = [lat.cos() * lon.cos(), lat.sin(), lat.cos() * lon.sin()];
            t.h = 100.;
            t.river = false;
            t.near.clear();
        }
        for &(a, b) in edges {
            s.tiles[a].near.push(b);
            s.tiles[b].near.push(a);
        }
        s.cities[0].tile = 0;
        s.cities[1].tile = points.len() - 1;
        s
    }

    #[test]
    fn pass_beats_a_peak_and_repeated_searches_read_current_terrain() {
        let mut s = graph(
            &[(0., 0.), (100., 0.), (100., 80.), (200., 0.)],
            &[(0, 1), (1, 3), (0, 2), (2, 3)],
        );
        let mut router = Router::new(&s.tiles);
        s.tiles[1].h = 3800.;
        let pass = router.find(&s, 0, 1, 500.).unwrap();
        assert_eq!(pass.path, [0, 2, 3]);
        assert_eq!(pass.km, 256);
        assert!(!pass.mountains && !pass.sea);
        assert!(can_invade(&s.cities[0], &pass));
        assert!(router.find(&s, 0, 1, pass.cost as f64 - 1.).is_none());
        let back = router.find(&s, 1, 0, pass.cost as f64).unwrap();
        assert_eq!(back.path, [3, 2, 0]);
        assert_eq!(back.cost, pass.cost);
        s.tiles[2].h = -100.;
        let peak = router.find(&s, 0, 1, f64::INFINITY).unwrap();
        assert_eq!(peak.path, [0, 1, 3]);
        assert!(peak.mountains && peak.cost > pass.cost);
        assert!(
            peak.trade < pass.trade && peak.military < pass.military && peak.contact < pass.contact
        );
        s.cities[1].tech.extend([8, 11, 21]);
        let tunnel = router.find(&s, 0, 1, peak.cost as f64).unwrap();
        assert!(tunnel.cost < peak.cost);
        s.tiles[1].h = 100.;
        let plain = router.find(&s, 0, 1, 250.).unwrap();
        assert_eq!(plain.km, 200);
        assert!(!plain.mountains && plain.cost < pass.cost);
    }

    #[test]
    fn shipping_needs_sailing_and_invaders_cannot_borrow_the_defenders_fleet() {
        let mut s = graph(
            &[(0., 0.), (100., 0.), (200., 0.), (300., 0.)],
            &[(0, 1), (1, 2), (2, 3)],
        );
        let mut router = Router::new(&s.tiles);
        s.tiles[1].h = -900.;
        s.tiles[2].h = 0.;
        s.cities[1].tech.insert(16);
        assert!(router.find(&s, 0, 1, f64::INFINITY).is_none());
        s.cities[1].tech.insert(SAILING);
        let route = router.find(&s, 0, 1, 800.).unwrap();
        assert!(route.sea && route.km == 300);
        assert!(!can_invade(&s.cities[0], &route));
        assert!(can_invade(&s.cities[1], &route));
        s.cities[0].tech.extend([SAILING, 18, 21]);
        let modern = router.find(&s, 0, 1, 800.).unwrap();
        assert!(modern.cost < route.cost && can_invade(&s.cities[0], &modern));
        s.tiles[1].near.retain(|&i| i != 2);
        assert!(router.find(&s, 0, 1, f64::INFINITY).is_none());
    }

    #[test]
    fn crossing_a_river_costs_more_than_traveling_down_a_connected_valley() {
        let mut s = graph(&[(0., 0.), (100., 0.), (200., 0.)], &[(0, 1), (1, 2)]);
        let mut router = Router::new(&s.tiles);
        let dry = router.find(&s, 0, 1, 500.).unwrap();
        assert!(!dry.sea && !dry.river);
        s.tiles[1].river = true;
        let ford = router.find(&s, 0, 1, 500.).unwrap();
        assert!(ford.river && ford.cost > dry.cost);
        s.cities[0].tech.insert(14);
        let bridge = router.find(&s, 0, 1, 500.).unwrap();
        assert!(bridge.cost < ford.cost);
        s.living.places[0].infrastructure = 0.;
        assert!(router.find(&s, 0, 1, 500.).unwrap().cost > bridge.cost);
        s.living.places[0].infrastructure = 1.;
        s.tiles[0].river = true;
        s.tiles[2].river = true;
        let valley = router.find(&s, 0, 1, 500.).unwrap();
        assert!(valley.river && !valley.sea && valley.cost < dry.cost);
        assert!(valley.trade > dry.trade);
        s.cities[1].tech.extend(0..36);
        let fastest = router.find(&s, 0, 1, 500.).unwrap();
        assert!(fastest.cost as f64 >= 0.60 * 200.);
        assert!(router.find(&s, 0, 1, 119.).is_none());
    }

    #[test]
    fn zero_distance_and_generated_globe_paths_are_valid() {
        let mut s = Sim::new(721);
        let mut router = Router::new(&s.tiles);
        let a = s.cities[0].tile;
        s.cities[1].tile = a;
        let local = router.find(&s, 0, 1, 0.).unwrap();
        assert_eq!(local.path, [a]);
        assert_eq!((local.km, local.cost), (0, 0));
        assert_eq!((local.trade, local.military, local.contact), (1., 1., 1.));
        let b = s.cities[2].tile;
        s.cities[0].tech.insert(SAILING);
        let route = router.find(&s, 0, 2, f64::INFINITY).unwrap();
        assert_eq!(route.path.first(), Some(&a));
        assert_eq!(route.path.last(), Some(&b));
        assert!(route
            .path
            .windows(2)
            .all(|p| s.tiles[p[0]].near.contains(&p[1])));
        assert!(route.cost as f64 >= 0.60 * distance(&s.tiles[a], &s.tiles[b]));
        for scale in [route.trade, route.military, route.contact] {
            assert!((0.1..=1.2).contains(&scale));
        }
    }
}
