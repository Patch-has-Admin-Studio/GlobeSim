//! Capacity is shared by every user of the same crossing, independent of
//! who paid to build it. A year's traffic influences the following year's
//! route choices. This keeps results independent of town iteration order.
use crate::{
    corridors::{BRIDGE, CANAL, RAIL, ROAD, SHIPPING},
    diplomacy::pair,
    *,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
type Edge = [usize; 2];
#[derive(Default, Serialize, Deserialize)]
pub struct Network {
    edges: BTreeMap<Edge, Load>,
    trips: Vec<(usize, usize, u32, u32, Vec<usize>, u8, u32)>,
    hubs: BTreeMap<usize, [u32; 3]>,
    #[serde(skip)]
    delayed: std::collections::HashMap<Edge, f64>,
}
#[derive(Default, Serialize, Deserialize)]
struct Load {
    works: u8,
    civil: u32,
    army: u32,
    farms: u32,
    capacity: u32,
    kind: u8,
    queue: u32,
}
impl Load {
    fn total(&self) -> u32 {
        self.civil + self.army + self.farms + self.queue
    }
    fn share(&self) -> f64 {
        (self.capacity as f64 / self.total().max(1) as f64).clamp(0.18, 1.)
    }
}
impl Network {
    pub fn rebuild(&mut self) {
        self.delayed = self
            .edges
            .iter()
            .filter(|(_, l)| l.share() < 1.)
            .map(|(&e, l)| (e, l.share()))
            .collect()
    }
    pub fn share(&self, u: usize, v: usize) -> f64 {
        if self.delayed.is_empty() {
            1.
        } else {
            self.delayed.get(&pair(u, v)).copied().unwrap_or(1.)
        }
    }
    pub fn throughput(&self, path: &[usize]) -> f64 {
        path.windows(2)
            .map(|e| self.share(e[0], e[1]))
            .fold(1., f64::min)
    }
    pub fn appeal(&self, tile: usize) -> f64 {
        self.hubs.get(&tile).map_or(0., |&[legs, demand, served]| {
            let reach = (legs.min(5) as f64 * 0.32 + (served as f64 / 120.).min(1.5)).min(2.8);
            reach - ((demand - served) as f64 / 150.).min(1.6)
        })
    }
    pub fn contested(&self, path: &[usize]) -> Option<(usize, &'static str, f64)> {
        path.windows(2)
            .filter_map(|e| {
                let l = self.edges.get(&pair(e[0], e[1]))?;
                if l.kind == 0 || l.total() < l.capacity {
                    return None;
                }
                Some((
                    e[0],
                    [
                        "road",
                        "mountain pass",
                        "river crossing",
                        "bridge",
                        "harbor",
                        "shipping lane",
                        "canal",
                    ][l.kind as usize],
                    1. - l.share(),
                ))
            })
            .max_by(|x, y| x.2.total_cmp(&y.2))
    }
    pub fn report(&self) -> Value {
        let edges: Vec<_> = self
            .edges
            .iter()
            .map(|(&[a, b], l)| {
                [
                    a,
                    b,
                    l.works as usize,
                    l.capacity as usize,
                    l.civil as usize,
                    l.army as usize,
                    l.farms as usize,
                    l.kind as usize,
                    l.queue as usize,
                ]
            })
            .collect();
        json!({"edges":edges,"hubs":self.hubs,"trips":self.trips})
    }
    fn add(&mut self, path: &[usize], trade: u32, military: u32, rural: u32) {
        for v in path.windows(2) {
            let l = self.edges.entry(pair(v[0], v[1])).or_default();
            l.civil += trade;
            l.army += military;
            l.farms += rural;
        }
    }
}
impl Sim {
    pub fn transport_year(&mut self) {
        let mut net = Network::default();
        // Include even unused infrastructure, and share every piece of it.
        for (e, flags) in self.corridors.built_edges() {
            if flags & (ROAD | BRIDGE | RAIL | SHIPPING | CANAL) != 0 {
                net.edges.entry(e).or_default().works = flags;
            }
        }
        for r in &self.routes {
            if !matches!(r.status.as_str(), "Trade" | "Alliance" | "Free trade") {
                continue;
            }
            if let Some(j) = self.journey(r.a, r.b) {
                let households = self.cities[r.a].n.min(self.cities[r.b].n);
                let cargo = r.flows.iter().map(|x| x.abs()).sum::<f64>();
                let load =
                    (4. + (households as f64).sqrt() * 0.011 + cargo.sqrt() * 0.46).min(77.) as u32;
                net.add(&j.path, load, 0, 0);
                net.trips.push((r.a, r.b, j.km, j.cost, j.path, 0, load));
            }
        }
        for (from, to, quantity) in self.corridors.goods_on_road() {
            if let Some(j) = self.journey(from, to) {
                let load = (1. + quantity.sqrt() * 1.5).min(48.) as u32;
                net.add(&j.path, load, 0, 0);
                net.trips.push((from, to, j.km, j.cost, j.path, 1, load));
            }
        }
        for w in &self.wars {
            if let Some(j) = self.invasion(w.sides[0], w.sides[1]) {
                let march = w.forces.iter().flatten().sum::<u64>();
                let load = (6. + (march as f64).sqrt() * 0.13).min(140.) as u32;
                net.add(&j.path, 0, load, 0);
                net.trips
                    .push((w.sides[0], w.sides[1], j.km, j.cost, j.path, 2, load));
            }
        }
        // The source of rural trips (kind 4) is a region, not a city.
        let km = |path: &[usize]| {
            path.windows(2)
                .map(|e| crate::travel::distance(&self.tiles[e[0]], &self.tiles[e[1]]))
                .sum::<f64>()
                .ceil() as u32
        };
        for c in &self.service.trains.columns {
            if c.ended.is_none() || c.ended == Some(self.year) {
                let load = (2. + (c.count as f64).sqrt()).min(120.) as u32;
                net.add(&c.path, 0, load, 0);
                net.trips
                    .push((c.from, c.to, km(&c.path), 0, c.path.clone(), 3, load));
            }
        }
        for (&tile, d) in &self.marches.districts {
            if d.closed > self.year || d.isolated > 0 || self.front.occupied(tile) || d.hands == 0 {
                continue;
            }
            let mut v = tile;
            let mut path = vec![tile];
            for _ in 0..48 {
                let Some(s) = self.marches.districts.get(&v) else {
                    break;
                };
                if s.via == v
                    || s.closed > self.year
                    || s.isolated > 0
                    || self.front.occupied(s.via)
                    || !self.tiles[v].near.contains(&s.via)
                {
                    break;
                }
                v = s.via;
                path.push(v);
                if v == self.cities[d.home].tile {
                    let load = 2 + d.hands / 12;
                    net.add(&path, 0, 0, load);
                    net.trips.push((tile, d.home, km(&path), 0, path, 4, load));
                    break;
                }
            }
        }
        let mut urgent = Vec::new();
        for (&[a, b], l) in &mut net.edges {
            let f = self.edge_works(a, b);
            l.works = f;
            let (u, v) = (&self.tiles[a], &self.tiles[b]);
            let rail = f & RAIL != 0;
            let water = u.h.min(v.h) <= 0.;
            let road = f & ROAD != 0;
            let coast = water && u.h.max(v.h) > 0.;
            let crossing = u.river != v.river;
            let pass = u.h.max(v.h) > 1550. || (u.h - v.h).abs() > 850.;
            let (kind, base) = if water {
                if f & CANAL != 0 {
                    (6, 114)
                } else if coast {
                    (
                        4,
                        if self.corridors.dock(a) || self.corridors.dock(b) {
                            142
                        } else {
                            26
                        },
                    )
                } else {
                    (5, if f & SHIPPING != 0 { 164 } else { 66 })
                }
            } else if crossing && f & BRIDGE == 0 {
                (2, if road { 48 } else { 25 })
            } else {
                let k = if crossing {
                    3
                } else if pass {
                    1
                } else {
                    0
                };
                let n = if rail {
                    250
                } else if road {
                    105
                } else {
                    37
                };
                (k, if pass { n * 5 / 9 } else { n })
            };
            l.kind = kind;
            l.capacity = if self.front.occupied(a) || self.front.occupied(b) {
                base / 2
            } else {
                base
            };
            let old = self.network.edges.get(&[a, b]);
            l.queue = old.map_or(0, |x| {
                (x.total().saturating_sub(x.capacity) / 3).min(l.capacity)
            });
            for p in [a, b] {
                let h = net.hubs.entry(p).or_default();
                h[0] += 1;
                h[1] += l.total();
                h[2] += l.total().min(l.capacity);
            }
            if l.share() < 0.52 && old.is_none_or(|x| x.share() > 0.7) {
                urgent.push((l.total() - l.capacity, a, b, l.capacity, l.total()));
            }
        }
        urgent.sort_unstable_by(|a, b| b.cmp(a));
        for (_, a, b, capacity, demand) in urgent.into_iter().take(3) {
            let i = self.marches.districts.get(&a).map(|d| d.home).or_else(|| {
                self.cities
                    .iter()
                    .position(|c| c.n > 0 && (c.tile == a || c.tile == b))
            });
            if let Some(i) = i {
                self.land_note(i,a,"Bottleneck",format!("Region {a} to {b} could carry only {capacity} of {demand} transport loads. Shipments face delays"));
            }
        }
        net.rebuild();
        self.network = net;
        self.navigation.get_mut().invalidate();
    }
}
