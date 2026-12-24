//! Territorial passage and persistent, geography-dependent public works.
//! Save the investments, treaties, production and freight. Rebuild the routing
//! indexes from the same political control field used by the map.
use crate::{
    diplomacy::{country_name, pair},
    sim::{record, City, Sim},
    travel::Journey,
    world::Tile,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap};

type Pair = [usize; 2];
const NONE: usize = usize::MAX;
pub(crate) const ROAD: u8 = 1;
pub(crate) const BRIDGE: u8 = 2;
pub(crate) const RAIL: u8 = 4;
pub(crate) const SHIPPING: u8 = 8;
pub(crate) const CANAL: u8 = 16;
const GRID: u8 = 32;
pub(crate) const GOODS: [&str; 8] = [
    "Oil",
    "Coal",
    "Copper",
    "Uranium",
    "Rare earths",
    "Fuel",
    "Components",
    "Machinery",
];
const TECH: [usize; 5] = [18, 5, 5, 25, 24];

#[derive(Default, Serialize, Deserialize)]
pub struct Corridors {
    links: BTreeMap<Pair, Link>,
    towns: Vec<Industry>,
    rates: BTreeMap<usize, f64>,
    policy: BTreeMap<Pair, Treaty>,
    gates: BTreeMap<usize, Gate>,
    // Deposits belong to terrain. A new occupation never refills a mine.
    seams: BTreeMap<usize, Seam>,
    freight: Vec<Consignment>,
    income: BTreeMap<usize, f64>,
    #[serde(skip)]
    map: AccessMap,
}

#[derive(Default)]
struct AccessMap {
    owner: Vec<usize>,
    edges: HashMap<Pair, u8>,
    built: Vec<bool>,
    ports: Vec<bool>,
    has_port: bool,
    chokes: BTreeMap<usize, Choke>,
    stamp: (u64, u64, u64),
    mines: Vec<Vec<usize>>,
    war: BTreeSet<Pair>,
}
#[derive(Serialize, Deserialize)]
struct Gate {
    owner: usize,
    closed: bool,
}
#[derive(Serialize)]
struct Choke {
    tile: usize,
    owner: usize,
    kind: &'static str,
    closed: bool,
    traffic: usize,
}
#[derive(Serialize, Deserialize)]
struct Seam {
    kind: usize,
    remaining: f64,
}
#[derive(Serialize, Deserialize)]
struct Treaty {
    mode: String,
    until: u64,
}
#[derive(Serialize, Deserialize)]
struct Link {
    path: Vec<usize>,
    flags: u8,
    damaged_until: u64,
    since: u64,
    sponsor: usize,
    firm: u32,
}
#[derive(Serialize, Deserialize, Default)]
struct Industry {
    port: bool,
    power: f64,
    generation: f64,
    demand: f64,
    grid: usize,
    produced: [f64; 8],
    stock: [f64; 8],
    imports: [f64; 8],
    exports: [f64; 8],
    supplier: [Option<usize>; 8],
    dependency: [f64; 8],
    transit: f64,
    tariffs: f64,
}
#[derive(Serialize, Deserialize)]
struct Consignment {
    from: usize,
    to: usize,
    kind: usize,
    quantity: f64,
    due: u64,
    price: f64,
    carrier: usize,
}

pub(crate) fn geology(tile: usize, t: &Tile) -> Option<usize> {
    let seed = (tile as u64 + 53).wrapping_mul(11400714819323198485);
    let roll = (seed >> 48) as usize % 100;
    let kind = match roll {
        0..=14 if t.h < 1200. => 0,
        15..=34 => 1,
        35..=54 if t.ore > 0.16 => 2,
        55..=61 if t.ore > 0.30 => 3,
        62..=73 if t.ore > 0.25 => 4,
        _ => return None,
    };

    Some(kind)
}
fn coastal(tiles: &[Tile], tile: usize) -> bool {
    tiles[tile].h > 0. && tiles[tile].near.iter().any(|&u| tiles[u].h <= 0.)
}
// Two separated shores or inlets, rather than two neighboring coastline points.
fn neck(tiles: &[Tile], v: usize, land: bool) -> bool {
    let near = &tiles[v].near;
    near.iter().any(|&a| {
        (tiles[a].h > 0.) == land
            && near
                .iter()
                .any(|&b| b != a && (tiles[b].h > 0.) == land && !tiles[a].near.contains(&b))
    })
}

