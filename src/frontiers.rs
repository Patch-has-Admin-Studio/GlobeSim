//! Sea expeditions, inherited settlement traditions, domestication and
//! research paths beyond the common technology tree.
use crate::{world::rand, *};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, VecDeque};

pub const PATHS: [[&str; 4]; 3] = [
    [
        "Living seawalls",
        "Perennial grain",
        "Self-healing reefs",
        "Planetary garden",
    ],
    [
        "Closed-loop smelting",
        "Superconducting grids",
        "Orbital foundries",
        "Solar swarm",
    ],
    [
        "Language archives",
        "Autonomous observatories",
        "Deep-space relays",
        "Interstellar beacon",
    ],
];
#[derive(Serialize, Deserialize, Default)]
pub struct Pioneers {
    sites: Vec<Line>,
    voyages: Vec<Voyage>,
    contacts: BTreeMap<[usize; 2], u64>,
}
#[derive(Serialize, Deserialize, Default, Clone)]
struct Line {
    parent: Option<usize>,
    family: usize,
    dialect: u32,
    split: u64,
    distance: f64,
    contacts: u32,
    animal: String,
    crop: String,
    herds: f64,
    gardens: f64,
    strain: u32,
    traits: [f32; 9],
    path: usize,
    projects: [u8; 3],
    progress: f64,
    sea: bool,
}
#[derive(Serialize, Deserialize)]
struct Voyage {
    home: usize,
    owner: usize,
    path: Vec<usize>,
    settlers: u64,
    depart: u64,
    due: u64,
    captain: String,
}
impl Pioneers {
    pub fn at_sea(&self) -> u64 {
        self.voyages.iter().map(|v| v.settlers).sum()
    }
    pub fn yield_factor(&self, i: usize) -> f64 {
        self.sites.get(i).map_or(1., |l| {
            1. + 0.12 * l.gardens + 0.06 * l.herds + 0.035 * l.projects[0] as f64
        })
    }
}
impl Sim {
    pub fn prepare_pioneers(&mut self) {
        let sites = &mut self.pioneers.sites;
        while sites.len() < self.cities.len() {
            let i = sites.len();
            let c = &self.cities[i];
            let origin = self.cities[..i].iter().position(|x| x.lineage == c.lineage);
            let line = origin.map(|k| &sites[k]);
            let family = line.map_or(i, |l| l.family);
            let habitat = &self.systems.habitats[c.tile];
            let report = habitat.report();
            sites.push(Line {
                parent: origin,
                family,
                dialect: c.dialect,
                split: c.founded,
                sea: false,
                crop: report["populations"][1]["name"]
                    .as_str()
                    .unwrap_or("Grain")
                    .into(),
                animal: report["populations"][2]["name"]
                    .as_str()
                    .unwrap_or("Herd")
                    .into(),
                traits: c.units.first().map(|u| u.genes).unwrap_or_default(),
                herds: line.map_or(0., |l| l.herds * 0.6),
                gardens: line.map_or(0., |l| l.gardens * 0.6),
                path: (c.tile + family) % 3,
                ..Line::default()
            });
        }
    }
    pub fn record_parent(&mut self, i: usize, sea: bool) {
        let sites = &mut self.pioneers.sites;
        let child = sites.len() - 1;
        sites[child].parent = Some(i);
        sites[child].sea = sea;
        sites[child].family = sites[i].family;
        sites[child].distance = sites[i].distance;
        if sites[child].animal == sites[i].animal {
            sites[child].herds = sites[i].herds * 0.8;
        }
        if sites[child].crop == sites[i].crop {
            sites[child].gardens = sites[i].gardens * 0.8;
        }
    }
    pub fn can_expand(&mut self, n: usize) -> bool {
        n <= 900 || rand(&mut self.rng) < (900. / n as f64).powi(6)
    }
    fn landing(&self, home: usize) -> Option<Vec<usize>> {
        let c = &self.cities[home];
        let mut q = VecDeque::new();
        let start = c.tile;
        let mut previous = vec![usize::MAX; self.tiles.len()];
        previous[start] = start;
        q.push_back((start, 0));
        let range = if c.tech.contains(&18) {
            24
        } else if c.tech.contains(&16) {
            14
        } else {
            6
        };
        let mut choice = None;
        let mut best = -1.;
        let mut used = vec![false; self.tiles.len()];
        for city in self.cities.iter().filter(|c| c.n > 0) {
            used[city.tile] = true
        }
        for v in &self.pioneers.voyages {
            used[*v.path.last().unwrap()] = true
        }
        while let Some((at, d)) = q.pop_front() {
            if d >= range {
                continue;
            }
            for &j in &self.tiles[at].near {
                let t = &self.tiles[j];
                if previous[j] != usize::MAX {
                    continue;
                }
                previous[j] = at;
                if t.h <= 0. {
                    if self.passage_rate(c.nation, c.nation, j).is_none() {
                        continue;
                    }
                    q.push_back((j, d + 1));
                    continue;
                }
                if d < 1
                    || used[j]
                    || !self.can_settle(home, j)
                    || t.temp(self.year) < -8.
                    || self.tiles[start].near.contains(&j)
                {
                    continue;
                }
                let value = t.resources()[0] + t.ore * 0.25 + t.rain * 0.5 - d as f64 * 0.014;
                if value > best {
                    best = value;
                    choice = Some(j)
                }
            }
        }
        let mut j = choice?;
        let mut path = vec![j];
        while j != start {
            j = previous[j];
            path.push(j)
        }
        path.reverse();
        Some(path)
    }
    pub fn launch_voyage(&mut self, i: usize) -> Result<(), String> {
        let c = &self.cities[i];
        if !c.tech.contains(&3) {
            return Err("Discover sailing first".into());
        }
        if c.n < 2000 || c.wealth < 1. || c.embargo > self.year || c.food < 0.65 {
            return Err(
                "Requires 2,000 people, food, one unit of wealth and an open harbor".into(),
            );
        }
        if self.pioneers.voyages.iter().any(|v| v.home == i) {
            return Err("An expedition from this town is still at sea".into());
        }
        let path = self
            .landing(i)
            .ok_or("No unoccupied shore in sailing range. Navigation and steam increase range.")?;
        let settlers = (c.n / 10).clamp(600, 5000);
        let captain = format!(
            "{} {}",
            ["Eda", "Tari", "Sani", "Lune", "Nero", "Anri"][c.tile % 6],
            self.living.places[i].leader.house
        );
        let due =
            self.year + 1 + (path.len() as u64 - 1) / if c.tech.contains(&18) { 6 } else { 3 };
        self.pioneers.voyages.push(Voyage {
            home: i,
            owner: c.nation,
            path,
            settlers,
            depart: self.year,
            due,
            captain: captain.clone(),
        });
        record(
            &mut self.events,
            self.year,
            c,
            "Expedition",
            format!(
                "Captain {captain} sailed with {settlers} settlers. Landfall expected in {due}"
            ),
        );
        let c = &mut self.cities[i];
        c.n -= settlers;
        c.wealth -= 1.;
        Ok(())
    }
    pub fn voyage_year(&mut self) {
        for v in std::mem::take(&mut self.pioneers.voyages) {
            if self.year < v.due {
                self.pioneers.voyages.push(v);
                continue;
            }
            let dest = *v.path.last().unwrap();
            let home = &self.cities[v.home];
            let parent = if home.n > 0 && home.nation == v.owner {
                Some(v.home)
            } else {
                self.capital_of(v.owner)
            };
            let land = self.tiles[dest].h > 0.
                && self.can_settle(v.home, dest)
                && !self.cities.iter().any(|c| c.n > 0 && c.tile == dest);
            if !land
                || v.path[1..v.path.len() - 1].iter().any(|&k| {
                    self.tiles[k].h > 0. || self.passage_rate(v.owner, v.owner, k).is_none()
                })
            {
                if let Some(k) = parent.or_else(|| self.cities.iter().position(|c| c.n > 0)) {
                    self.cities[k].n += v.settlers;
                    record(
                        &mut self.events,
                        self.year,
                        &self.cities[k],
                        "Voyage",
                        format!(
                            "{} diverted {} passengers after the landing became unsafe",
                            v.captain, v.settlers
                        ),
                    );
                } else {
                    record(
                        &mut self.events,
                        self.year,
                        home,
                        "Shipwreck",
                        format!(
                            "{} could find no safe harbor for {} settlers",
                            v.captain, v.settlers
                        ),
                    );
                }
                continue;
            }
            let i = self.cities.len();
            self.marches.districts.remove(&dest);
            self.found(dest, v.settlers, parent);
            // A landing can precede the first civic update in this town.
            self.prepare_pioneers();
            self.record_parent(v.home, true);
            let msg = format!(
                "{} settled {} across the sea from {} with {} passengers",
                v.captain, self.cities[i].name, self.cities[v.home].name, v.settlers
            );
            for k in [v.home, i] {
                record(
                    &mut self.events,
                    self.year,
                    &self.cities[k],
                    "Landfall",
                    msg.clone(),
                );
            }
        }
    }
    pub fn frontier_command(&mut self, i: usize, cmd: &str) -> Result<(), String> {
        if cmd == "Sail" {
            return self.launch_voyage(i);
        }
        let c = &mut self.cities[i];
        let l = &mut self.pioneers.sites[i];
        match cmd {
            "Ecology" | "Fabrication" | "Signals" => {
                l.path = match cmd {
                    "Ecology" => 0,
                    "Fabrication" => 1,
                    _ => 2,
                };
                l.progress = 0.;
            }
            "Orchards" | "Husbandry" => {
                let plant = cmd == "Orchards";
                let stock = if plant { &mut l.gardens } else { &mut l.herds };
                if c.wealth < 1.
                    || *stock >= 1.
                    || self.systems.habitats[c.tile].web[if plant { 1 } else { 2 }].biomass < 0.05
                {
                    return Err(
                        "Requires local stock, one unit of wealth and room to expand".into(),
                    );
                }
                *stock = (*stock + 0.25).min(1.);
                c.wealth -= 1.;
                if *stock == 1. {
                    record(
                        &mut self.events,
                        self.year,
                        c,
                        "Domestication",
                        format!(
                            "Farmers established a breeding program for {}",
                            if plant { &l.crop } else { &l.animal }
                        ),
                    );
                }
            }
            _ => return Err("Unknown expedition order".into()),
        }
        Ok(())
    }
    pub fn frontier_year(&mut self) {
        let y = self.year;
        for r in &self.routes {
            if matches!(r.status.as_str(), "War" | "Sanctions" | "Blockade") {
                continue;
            }
            let a = self.cities[r.a].nation;
            let b = self.cities[r.b].nation;
            if a != b {
                let key = crate::diplomacy::pair(a, b);
                if let std::collections::btree_map::Entry::Vacant(e) =
                    self.pioneers.contacts.entry(key)
                {
                    e.insert(y);
                    for (i, j) in [(r.a, b), (r.b, a)] {
                        self.pioneers.sites[i].contacts += 1;
                        record(
                            &mut self.events,
                            y,
                            &self.cities[i],
                            "First contact",
                            format!(
                                "Merchants recorded contact with {} by {}",
                                crate::diplomacy::country_name(j),
                                if r.sea { "sea" } else { "land" }
                            ),
                        );
                    }
                }
            }
        }
        for (i, c) in self.cities.iter_mut().enumerate().filter(|(_, c)| c.n > 0) {
            let p = &mut self.pioneers.sites[i];
            let h = &self.systems.habitats[c.tile];
            p.distance = (p.distance + 0.0007 - 0.0014 * c.trade.min(1.)).clamp(0., 1.);
            if c.dialect != p.dialect {
                p.split = y;
                p.dialect = c.dialect;
                p.distance = (p.distance + 0.14).min(1.);
                record(
                    &mut self.events,
                    y,
                    c,
                    "Language",
                    format!(
                        "A new dialect of the {} family emerged after isolation",
                        p.family + 1
                    ),
                );
            }
            if y % 5 == 0 {
                let mut avg = [0.; 9];
                for u in &c.units {
                    for (a, g) in avg.iter_mut().zip(u.genes) {
                        *a += g * (u.headcount as f32 / c.n.max(1) as f32)
                    }
                }
                p.traits = avg.map(|v: f32| v.clamp(0., 1.));
                let heritable = 0.15 + c.district.harvest.max(0.);
                for (k, value, title) in
                    [(1, &mut p.gardens, &p.crop), (2, &mut p.herds, &p.animal)]
                {
                    let old = *value;
                    let wild = &h.web[k];
                    if wild.biomass > 0.05 {
                        *value = (*value
                            + heritable
                                * wild.biomass as f64
                                * (0.004 + wild.niche as f64 * 0.004))
                            .min(1.);
                    } else {
                        *value *= 0.99
                    }
                    if old < 1. && *value == 1. {
                        p.strain += 1;
                        record(
                            &mut self.events,
                            y,
                            c,
                            "Domestication",
                            format!(
                                "Local breeders stabilized a strain of {title} from branch {}",
                                wild.branch
                            ),
                        );
                    }
                }
            }
            if c.tech.contains(&35) {
                let k = p.path;
                if p.projects[k] == 4 {
                    if let Some(next) = p.projects.iter().position(|&v| v < 4) {
                        p.path = next
                    }
                } else {
                    p.progress +=
                        0.003 + 0.003 * self.labs[i].research_factor() + c.trade.min(1.) * 0.002;
                    if p.progress >= 1. {
                        let title = PATHS[k][p.projects[k] as usize];
                        p.projects[k] += 1;
                        p.progress = 0.;
                        record(
                            &mut self.events,
                            y,
                            c,
                            if p.projects[k] == 4 {
                                "World wonder"
                            } else {
                                "Breakthrough"
                            },
                            format!(
                                "The {} school completed {title}",
                                ["ecology", "fabrication", "signals"][k]
                            ),
                        );
                    }
                }
                let l = &mut self.living.places[i];
                c.wealth += f64::from(p.projects[1]) * 0.14;
                self.pollution = (self.pollution - f64::from(p.projects[0]) * 0.000001).max(0.);
                l.intel = (l.intel + f64::from(p.projects[2]) * 0.005).min(1.);
            }
        }
    }
    pub fn frontier_report(&self) -> Value {
        json!({"voyages":self.pioneers.voyages,"sites":self.pioneers.sites,"paths":PATHS,"atSea":self.pioneers.at_sea(),"contacts":self.pioneers.contacts.len()})
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn launch() -> Sim {
        let mut s = Sim::new(721);
        let t = s.cities[0].tile;
        let water = s.tiles[t].near[0];
        let shore = *s.tiles[water]
            .near
            .iter()
            .find(|&&k| k != t && !s.tiles[t].near.contains(&k))
            .unwrap();
        s.tiles[water].h = -70.;
        s.tiles[shore].h = 20.;
        s.tiles[shore].rain = 0.95;
        s.cities[0].n = 7000;
        s.cities[0].food = 1.;
        s.reconcile(false);
        assert!(s.launch_voyage(0).is_err());
        s.cities[0].tech.insert(3);
        let total = s.population();
        s.launch_voyage(0).unwrap();
        s.reconcile(false);
        assert_eq!(s.population(), total);
        assert_eq!(s.pioneers.at_sea(), 700);
        assert!(s.launch_voyage(0).is_err());
        s
    }
    #[test]
    fn voyages_survive_reload_and_transfer_passengers_once() {
        let mut s = launch();
        let total = s.population();
        let mut db = db::Db::open(":memory:");
        db.save(&mut s);
        s = db.load(0);
        assert_eq!(s.population(), total);
        s.year = s.pioneers.voyages[0].due;
        s.voyage_year();
        s.voyage_year();
        s.prepare();
        s.reconcile(false);
        assert_eq!(s.population(), total);
        assert_eq!(s.cities.len(), 19);
        assert!(s.pioneers.sites[18].sea);
        assert_eq!(s.cities[18].nation, 0);
        assert_eq!(s.pioneers.sites[18].parent, Some(0));
        assert_eq!(s.pioneers.at_sea(), 0);
    }
    #[test]
    fn flooded_landing_returns_people_and_does_not_found_a_town() {
        let mut s = launch();
        let v = &s.pioneers.voyages[0];
        s.tiles[*v.path.last().unwrap()].h = -30.;
        s.year = v.due;
        let total = s.population();
        s.voyage_year();
        assert_eq!(s.population(), total);
        assert_eq!(s.cities.len(), 18);
        assert_eq!(s.cities[0].n, 7000);
    }
    #[test]
    fn projects_change_the_world_and_complete_in_parallel_cultures() {
        let mut s = Sim::new(721);
        for i in 0..3 {
            s.cities[i].tech.insert(35);
            s.frontier_command(i, ["Ecology", "Fabrication", "Signals"][i])
                .unwrap();
            s.pioneers.sites[i].progress = 0.9999;
        }
        let before = s.pioneers.yield_factor(0);
        s.frontier_year();
        assert!(s.pioneers.yield_factor(0) > before);
        assert!(s.cities[1].wealth > 10.);
        assert!(s.living.places[2].intel > 0.);
        assert_eq!(
            s.events.iter().filter(|e| e.kind == "Breakthrough").count(),
            3
        );
    }
}