impl Corridors {
    /// A resource settlement moves actual stored minerals, not unmined reserves.
    pub(crate) fn transfer_stock(&mut self, from: usize, to: usize, share: f64) -> f64 {
        if from == to || from.max(to) >= self.towns.len() || !share.is_finite() {
            return 0.;
        }
        let mut amount = 0.;
        for k in 0..5 {
            let moved = self.towns[from].stock[k] * share.clamp(0., 1.);
            self.towns[from].stock[k] -= moved;
            self.towns[to].stock[k] += moved;
            amount += moved;
        }
        amount
    }
    pub(crate) fn pressure(&self, i: usize, j: usize, embargo: bool) -> f64 {
        if !embargo {
            return 0.;
        }
        let mut tension = 0f64;
        for (town, supplier) in [(i, j), (j, i)] {
            let Some(t) = self.towns.get(town) else {
                continue;
            };
            for k in 0..8 {
                if t.supplier[k] == Some(supplier) {
                    let shortage = 1. / (1. + t.stock[k]);
                    tension = tension.max(t.dependency[k] * (0.08 + shortage * 0.20));
                }
            }
        }
        tension
    }
    pub(crate) fn damage_bridges(&mut self, i: usize, year: u64) {
        for (towns, link) in &mut self.links {
            if towns.contains(&i) && link.flags & BRIDGE != 0 {
                link.damaged_until = year + 8;
            }
        }
        self.map.stamp = (0, 0, 0);
    }
    pub(crate) fn factory_factor(&self, i: usize, c: &City) -> f64 {
        let Some(t) = self.towns.get(i) else {
            return 1.;
        };
        if !c.tech.contains(&20) || t.demand == 0. {
            return 1.;
        }
        0.82 + 0.18 * t.power + (t.stock[7] * 0.025).min(0.12)
    }
    fn mode(&self, owner: usize, guest: usize, y: u64) -> &str {
        self.policy
            .get(&[owner, guest])
            .filter(|t| t.until > y)
            .map_or("", |t| t.mode.as_str())
    }
    pub(crate) fn passage(&self, tile: usize) -> Option<usize> {
        self.map.owner.get(tile).copied().filter(|n| *n != NONE)
    }
    fn active(&self, tile: usize, owner: usize) -> bool {
        self.gates
            .get(&tile)
            .is_some_and(|g| g.owner == owner && g.closed)
    }
    fn enemy(&self, a: usize, b: usize) -> bool {
        self.map.war.contains(&pair(a, b))
    }
    pub(crate) fn operator(&self, towns: Pair, journey: &Journey, year: u64) -> Option<usize> {
        let l = self.links.get(&towns)?;
        (l.damaged_until <= year && l.path == journey.path).then_some(l.sponsor)
    }
    pub(crate) fn pay_tolls(
        &mut self,
        journey: &Journey,
        i: usize,
        j: usize,
        cities: &mut [City],
        volume: f64,
    ) {
        if journey.tolls.is_empty() {
            return;
        }
        for &[owner, pct] in &journey.tolls {
            for k in [i, j] {
                let duty = (volume * 0.000015 * pct as f64).min(cities[k].wealth.max(0.));
                cities[k].wealth -= duty;
                *self.income.entry(owner).or_default() += duty;
                self.towns[k].transit += duty;
            }
        }
    }
}
impl Sim {
    pub fn has_port(&self, i: usize) -> bool {
        self.corridors.towns.get(i).is_some_and(|t| t.port)
            && self
                .cities
                .get(i)
                .is_some_and(|c| c.n > 0 && coastal(&self.tiles, c.tile))
    }
    pub fn transit_owner(&self, tile: usize) -> Option<usize> {
        self.corridors.passage(tile)
    }
    pub fn military_access(&self, origin: usize, target: usize, tile: usize) -> bool {
        let Some(n) = self.transit_owner(tile) else {
            return true;
        };
        if n == origin || n == target {
            return true;
        }
        let c = &self.corridors;
        if c.enemy(n, origin) || c.active(tile, n) {
            return false;
        }
        match c.mode(n, origin, self.year) {
            "Army access" => true,
            "Close transit" | "Civilian only" => false,
            _ => self.diplomacy.allied(n, origin) && !self.diplomacy.allied(n, target),
        }
    }
    // Rate is an integer percentage. None indicates a hard transit barrier.
    pub(crate) fn passage_rate(&self, a: usize, b: usize, v: usize) -> Option<usize> {
        let Some(n) = self.transit_owner(v) else {
            return Some(0);
        };
        if n == a || n == b {
            return Some(0);
        }
        let c = &self.corridors;
        if c.active(v, n) {
            return None;
        }
        let mut rate = 0;
        for guest in [a, b] {
            if c.enemy(n, guest) || self.diplomacy.sanctioned(n, guest) {
                return None;
            }
            let fee = match c.mode(n, guest, self.year) {
                "Close transit" => return None,
                "Open transit" | "Army access" => 0,
                "Raise tolls" => 18,
                _ if self.diplomacy.allied(n, guest) || self.diplomacy.free_trade(n, guest) => 0,
                _ if self.diplomacy.hostile(n, guest) => 12,
                _ => 4,
            };
            rate += fee
        }
        Some(rate / 2)
    }
    pub(crate) fn edge_works(&self, u: usize, v: usize) -> u8 {
        let m = &self.corridors.map;
        if !m.built.get(u).copied().unwrap_or(false) {
            return 0;
        }
        m.edges.get(&pair(u, v)).copied().unwrap_or_default()
    }
    pub(crate) fn improved_cost(&self, u: usize, v: usize, rate: f64) -> f64 {
        let f = self.edge_works(u, v);
        let (a, b) = (&self.tiles[u], &self.tiles[v]);
        if a.h <= 0. || b.h <= 0. {
            let dock = |k| self.corridors.map.ports.get(k).copied().unwrap_or(false);
            let embark = (a.h > 0. && dock(u)) || (b.h > 0. && dock(v));
            return (rate
                - if f & CANAL != 0 {
                    0.55
                } else if f & SHIPPING != 0 {
                    0.14
                } else {
                    0.
                }
                - if embark { 0.15 } else { 0. })
            .max(0.60);
        }
        let factor = if f & RAIL != 0 {
            0.59
        } else if f & ROAD != 0 {
            0.83
        } else {
            1.
        };
        let bridge = if f & BRIDGE != 0 && (a.river || b.river) {
            0.91
        } else {
            1.
        };
        (rate * factor * bridge).max(0.60)
    }
    pub(crate) fn route_features(&self, path: &[usize]) -> Vec<&'static str> {
        let flags = path
            .windows(2)
            .fold(0, |m, p| m | self.edge_works(p[0], p[1]));
        [
            (ROAD, "Road"),
            (BRIDGE, "Bridge"),
            (RAIL, "Rail"),
            (CANAL, "Canal"),
            (SHIPPING, "Shipping lane"),
            (GRID, "Power line"),
        ]
        .into_iter()
        .filter_map(|(f, label)| (flags & f != 0).then_some(label))
        .collect()
    }
    pub fn prepare_corridors(&mut self) {
        self.corridors
            .towns
            .resize_with(self.cities.len(), Industry::default);
        // The stamp covers ownership, coast edits and the diplomatic cycle.
        let owners = self.cities.iter().enumerate().fold(1_u64, |h, (i, c)| {
            h.wrapping_mul(131).wrapping_add(if c.n == 0 {
                0
            } else {
                ((c.nation + 1) * 40963 + c.tile + i) as u64
            })
        });
        let owners = self.front.held.iter().fold(owners, |h, (&tile, x)| {
            h.wrapping_mul(131)
                .wrapping_add((tile * 40963 + x.home) as u64)
        });
        let stamp = (
            self.revision,
            self.year,
            owners.wrapping_add(self.marches.districts.len() as u64),
        );
        let war = self.opponents();
        if self.corridors.map.stamp == stamp && self.corridors.map.war == war {
            return;
        }
        let claims = self.corridor_claims();
        let mut map = AccessMap {
            stamp,
            war,
            owner: vec![NONE; self.tiles.len()],
            built: vec![false; self.tiles.len()],
            ports: vec![false; self.tiles.len()],
            mines: vec![vec![]; self.cities.len()],
            ..Default::default()
        };
        for (i, t) in self.corridors.towns.iter_mut().enumerate() {
            if t.port {
                let c = &self.cities[i];
                t.port = c.n > 0 && coastal(&self.tiles, c.tile);
                map.ports[c.tile] = t.port;
                map.has_port |= t.port;
            }
        }
        let mut waters = BTreeMap::new();
        for [tile, i] in claims {
            let t = &self.tiles[tile];
            let c = &self.cities[i];
            map.owner[tile] = c.nation;
            if t.h >= 1350. && t.near.iter().any(|&u| self.tiles[u].h > t.h + 100.) {
                map.chokes.insert(
                    tile,
                    Choke {
                        tile,
                        owner: c.nation,
                        kind: "Pass",
                        closed: false,
                        traffic: 0,
                    },
                );
            }
            for &v in &t.near {
                if self.tiles[v].h <= 0. && neck(&self.tiles, v, true) {
                    let score = (self.has_port(i), c.n, std::cmp::Reverse(c.nation));
                    let best = waters.entry(v).or_insert(score);
                    *best = (*best).max(score);
                }
            }
            // A tile's geology is stable across border changes and reloads.
            if let Some(d) = self.marches.districts.get(&tile) {
                if d.strength < 45 || d.closed > self.year {
                    continue;
                }
                if d.road
                    && !self.front.occupied(tile)
                    && !self.front.occupied(d.via)
                    && self.tiles[d.via].h > 0.
                    && self.tiles[tile].near.contains(&d.via)
                {
                    *map.edges.entry(pair(tile, d.via)).or_default() |= ROAD;
                    map.built[tile] = true;
                    map.built[d.via] = true;
                }
            }
            if self.front.occupied(tile) {
                continue;
            }
            let Some(kind) = geology(tile, t) else {
                continue;
            };
            let seam = self.corridors.seams.entry(tile).or_insert(Seam {
                kind,
                remaining: 12000. * (0.25 + t.ore),
            });
            if seam.remaining > 0. {
                map.mines[i].push(tile)
            }
        }
        for (tile, (_, _, owner)) in waters {
            let owner = owner.0;
            map.owner[tile] = owner;
            map.chokes.insert(
                tile,
                Choke {
                    tile,
                    owner,
                    kind: "Strait",
                    closed: false,
                    traffic: 0,
                },
            );
        }
        // An abandoned carrier cannot maintain a contract. A flooded road
        // must be rebuilt as a sea lane, and a filled-in channel as a road.
        self.corridors.links.retain(|&[i, j], link| {
            let water = link.path.iter().any(|&v| self.tiles[v].h <= 0.);
            let lane = link.flags & SHIPPING != 0;
            self.cities[i].n > 0
                && self.cities[j].n > 0
                && water == lane
                && (!lane || map.ports[self.cities[i].tile] || map.ports[self.cities[j].tile])
        });
        for link in self.corridors.links.values() {
            if link.damaged_until > self.year {
                continue;
            }
            for p in link.path.windows(2) {
                let water = self.tiles[p[0]].h <= 0. || self.tiles[p[1]].h <= 0.;
                if water && link.flags & SHIPPING == 0 {
                    continue;
                }
                let edge = map.edges.entry(pair(p[0], p[1])).or_default();
                *edge |= link.flags & !CANAL;
                for &tile in p {
                    map.built[tile] = true;
                    let owner = map.owner[tile];
                    if owner == NONE {
                        continue;
                    }
                    let kind = if link.flags & CANAL != 0
                        && self.tiles[tile].h > 0.
                        && neck(&self.tiles, tile, false)
                    {
                        *edge |= CANAL;
                        "Canal"
                    } else if link.flags & BRIDGE != 0 && self.tiles[tile].river {
                        "Bridge"
                    } else {
                        continue;
                    };
                    map.chokes.insert(
                        tile,
                        Choke {
                            tile,
                            owner,
                            kind,
                            closed: false,
                            traffic: 0,
                        },
                    );
                }
            }
        }
        for c in map.chokes.values_mut() {
            c.closed = self.corridors.active(c.tile, c.owner);
        }
        self.corridors
            .gates
            .retain(|tile, g| map.chokes.get(tile).is_some_and(|c| g.owner == c.owner));
        self.corridors.map = map;
        self.navigation.get_mut().invalidate();
    }

    // Public works spend city wealth and physical timber or steel. A private
    // carrier can co-invest when a route reaches a second country.
    fn construct(&mut self, i: usize, j: usize, cmd: &str) -> Result<(), String> {
        let c = &self.cities[i];
        let port = cmd == "Build port";
        let (flag, tech, cost) = match cmd {
            "Build road" => (ROAD, None, 0.7),
            "Build bridge" => (BRIDGE, Some(5), 0.9),
            "Build railway" => (RAIL, Some(18), 1.8),
            "Build grid" => (GRID, Some(20), 1.4),
            "Build canal" => (CANAL, Some(18), 3.0),
            "Build port" => (0, Some(3), 1.2),
            "Shipping lane" => (SHIPPING, Some(3), 0.8),
            _ => return Err("Unknown public work".into()),
        };
        if let Some(k) = tech.filter(|k| !c.tech.contains(k)) {
            return Err(format!(
                "{} must first discover {}",
                c.name,
                crate::sim::TECH[k]
            ));
        }
        let key = pair(i, j);
        let old = self.corridors.links.get(&key);
        let flags = old.map_or(0, |l| l.flags);
        let path = if port {
            if !coastal(&self.tiles, c.tile) || self.has_port(i) {
                return Err("Choose a coastline without a port".into());
            }
            vec![c.tile]
        } else {
            let Some(other) = self.cities.get(j).filter(|x| x.n > 0 && j != i) else {
                return Err("Choose a second inhabited town".into());
            };
            if self.corridors.enemy(c.nation, other.nation)
                || self.diplomacy.sanctioned(c.nation, other.nation)
            {
                return Err("The partner is at war or under sanctions".into());
            }
            if flags & flag != 0 {
                return Err("This corridor already has that improvement".into());
            }
            let route = self
                .journey(key[0], key[1])
                .ok_or("No open route to the partner")?;
            let path = old.map_or(route.path, |l| l.path.clone());
            let sea = path.iter().any(|&t| self.tiles[t].h <= 0.);
            if sea && flag & (SHIPPING | CANAL) != 0 {
                if !self.has_port(i) && !self.has_port(j) {
                    return Err("A sea lane needs a port at one end".into());
                }
                if flag == CANAL
                    && !path.iter().any(|&v| {
                        self.tiles[v].h > 0.
                            && neck(&self.tiles, v, false)
                            && self.transit_owner(v) == Some(c.nation)
                    })
                {
                    return Err("This route needs a controlled isthmus between two inlets".into());
                }
            } else if sea || flag & (SHIPPING | CANAL) != 0 {
                return Err("Choose a matching land or sea route".into());
            }
            if flag == BRIDGE && !path.iter().any(|&u| self.tiles[u].river) {
                return Err("No river to bridge on this route".into());
            }
            if flag == RAIL && flags & ROAD == 0 {
                return Err("Build a road first".into());
            }
            if flag == GRID && !other.tech.contains(&20) {
                return Err("Both towns need electricity".into());
            }
            if path
                .iter()
                .any(|&u| self.passage_rate(c.nation, other.nation, u).is_none())
            {
                return Err("A third nation closed this route".into());
            }
            path
        };
        let price = cost * (1. + 0.14 * path.len() as f64);
        let goods = if flag & (RAIL | GRID | CANAL) != 0 {
            5
        } else {
            1
        };
        let town = &mut self.living.places[i];
        let need = price * 0.55;
        let firm = &mut self.systems.towns[i].firms[2];
        let contribution = if !port && self.cities[j].nation != c.nation {
            firm.capital.min(price * 0.4)
        } else {
            0.
        };
        if town.reserve[goods] < need || c.wealth < price - contribution {
            return Err(format!(
                "Need {:.2} wealth and {:.2} {} in {}",
                price - contribution,
                need,
                if goods == 5 { "steel" } else { "timber" },
                c.name
            ));
        }
        town.reserve[goods] -= need;
        firm.capital -= contribution;
        self.cities[i].wealth -= price - contribution;
        let story = if port {
            self.corridors.towns[i].port = true;
            "Opened a merchant port".to_string()
        } else {
            let l = self.corridors.links.entry(key).or_insert(Link {
                flags: 0,
                path,
                damaged_until: 0,
                since: self.year,
                sponsor: i,
                firm: firm.heirs,
            });
            l.flags |= flag;
            if flag == CANAL {
                l.flags |= SHIPPING
            }
            let project = cmd.trim_start_matches("Build ");
            format!(
                "{} funded the {} to {}",
                firm.name, project, self.cities[j].name
            )
        };
        record(
            &mut self.events,
            self.year,
            &self.cities[i],
            "Infrastructure",
            story,
        );
        self.corridors.map.stamp = (0, 0, 0);
        Ok(())
    }
    pub fn corridor_command(&mut self, i: usize, target: usize, cmd: &str) -> Result<(), String> {
        self.prepare_corridors();
        let owner = self
            .cities
            .get(i)
            .filter(|x| x.n > 0)
            .ok_or("Choose an inhabited town")?
            .nation;
        if cmd.starts_with("Build ") || cmd == "Shipping lane" {
            self.construct(i, target, cmd)?;
        } else if cmd.starts_with("Seal ") || cmd.starts_with("Reopen ") {
            let (verb, number) = cmd.split_once(' ').ok_or("Select a crossing")?;
            let tile = number.parse::<usize>().map_err(|_| "Invalid crossing")?;
            let choke = self
                .corridors
                .map
                .chokes
                .get(&tile)
                .filter(|c| c.owner == owner)
                .ok_or("This country no longer controls the crossing")?;
            let closed = verb == "Seal";
            self.corridors.gates.insert(tile, Gate { owner, closed });
            record(
                &mut self.events,
                self.year,
                &self.cities[i],
                "Frontier",
                format!(
                    "{} {} the {} in region {tile}",
                    country_name(owner),
                    if closed { "closed" } else { "reopened" },
                    choke.kind
                ),
            );
        } else {
            let guest = self
                .cities
                .get(target)
                .filter(|x| x.n > 0 && x.nation != owner)
                .ok_or("Choose a foreign government")?
                .nation;
            if !matches!(
                cmd,
                "Open transit"
                    | "Raise tolls"
                    | "Close transit"
                    | "Army access"
                    | "Civilian only"
                    | "Normal tariffs"
            ) {
                return Err("Unknown access policy".into());
            }
            if matches!(cmd, "Army access" | "Open transit")
                && (self.corridors.enemy(owner, guest) || self.diplomacy.sanctioned(owner, guest))
            {
                return Err("End the war or sanctions first".into());
            }
            let key = [owner, guest];
            self.corridors.policy.remove(&key);
            if cmd != "Normal tariffs" {
                self.corridors.policy.insert(
                    key,
                    Treaty {
                        mode: cmd.into(),
                        until: self.year + 50,
                    },
                );
            }
            let story = format!(
                "{} changed passage for {} Â· {cmd}",
                country_name(owner),
                country_name(guest)
            );
            for k in [i, target] {
                record(
                    &mut self.events,
                    self.year,
                    &self.cities[k],
                    "Treaty",
                    story.clone(),
                );
                if cmd == "Close transit" {
                    self.living.places[k].grievance += 0.08;
                }
            }
        }
        self.corridors.map.stamp = (0, 0, 0);
        self.prepare_corridors();
        self.refresh_geography();
        Ok(())
    }
    fn expand_network(&mut self) {
        if !self.year.is_multiple_of(10) {
            return;
        }
        // Mature towns expand a route at a time, preferring short local works.
        let mut funded = vec![false; self.cities.len()];
        for (i, c) in self.cities.iter().enumerate() {
            if c.n < 500 || c.damage > 0.45 || c.wealth < 1.0 {
                funded[i] = true;
            }
        }
        for i in 0..self.cities.len() {
            if !funded[i] && !self.has_port(i) && self.construct(i, i, "Build port").is_ok() {
                funded[i] = true;
            }
        }
        // Fund crowded crossings before low-traffic upgrades.
        let mut priority: Vec<_> = (0..self.routes.len()).collect();
        priority.sort_by_cached_key(|&k| {
            let route = &self.routes[k];
            self.journey(route.a, route.b)
                .map_or(1000, |p| (self.network.throughput(&p.path) * 1000.) as u32)
        });
        for k in priority {
            let r = &self.routes[k];
            if !matches!(r.status.as_str(), "Trade" | "Alliance" | "Free trade") {
                continue;
            }
            let (a, b, sea) = (r.a, r.b, r.sea);
            let flags = self.corridors.links.get(&pair(a, b)).map_or(0, |l| l.flags);
            for (i, j) in [(a, b), (b, a)] {
                if funded[i] {
                    continue;
                }
                let cmd = if sea {
                    if flags & SHIPPING == 0 {
                        "Shipping lane"
                    } else if flags & CANAL == 0 && self.cities[i].tech.contains(&18) {
                        "Build canal"
                    } else {
                        continue;
                    }
                } else if flags & ROAD == 0 {
                    "Build road"
                } else if flags & BRIDGE == 0
                    && self.cities[i].tech.contains(&5)
                    && self.corridors.links[&pair(i, j)]
                        .path
                        .iter()
                        .any(|&u| self.tiles[u].river)
                {
                    "Build bridge"
                } else if flags & RAIL == 0
                    && self.cities[i].tech.contains(&14)
                    && self.cities[i].tech.contains(&18)
                {
                    "Build railway"
                } else if flags & GRID == 0
                    && self.cities[i].tech.contains(&20)
                    && self.cities[j].tech.contains(&20)
                {
                    "Build grid"
                } else {
                    continue;
                };
                if self.construct(i, j, cmd).is_ok() {
                    funded[i] = true;
                    break;
                }
            }
        }
        // Newly chartered villages may have no commercial treaty. Connect
        // nearby towns of the same realm with the remaining public works budget.
        let towns: BTreeMap<_, _> = self
            .cities
            .iter()
            .enumerate()
            .filter(|(_, c)| c.n > 0)
            .map(|(i, c)| (c.tile, i))
            .collect();
        for (i, paid) in funded.into_iter().enumerate() {
            if paid {
                continue;
            }
            let origin = self.cities[i].tile;
            let nation = self.cities[i].nation;
            let mut candidates = Vec::new();
            for &v in &self.tiles[origin].near {
                if self.tiles[v].h <= 0. || self.transit_owner(v).is_some_and(|n| n != nation) {
                    continue;
                }
                for (rank, &u) in std::iter::once(&v).chain(&self.tiles[v].near).enumerate() {
                    if let Some(&j) = towns.get(&u) {
                        if i != j
                            && self.cities[j].nation == nation
                            && !self.corridors.links.contains_key(&pair(i, j))
                        {
                            candidates.push((rank > 0, std::cmp::Reverse(self.cities[j].n), j));
                        }
                    }
                }
            }
            candidates.sort_unstable();
            candidates.dedup();
            for (_, _, j) in candidates {
                if self.journey(i, j).is_some_and(|p| {
                    !p.sea
                        && p.path.len() <= 3
                        && p.path
                            .iter()
                            .all(|&t| self.transit_owner(t).is_none_or(|n| n == nation))
                }) && self.construct(i, j, "Build road").is_ok()
                {
                    break;
                }
            }
        }
    }

    pub fn corridor_year(&mut self) {
        self.corridors.policy.retain(|_, p| p.until > self.year);
        self.expand_network();
        self.prepare_corridors();
        for (nation, amount) in std::mem::take(&mut self.corridors.income) {
            self.realms.tax(nation, amount);
        }
        self.industry_year();
    }

    pub fn corridor_report(&self) -> Value {
        let x = &self.corridors;
        let mut traffic = BTreeMap::<usize, usize>::new();
        for route in &self.routes {
            if !matches!(route.status.as_str(), "Trade" | "Alliance" | "Free trade") {
                continue;
            }
            if let Some(path) = self.journey(route.a, route.b) {
                for tile in path.path {
                    if x.map.chokes.contains_key(&tile) {
                        *traffic.entry(tile).or_default() += 1;
                    }
                }
            }
        }
        let chokes: Vec<_> = x
            .map
            .chokes
            .values()
            .map(|choke| Choke {
                traffic: traffic.get(&choke.tile).copied().unwrap_or_default(),
                ..*choke
            })
            .collect();
        let links=x.links.iter().map(|(&[a,b],l)| {
            let f=l.flags;
            json!({"a":a,"b":b,"path":l.path,"road":f&ROAD!=0,"rail":f&RAIL!=0,"bridge":f&BRIDGE!=0,"port":f&SHIPPING!=0,"canal":f&CANAL!=0,"grid":f&GRID!=0,
                "damaged":l.damaged_until>self.year,"since":l.since,"operator":self.systems.towns[l.sponsor].firms[2].name,"sponsor":l.sponsor,
                "international":self.cities[a].nation!=self.cities[b].nation,
                "capital":self.systems.towns[l.sponsor].firms[2].capital,
                "successor":self.systems.towns[l.sponsor].firms[2].heirs>l.firm})
        }).collect::<Vec<_>>();
        let access = x
            .policy
            .iter()
            .map(|(&[a, b], p)| json!({"a":a,"b":b,"mode":p.mode,"until":p.until}))
            .collect::<Vec<_>>();
        let deposits=x.seams.iter().filter(|(tile,_)|self.tiles[**tile].h>0.).filter_map(|(&tile,s)|self.transit_owner(tile).map(|owner|json!({"tile":tile,"kind":s.kind,"remaining":s.remaining,"owner":owner}))).collect::<Vec<_>>();
        json!({"links":links,"towns":x.towns,"goods":GOODS,"deposits":deposits,"access":access,
              "chokes":chokes,"currency":self.currency_report(),"freight":x.freight,"tolls":x.income})
    }

    fn currency_report(&self) -> Vec<Value> {
        let mut totals = [0.; 5];
        let mut output = BTreeMap::<usize, [f64; 5]>::new();
        for (c, t) in self
            .cities
            .iter()
            .zip(&self.corridors.towns)
            .filter(|(c, _)| c.n > 0)
        {
            let v = output.entry(c.nation).or_default();
            for k in 0..5 {
                v[k] += t.produced[k];
                totals[k] += t.produced[k];
            }
        }
        output.into_iter().map(|(n,v)|{
            let shares:[f64;5]=std::array::from_fn(|k|v[k]/totals[k].max(0.00001));
            json!({"nation":n,"name":format!("{} {}",country_name(n),["crown","mark","florin","peso","dinar","sol","rupee","franc"][n%8]),
                "rate":self.corridors.rates.get(&n).copied().unwrap_or(1.),"shares":shares,"output":v})
        }).collect()
    }

    fn industry_year(&mut self) {
        let mut exchange = vec![(0., 0.); self.cities.len()];
        for (i, c) in self.cities.iter().enumerate() {
            let t = &mut self.corridors.towns[i];
            t.transit = 0.;
            t.tariffs = 0.;
            t.produced = [0.; 8];
            t.imports = [0.; 8];
            t.exports = [0.; 8];
            t.generation = 0.;
            t.demand = 0.;
            if c.n == 0 {
                continue;
            }
            let p = &self.living.places[i];
            let size = (c.n as f64).sqrt();
            let strength = (0.55
                + p.trust * 0.45
                + c.trade.min(1.) * 0.22
                + p.infrastructure * 0.16)
                / (self.systems.towns[i].cpi.max(0.25).sqrt() + p.debt * 0.025 + c.damage * 0.5);
            exchange[c.nation].0 += strength * size;
            exchange[c.nation].1 += size;
            let staff = c.district.employed[2] as f64 / c.district.jobs[2].max(1) as f64;
            let labor = size * 0.012 * staff * (1. - c.damage.min(1.));
            for &tile in &self.corridors.map.mines[i] {
                let seam = self.corridors.seams.get_mut(&tile).unwrap();
                let k = seam.kind;
                if !c.tech.contains(&TECH[k]) || seam.remaining <= 0. {
                    continue;
                }
                let service = self
                    .marches
                    .districts
                    .get(&tile)
                    .map_or(1., |d| self.network.share(tile, d.via));
                let amount =
                    (service * labor * (0.4 + self.tiles[tile].ore) * 0.35).min(seam.remaining);
                seam.remaining -= amount;
                if seam.remaining <= 0. {
                    record(
                        &mut self.events,
                        self.year,
                        c,
                        "Depletion",
                        format!("{} exhausted in region {tile}", GOODS[k]),
                    );
                }
                t.produce(k, amount);
            }
            if c.tech.contains(&18) {
                let feed = t.use_up(0, labor * 0.55);
                t.produce(5, feed * 0.84);
            }
            if c.tech.contains(&20) {
                t.demand = 0.003 * size;
                let hydro = if self.tiles[c.tile].river { 0.60 } else { 0.16 };
                let green = if c.tech.contains(&31) {
                    1.4
                } else {
                    hydro + p.infrastructure * 0.15
                };
                t.generation = t.demand * green;
                if c.tech.contains(&25) {
                    t.generation += t.use_up(3, t.demand * 0.06) * 20.;
                }
                let need = (t.demand * 1.18 - t.generation).max(0.);
                t.generation += t.use_up(1, need);
                let short = (t.demand * 1.18 - t.generation).max(0.);
                t.generation += t.use_up(5, short * 0.5) * 2.;
            }
            // Internal transport and factory maintenance consume working stock.
            if c.tech.contains(&21) {
                t.use_up(5, labor * 0.06);
            }
            t.use_up(7, t.stock[7] * 0.08);
        }
        for (n, (weight, total)) in exchange.into_iter().enumerate() {
            if total > 0. {
                let r = self.corridors.rates.entry(n).or_insert(1.);
                *r = 0.87 * *r + 0.13 * (weight / total).clamp(0.25, 3.);
            }
        }
        self.distribute_power();
        self.industrial_freight();
    }

    fn distribute_power(&mut self) {
        let mut networks: Vec<_> = (0..self.cities.len()).collect();
        fn head(v: &mut [usize], mut i: usize) -> usize {
            while v[i] != i {
                v[i] = v[v[i]];
                i = v[i]
            }
            i
        }
        for (&[a, b], l) in &self.corridors.links {
            if l.flags & GRID == 0 || l.damaged_until > self.year {
                continue;
            }
            let (c, d) = (&self.cities[a], &self.cities[b]);
            if c.n == 0
                || d.n == 0
                || c.embargo > self.year
                || d.embargo > self.year
                || self.corridors.enemy(c.nation, d.nation)
                || (c.nation != d.nation
                    && !(self.diplomacy.free_trade(c.nation, d.nation)
                        || self.diplomacy.allied(c.nation, d.nation)))
                || l.path.iter().any(|&v| {
                    self.tiles[v].h <= 0. || self.passage_rate(c.nation, d.nation, v).is_none()
                })
            {
                continue;
            }
            let i = head(&mut networks, a);
            let j = head(&mut networks, b);
            networks[i.max(j)] = i.min(j);
        }
        let mut pools = vec![(0., 0.); networks.len()];
        for (i, t) in self.corridors.towns.iter_mut().enumerate() {
            t.grid = head(&mut networks, i);
            pools[t.grid].0 += t.generation;
            pools[t.grid].1 += t.demand;
        }
        for (i, c) in self.cities.iter().enumerate() {
            let t = &mut self.corridors.towns[i];
            if t.demand <= 0. {
                t.power = 0.;
                continue;
            }
            let (generation, demand) = pools[t.grid];
            let power = (generation / demand).min(1.);
            if power < 0.45 && t.power >= 0.70 {
                record(
                    &mut self.events,
                    self.year,
                    c,
                    "Blackout",
                    format!(
                        "Only {:.0}% of grid demand met after fuel or transmission losses",
                        power * 100.
                    ),
                );
            }
            t.power = power;
            let capacity = t.demand * power * c.district.output.clamp(0.10, 1.);
            let copper = t.use_up(2, capacity);
            let precision = if c.tech.contains(&24) {
                t.use_up(4, copper * 0.25)
            } else {
                0.
            };
            t.produce(6, copper * 0.8 + precision * 1.6);
            let p = &mut self.living.places[i];
            let units = t.stock[6].min(p.reserve[5]).min(capacity * 0.8);
            t.use_up(6, units);
            p.reserve[5] -= units;
            t.produce(7, units * 0.9);
            self.systems.towns[i].firms[0].capital =
                (self.systems.towns[i].firms[0].capital + units * 0.004).min(150.);
        }
    }

    fn industrial_freight(&mut self) {
        let y = self.year;
        // Concentrated production gives an exporter bargaining power. Charge
        // a premium only to foreign customers, and only above 50% of output.
        let mut output = vec![[0.; 5]; self.cities.len()];
        let mut total = [0.; 5];
        for (c, t) in self.cities.iter().zip(&self.corridors.towns) {
            for k in 0..5 {
                output[c.nation][k] += t.produced[k];
                total[k] += t.produced[k];
            }
        }
        let mut pending = Vec::new();
        for m in std::mem::take(&mut self.corridors.freight) {
            let (i, j) = (m.from, m.to);
            let (a, b) = (self.cities[i].nation, self.cities[j].nation);
            if self.cities[i].n == 0
                || self.cities[j].n == 0
                || self.corridors.enemy(a, b)
                || self.diplomacy.sanctioned(a, b)
                || self.cities[i].embargo > y
                || self.cities[j].embargo > y
                || self.journey(i, j).is_none()
            {
                self.corridors.towns[i].stock[m.kind] += m.quantity;
                self.cities[j].wealth += m.price;
                continue;
            }
            if y < m.due {
                pending.push(m);
                continue;
            }
            let t = &mut self.corridors.towns[j];
            let duty = if a == b || self.diplomacy.free_trade(a, b) || self.diplomacy.allied(a, b) {
                0.
            } else {
                self.living.places[j].toll.clamp(0., 0.4)
            };
            let tax = m.price * duty;
            self.realms.tax(b, tax);
            t.tariffs += tax;
            t.stock[m.kind] += m.quantity;
            if m.quantity > t.imports[m.kind] {
                t.supplier[m.kind] = Some(i);
            }
            t.imports[m.kind] += m.quantity;
            let freight = m.price * 0.04;
            let carrier = &mut self.systems.towns[m.carrier].firms[2];
            carrier.capital = (carrier.capital + freight).min(150.);
            self.cities[i].wealth += m.price - tax - freight;
        }
        self.corridors.freight = pending;
        for route in &self.routes {
            if !matches!(route.status.as_str(), "Trade" | "Alliance" | "Free trade") {
                continue;
            }
            let (i, j) = (route.a, route.b);
            let (a, b) = (&self.cities[i], &self.cities[j]);
            if a.n == 0
                || b.n == 0
                || a.embargo > y
                || b.embargo > y
                || self.corridors.enemy(a.nation, b.nation)
                || self.diplomacy.sanctioned(a.nation, b.nation)
            {
                continue;
            }
            let Some(path) = self.journey(i, j) else {
                continue;
            };
            if !a.tech.contains(&5) && !b.tech.contains(&5) {
                continue;
            }
            // One priority consignment per route per year. Match stock per
            // resident against the destination's actual ability to use it.
            let mut best = None;
            let mut score = 0.;
            for (src, dst) in [(i, j), (j, i)] {
                let from = &self.corridors.towns[src];
                let to = &self.corridors.towns[dst];
                let size = (self.cities[src].n as f64).sqrt();
                let market = (self.cities[dst].n as f64).sqrt();
                for (k, technology) in [18, 20, 20, 25, 24, 20, 20, 20].into_iter().enumerate() {
                    if from.stock[k] < 0.001 || !self.cities[dst].tech.contains(&technology) {
                        continue;
                    }
                    let gap = from.stock[k] / size - to.stock[k] / market;
                    let demand = gap.min(0.04) / (0.001 + to.stock[k] / market);
                    if demand > score && gap > 0.0001 {
                        score = demand;
                        best = Some((
                            src,
                            dst,
                            k,
                            (gap * size.min(market) * 0.18).min(from.stock[k] * 0.14),
                        ));
                    }
                }
            }
            let Some((from, to, kind, quantity)) = best else {
                continue;
            };
            let source = self.cities[from].nation;
            let dest = self.cities[to].nation;
            let fx = self.corridors.rates[&source] / self.corridors.rates[&dest];
            let premium = if kind < 5 && source != dest {
                (output[source][kind] / total[kind].max(1e-9) - 0.5).max(0.) * 0.8
            } else {
                0.
            };
            let price =
                (1. + premium) * fx * [0.02, 0.01, 0.025, 0.09, 0.08, 0.045, 0.07, 0.12][kind];
            let quantity =
                (quantity * path.trade).min(self.cities[to].wealth.max(0.) * 0.04 / price);
            if quantity < 0.0001 {
                continue;
            }
            let carrier = self.corridors.operator([i, j], &path, y).unwrap_or(from);
            self.cities[to].wealth -= quantity * price;
            self.corridors.towns[from].stock[kind] -= quantity;
            self.corridors.towns[from].exports[kind] += quantity;
            self.corridors
                .pay_tolls(&path, i, j, &mut self.cities, quantity);
            self.corridors.freight.push(Consignment {
                from,
                to,
                kind,
                quantity,
                carrier,
                price: price * quantity,
                due: y + 1 + u64::from(path.cost / 480).min(6),
            });
        }
        for t in &mut self.corridors.towns {
            for k in 0..8 {
                let total = t.imports[k] + t.produced[k];
                if total > 0. {
                    t.dependency[k] = 0.75 * t.dependency[k] + 0.25 * t.imports[k] / total;
                }
            }
        }
    }
}
impl Industry {
    fn produce(&mut self, k: usize, amount: f64) {
        self.stock[k] += amount;
        self.produced[k] += amount;
    }
    fn use_up(&mut self, k: usize, want: f64) -> f64 {
        let amount = self.stock[k].min(want);
        self.stock[k] -= amount;
        amount
    }
}
impl Corridors {
    pub(crate) fn built(&self) -> bool {
        !self.map.edges.is_empty() || self.map.has_port
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sim::Route;

    // A-B-C pass, with a longer optional northern detour A-D-C.
    fn crossing(detour: bool) -> Sim {
        let mut s = Sim::new(721);
        for c in &mut s.cities {
            c.n = 0;
        }
        for (i, (x, z)) in [
            (0., 0.),
            (100., 0.),
            (200., 0.),
            (100., 105.),
            (100., -100.),
        ]
        .into_iter()
        .enumerate()
        {
            let (x, z): (f64, f64) = (x / 6371., z / 6371.);
            let tile = &mut s.tiles[i];
            tile.p = [x.cos() * z.cos(), x.sin() * z.cos(), z.sin()];
            tile.h = 100.;
            tile.near.clear();
            tile.river = false;
            let c = &mut s.cities[i];
            c.n = if i < 3 || i == 3 && detour { 10000 } else { 0 };
            c.nation = if i == 3 { 0 } else { i };
            c.tile = i;
            c.wealth = 100.;
            c.tech.extend(0..27);
            c.develop(tile, true);
            s.living.places[i].reserve = [100.; 6];
        }
        for (i, j) in [(0, 1), (1, 2), (0, 3), (3, 2)] {
            if !detour && (i == 3 || j == 3) {
                continue;
            }
            s.tiles[i].near.push(j);
            s.tiles[j].near.push(i);
        }
        s.routes.push(Route {
            a: 0,
            b: 2,
            status: "Trade".into(),
            value: 1.,
            sea: false,
            flows: [0.; 5],
        });
        s.revision += 1;
        s.prepare_corridors();
        s
    }

    #[test]
    fn neighboring_villages_pay_for_a_domestic_road_without_a_trade_deal() {
        let mut s = crossing(true);
        s.routes.clear();
        s.year = 10;
        s.corridor_year();
        assert_eq!(s.corridors.links[&[0, 3]].flags & ROAD, ROAD);
        assert!(!s.corridors.links.contains_key(&[0, 1]));
        assert!(s.cities[0].wealth < 100.);
    }

    #[test]
    fn a_crowded_crossing_sends_merchants_around_the_pass() {
        let mut s = crossing(true);
        s.routes[0].flows = [18000.; 5];
        assert_eq!(s.journey(0, 2).unwrap().path, [0, 1, 2]);
        s.transport_year();
        let traffic = s.network.report();
        assert_eq!(traffic["trips"][0][4], json!([0, 1, 2]));
        assert!(s.network.throughput(&[0, 1, 2]) < 0.55);
        assert_eq!(s.journey(0, 2).unwrap().path, [0, 3, 2]);
        let mut db = crate::db::Db::open(":memory:");
        db.save(&mut s);
        let copy = db.load(721);
        assert_eq!(copy.network.report(), traffic);
        assert_eq!(copy.journey(0, 2).unwrap().path, [0, 3, 2]);
    }
    #[test]
    fn civilian_tolls_and_army_passage_produce_different_detours() {
        let mut s = crossing(true);
        let first = s.journey(0, 2).unwrap();
        assert_eq!(first.path, [0, 1, 2]);
        assert_eq!(first.tolls, [[1, 4]]);
        assert_eq!(s.invasion(0, 2).unwrap().path, [0, 3, 2]);
        s.corridor_command(1, 0, "Army access").unwrap();
        assert_eq!(s.invasion(0, 2).unwrap().path, [0, 1, 2]);
        assert_eq!(s.invasion(2, 0).unwrap().path, [2, 3, 0]);
        s.corridor_command(1, 0, "Close transit").unwrap();
        let detour = s.journey(0, 2).unwrap();
        assert_eq!(detour.path, [0, 3, 2]);
        assert!(detour.cost > first.cost && detour.tolls.is_empty());
        s.year = 51;
        s.prepare_corridors();
        assert_eq!(s.journey(0, 2).unwrap().path, [0, 1, 2]);
        s.corridor_command(1, 0, "Raise tolls").unwrap();
        let path = s.journey(0, 2).unwrap();
        assert!(path.tolls[0][1] > 4);
        let old = s.realms.balance(1);
        let traders = s.cities[0].wealth + s.cities[2].wealth;
        s.corridors.pay_tolls(&path, 0, 2, &mut s.cities, 150.);
        let paid = traders - s.cities[0].wealth - s.cities[2].wealth;
        s.corridor_year();
        assert!(paid > 0. && (s.realms.balance(1) - old - paid).abs() < 1e-8);
    }
    #[test]
    fn railways_bridges_and_closures_survive_reload() {
        let mut s = crossing(false);
        s.tiles[1].river = true;
        s.revision += 1;
        let first = s.journey(0, 2).unwrap();
        assert!(s.invasion(0, 2).is_none());
        assert!(s.corridor_command(0, 2, "Build railway").is_err());
        s.corridor_command(0, 2, "Build road").unwrap();
        let road = s.journey(0, 2).unwrap().cost;
        s.corridor_command(0, 2, "Build bridge").unwrap();
        let bridge = s.journey(0, 2).unwrap().cost;
        s.corridor_command(0, 2, "Build railway").unwrap();
        let train = s.journey(0, 2).unwrap();
        assert!(first.cost > road && road > bridge && bridge > train.cost);
        assert!(train.works.contains(&"Rail"));
        assert!(s.corridor_command(0, 2, "Seal 1").is_err());
        s.corridor_command(1, 1, "Seal 1").unwrap();
        assert!(s.journey(0, 2).is_none());
        let bytes = bincode::serialize(&s.corridors).unwrap();
        s.corridors = bincode::deserialize(&bytes).unwrap();
        s.prepare_corridors();
        assert!(s.journey(0, 2).is_none());
        s.corridor_command(1, 1, "Reopen 1").unwrap();
        assert_eq!(s.journey(0, 2).unwrap().cost, train.cost);
        s.corridors.damage_bridges(0, s.year);
        s.prepare_corridors();
        assert_eq!(s.journey(0, 2).unwrap().cost, first.cost);
    }
    #[test]
    fn ports_and_straits_depend_on_actual_water_and_shore_ownership() {
        let mut s = crossing(false);
        s.cities[1].tile = 4;
        s.cities[1].n = 50000;
        s.tiles[4].near = vec![1];
        s.tiles[1].near.push(4);
        s.tiles[1].h = -300.;
        s.revision += 1;
        s.prepare_corridors();
        assert_eq!(s.transit_owner(1), Some(1));
        assert!(s.invasion(0, 2).is_none());
        let sea = s.journey(0, 2).unwrap();
        assert!(s.corridor_command(0, 2, "Shipping lane").is_err());
        s.corridor_command(0, 0, "Build port").unwrap();
        assert!(s.has_port(0));
        s.corridor_command(0, 2, "Shipping lane").unwrap();
        assert!(s.journey(0, 2).unwrap().cost < sea.cost);
        assert_eq!(s.transit_owner(1), Some(0));
        assert!(s.invasion(0, 2).unwrap().sea);
    }

    #[test]
    fn resource_deal_uses_escrow_and_refunds_an_interrupted_shipment() {
        let mut s = crossing(false);
        s.corridors.towns[0].stock[3] = 1.;
        s.corridors.towns[2].stock[3] = 0.;
        s.cities[2].wealth = 5.;
        assert_eq!(s.barter(2, 0, 3), 1.);
        assert_eq!(s.corridors.towns[2].stock[3], 0.);
        assert_eq!(s.cities[2].wealth, 3.);
        s.corridor_command(1, 0, "Close transit").unwrap();
        s.industrial_freight();
        assert_eq!(s.cities[2].wealth, 5.);
        assert_eq!(s.corridors.towns[0].stock[3], 1.);
        assert!(s.corridors.freight.is_empty());
    }
    #[test]
    fn industrial_trade_preserves_escrow_and_power_grids_share_generation() {
        let mut s = crossing(false);
        s.cities[2].nation = 0;
        s.corridor_command(0, 2, "Build grid").unwrap();
        for (i, generation) in [(0, 2.), (2, 0.)] {
            let t = &mut s.corridors.towns[i];
            t.demand = 1.;
            t.generation = generation;
            t.stock[2] = 1.;
        }
        s.distribute_power();
        assert_eq!(s.corridors.towns[2].power, 1.);
        assert!(s.corridors.towns[2].produced[7] > 0.);
        s.cities[2].nation = 2;
        s.prepare_corridors();
        s.distribute_power();
        assert_eq!(s.corridors.towns[2].power, 0.);
        s.corridors.rates.extend([(0, 1.), (2, 2.)]);
        for t in &mut s.corridors.towns {
            t.stock = [0.; 8];
        }
        s.corridors.towns[0].stock[3] = 10.;
        let wealth = s.cities[2].wealth;
        s.industrial_freight();
        let q = &s.corridors.freight[0];
        assert!(q.quantity > 0. && q.kind == 3 && q.from == 0 && q.to == 2);
        assert!((q.price / q.quantity - 0.045).abs() < 1e-9);
        assert_eq!(s.corridors.towns[2].stock[3], 0.);
        let paid = s.corridors.towns[2].transit;
        s.corridor_command(1, 0, "Close transit").unwrap();
        s.industrial_freight();
        assert!(s.corridors.freight.is_empty());
        assert_eq!(s.corridors.towns[0].stock[3], 10.);
        assert!((s.cities[2].wealth + paid - wealth).abs() < 1e-8);
    }
    #[test]
    fn canals_need_a_land_neck_and_reduce_the_transshipment_penalty() {
        let mut s = crossing(false);
        for i in 0..5 {
            let theta = i as f64 * 100. / 6371.;
            s.tiles[i].p = [theta.cos(), theta.sin(), 0.];
            s.tiles[i].h = if i == 1 || i == 3 { -150. } else { 80. };
            s.tiles[i].near.clear();
            if i > 0 {
                s.tiles[i].near.push(i - 1);
                s.tiles[i - 1].near.push(i);
            }
        }
        s.cities[1].tile = 2;
        s.cities[1].nation = 0;
        s.cities[2].tile = 4;
        s.revision += 1;
        s.corridor_command(0, 0, "Build port").unwrap();
        s.corridor_command(0, 2, "Shipping lane").unwrap();
        let before = s.journey(0, 2).unwrap().cost;
        assert!(s.corridor_command(2, 0, "Build canal").is_err());
        s.corridor_command(0, 2, "Build canal").unwrap();
        assert_eq!(s.corridors.map.chokes[&2].kind, "Canal");
        assert!(s.journey(0, 2).unwrap().cost < before);
    }

    #[test]
    fn sqlite_preserves_assets_treaties_exchange_and_incoming_shipments() {
        let mut s = crossing(false);
        s.year = 7;
        s.corridor_command(0, 2, "Build road").unwrap();
        s.corridor_command(1, 0, "Army access").unwrap();
        s.corridors.towns[0].stock[3] = 5.;
        s.corridor_year();
        assert!(!s.corridors.freight.is_empty());
        let report = s.corridor_report();
        let mut db = crate::db::Db::open(":memory:");
        db.save(&mut s);
        let mut loaded = db.load(721);
        assert_eq!(loaded.corridor_report(), report);
        for game in [&mut s, &mut loaded] {
            game.year += 1;
            game.corridor_year();
        }
        assert_eq!(s.corridor_report(), loaded.corridor_report());
        assert!(s.corridors.pressure(0, 2, true) > 0.);
        assert_eq!(s.corridors.pressure(0, 2, false), 0.);
    }

    #[test]
    fn extracting_from_a_seam_produces_fuel_and_a_capture_does_not_refill_it() {
        let mut s = crossing(false);
        s.corridors.seams.insert(
            0,
            Seam {
                kind: 0,
                remaining: 0.01,
            },
        );
        s.corridors.map.mines[0] = vec![0];
        s.corridor_year();
        let t = &s.corridors.towns[0];
        assert_eq!(t.produced[0], 0.01);
        assert!(t.produced[5] > 0.);
        s.cities[0].nation = 2;
        s.year += 1;
        s.corridor_year();
        assert_eq!(s.corridors.seams[&0].remaining, 0.);
        s.corridors.towns[0].stock = [1.; 8];
        s.corridors.towns[2].stock = [0.; 8];
        let moved = s.corridors.transfer_stock(0, 2, 0.25);
        assert_eq!(moved, 1.25);
        assert_eq!(s.corridors.towns[2].stock[0], 0.25);
        assert_eq!(s.corridors.towns[2].stock[7], 0.);
    }
}

impl Sim {
    // A survey uses the same geology and depleted reserve as the extractor.
    pub(crate) fn survey(&self, tile: usize) -> Option<usize> {
        self.corridors.seams.get(&tile).map_or_else(
            || geology(tile, &self.tiles[tile]),
            |s| (s.remaining > 0.).then_some(s.kind),
        )
    }
    pub(crate) fn shortage(&self, i: usize) -> Option<usize> {
        let t = self.corridors.towns.get(i)?;
        let c = &self.cities[i];
        (0..5)
            .filter(|&k| {
                c.tech.contains(&TECH[k])
                    && (t.dependency[k] > 0.35 || t.stock[k] < 0.1 && t.produced[k] < 0.001)
            })
            .max_by_key(|&k| ((t.dependency[k] * 1000.) as i32, (k + i) % 5))
    }
    pub(crate) fn barter(&mut self, i: usize, j: usize, k: usize) -> f64 {
        let amount = self.corridors.towns[j].stock[k]
            .min(1.)
            .min(self.cities[i].wealth / 2.);
        if amount <= 0. {
            return 0.;
        }
        let Some(path) = self.journey(j, i) else {
            return 0.;
        };
        if self.cities[i].embargo > self.year
            || self.cities[j].embargo > self.year
            || self
                .diplomacy
                .sanctioned(self.cities[i].nation, self.cities[j].nation)
        {
            return 0.;
        }
        let carrier = self
            .corridors
            .operator([i, j], &path, self.year)
            .unwrap_or(j);
        self.corridors.towns[j].stock[k] -= amount;
        self.cities[i].wealth -= 2. * amount;
        self.corridors.freight.push(Consignment {
            from: j,
            to: i,
            kind: k,
            quantity: amount,
            price: amount * 2.,
            carrier,
            due: self.year + 1 + u64::from(path.cost / 480).min(6),
        });
        amount
    }
}

impl Corridors {
    pub(crate) fn built_edges(&self) -> impl Iterator<Item = (Pair, u8)> + '_ {
        self.map.edges.iter().map(|(&p, &f)| (p, f))
    }
    pub(crate) fn goods_on_road(&self) -> impl Iterator<Item = (usize, usize, f64)> + '_ {
        self.freight.iter().map(|c| (c.from, c.to, c.quantity))
    }
    pub(crate) fn dock(&self, tile: usize) -> bool {
        self.map.ports.get(tile).copied().unwrap_or(false)
    }
    pub(crate) fn send_fuel(&mut self, i: usize, amount: f64) -> f64 {
        self.towns.get_mut(i).map_or(0., |t| {
            let a = amount.min(t.stock[5].max(0.));
            t.stock[5] -= a;
            a
        })
    }
    pub(crate) fn receive_fuel(&mut self, i: usize, amount: f64) {
        if let Some(t) = self.towns.get_mut(i) {
            t.stock[5] += amount;
        }
    }
    pub(crate) fn draw_fuel(&mut self, i: usize, demand: f64) -> f64 {
        if demand <= 0. {
            return 1.;
        }
        self.towns
            .get_mut(i)
            .map_or(0., |t| t.use_up(5, demand) / demand)
    }
}
