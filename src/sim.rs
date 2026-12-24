use crate::{diplomacy::country_name, pop::*, world::*};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
pub const TECH: [&str; 36] = [
    "Fishing nets",
    "Irrigation",
    "Terracing",
    "Sailing",
    "Grain stores",
    "Ore smelting",
    "Salt curing",
    "Storm shelters",
    "Mountain tunnels",
    "Sea walls",
    "Crop rotation",
    "Avalanche barriers",
    "Writing",
    "Mathematics",
    "Steel",
    "Printing",
    "Navigation",
    "Scientific method",
    "Steam power",
    "Public sanitation",
    "Electricity",
    "Engines",
    "Radio",
    "Aviation",
    "Computing",
    "Nuclear power",
    "Nuclear weapons",
    "Spaceflight",
    "Robotics",
    "Artificial intelligence",
    "Genome engineering",
    "Fusion",
    "Orbital habitats",
    "Autonomous industry",
    "Deep space exploration",
    "Synthetic ecosystems",
];
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct City {
    pub name: String,
    pub tile: usize,
    pub nation: usize,
    pub n: u64,
    pub founded: u64,
    pub wealth: f64,
    pub culture: f64,
    pub faith: u32,
    pub secrecy: f64,
    pub tech: BTreeSet<usize>,
    pub units: Vec<PopulationUnit>,
    pub lineage: u64,
    pub relic: String,
    pub food: f64,
    pub peace: u64,
    pub embargo: u64,
    pub sanctuary: u64,
    pub claim: u64,
    pub bias: f64,
    pub species: bool,
    pub disaster: String,
    pub damage: f64,
    pub losses: u64,
    pub trade: f64,
    pub dialect: u32,
    pub district: crate::district::District,
}
impl City {
    pub(crate) fn reclaim_rule(
        &mut self,
        i: usize,
        seats: &[Option<usize>],
        log: &mut Vec<Event>,
        year: u64,
    ) {
        let former = country_name(self.nation);
        self.nation = i;
        let country = country_name(i);
        let story = if seats[i].is_some() {
            format!("Broke from {former} and returned as the capital of {country}")
        } else {
            format!("Declared independence from {former} as the capital of {country}")
        };
        record(log, year, self, "Revolt", story);
    }
    pub fn era(&self) -> usize {
        self.tech
            .iter()
            .filter(|&&x| x >= 12)
            .max()
            .map_or(0, |x| x - 11)
    }
    pub fn stage(&self) -> &'static str {
        match self.n {
            0 => "Ruins",
            1..500 => "Band",
            500..5000 => "Tribe",
            5000..50000 => "Town",
            50000..250000 => "City-state",
            _ => "Metropolis",
        }
    }
    pub fn discover(&mut self, t: &Tile, r: &mut u64, focus: usize) -> usize {
        let local = (0..12)
            .filter(|i| i % 3 == t.habitat() && !self.tech.contains(i))
            .collect::<Vec<_>>();
        let k = if !local.is_empty() && (self.tech.len() < 2 || rand(r) < 0.42) {
            local[0]
        } else {
            let mut options = (12..36)
                .filter(|i| {
                    !self.tech.contains(i)
                        && match i {
                            12 => true,
                            13 | 15 => self.tech.contains(&12),
                            14 => self.tech.contains(&13) || self.tech.contains(&5),
                            16 => self.tech.contains(&13),
                            17 => self.tech.contains(&15) && self.tech.contains(&13),
                            18 => self.tech.contains(&17) && self.tech.contains(&14),
                            19 | 20 | 21 => self.tech.contains(&18),
                            22 | 23 => self.tech.contains(&20) && self.tech.contains(&21),
                            24 => self.tech.contains(&22),
                            25 | 28 => self.tech.contains(&24),
                            26 => self.tech.contains(&25),
                            27 => self.tech.contains(&23) && self.tech.contains(&24),
                            29 => self.tech.contains(&24),
                            30 => self.tech.contains(&19) && self.tech.contains(&24),
                            31 => self.tech.contains(&25) && self.tech.contains(&24),
                            32 => self.tech.contains(&27) && self.tech.contains(&19),
                            33 => self.tech.contains(&28) && self.tech.contains(&29),
                            34 => self.tech.contains(&32) && self.tech.contains(&16),
                            35 => self.tech.contains(&30) && self.tech.contains(&20),
                            _ => self.tech.contains(&(i - 1)),
                        }
                })
                .collect::<Vec<_>>();
            if options.is_empty() {
                options.push(self.tech.last().copied().unwrap_or(35) + 1)
            }
            let selected = options[(rand(r) * options.len() as f64) as usize];
            if rand(r) < 0.74 {
                options
                    .iter()
                    .copied()
                    .find(|&id| crate::future::discipline(id) == focus)
                    .unwrap_or(selected)
            } else {
                selected
            }
        };
        self.tech.insert(k);
        k
    }
}
pub fn invention(k: usize) -> String {
    TECH.get(k).map(|s| s.to_string()).unwrap_or_else(|| {
        const DOMAINS: [&str; 8] = [
            "Ocean",
            "Lunar",
            "Orbital",
            "Polar",
            "Desert",
            "Stellar",
            "Subsurface",
            "Atmospheric",
        ];
        const SYSTEMS: [&str; 8] = [
            "observatories",
            "energy storage",
            "water recovery",
            "manufacturing",
            "agriculture",
            "habitats",
            "transport",
            "communications",
        ];
        let level = k - TECH.len();
        let name = format!(
            "{} {}",
            DOMAINS[level % 8],
            SYSTEMS[(level / 8 + level * 3) % 8]
        );
        if level >= 64 {
            format!("{name} · generation {}", level / 64 + 1)
        } else {
            name
        }
    })
}
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Event {
    pub year: u64,
    pub tile: usize,
    pub nation: usize,
    pub kind: String,
    pub text: String,
    pub figure: Option<(String, u64, String)>,
    #[serde(skip)]
    pub impact: Option<serde_json::Value>,
}
pub(crate) fn record(log: &mut Vec<Event>, year: u64, c: &City, kind: &str, story: String) {
    let figure = if matches!(kind, "Foundation" | "Discovery" | "War" | "Survivor") {
        Some((
            format!(
                "{} {}-{}",
                ["Mira", "Arun", "Lio", "Yara", "Iva", "Sen", "Tao", "Ari"]
                    [(year as usize + c.tile) % 8],
                c.name,
                year
            ),
            c.lineage,
            c.relic.clone(),
        ))
    } else {
        None
    };
    log.push(Event {
        year,
        tile: c.tile,
        nation: c.nation,
        kind: kind.into(),
        text: format!("{} Â· {}", c.name, story),
        figure,
        impact: None,
    });
}
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Route {
    pub a: usize,
    pub b: usize,
    pub status: String,
    pub sea: bool,
    pub value: f64,
    pub flows: [f64; 5],
}
#[derive(Serialize, Deserialize)]
pub struct Sim {
    pub year: u64,
    pub rng: u64,
    pub next: u64,
    pub tiles: Vec<Tile>,
    pub faces: Vec<[usize; 3]>,
    pub cities: Vec<City>,
    pub routes: Vec<Route>,
    pub wars: Vec<crate::war::Campaign>,
    pub events: Vec<Event>,
    pub speed: u32,
    pub pollution: f64,
    pub revision: u64,
    pub pop_tier: u8,
    #[serde(skip)]
    pub network: crate::network::Network,
    #[serde(skip)]
    pub service: crate::service::Service,
    #[serde(skip)]
    pub front: crate::front::FrontOffice,
    #[serde(skip)]
    pub marches: crate::marches::Marches,
    #[serde(skip)]
    pub living: crate::living::Living,
    #[serde(skip)]
    pub systems: crate::systems::Systems,
    #[serde(skip)]
    pub politics: crate::politics::Politics,
    #[serde(skip)]
    pub fields: Vec<crate::theater::Theater>,
    #[serde(skip)]
    pub labs: Vec<crate::future::Lab>,
    #[serde(skip)]
    pub diplomacy: crate::diplomacy::Diplomacy,
    #[serde(skip)]
    pub colonial: crate::colonial::Colonial,
    #[serde(skip)]
    pub realms: crate::realms::Realms,
    #[serde(skip)]
    pub pioneers: crate::frontiers::Pioneers,
    #[serde(skip)]
    pub forces: crate::forces::Forces,
    #[serde(skip)]
    pub corridors: crate::corridors::Corridors,
    #[serde(skip)]
    pub(crate) navigation: std::cell::RefCell<crate::geography::Navigation>,
}
impl Sim {
    pub fn new(mut rng: u64) -> Self {
        let (tiles, faces) = generate(&mut rng);
        let mut s = Self {
            tiles,
            faces,
            year: 0,
            rng,
            next: 0,
            cities: vec![],
            routes: vec![],
            wars: vec![],
            events: vec![],
            speed: 1,
            pollution: 0.,
            revision: 0,
            pop_tier: 0,
            network: Default::default(),
            service: Default::default(),
            front: Default::default(),
            marches: Default::default(),
            living: Default::default(),
            systems: Default::default(),
            politics: Default::default(),
            fields: vec![],
            labs: vec![],
            diplomacy: Default::default(),
            colonial: Default::default(),
            navigation: Default::default(),
            realms: Default::default(),
            pioneers: Default::default(),
            forces: Default::default(),
            corridors: Default::default(),
        };
        for i in 0..18 {
            for _ in 0..50000 {
                let id = (rand(&mut s.rng) * s.tiles.len() as f64) as usize;
                let t = &s.tiles[id];
                if t.habitat() == i % 3
                    && t.temp(0) > 1.
                    && t.rain > 0.25
                    && s.cities.iter().all(|c| dot(t.p, s.tiles[c.tile].p) < 0.976)
                {
                    s.found(id, 64, None);
                    break;
                }
            }
        }
        s.prepare();
        s
    }
    pub fn population(&self) -> u64 {
        self.cities.iter().map(|c| c.n).sum::<u64>() + self.offworld() + self.pioneers.at_sea()
    }
    pub(crate) fn found(&mut self, tile: usize, n: u64, from: Option<usize>) {
        let i = self.cities.len();
        let name = format!(
            "{}{}",
            [
                "Ar", "Bel", "Cor", "Dun", "El", "Fey", "Gal", "Hel", "Is", "Jun", "Kel", "Lor",
                "Mar", "Nor", "Or", "Pel", "Qin", "Ros", "Sel", "Tor", "Ur", "Val", "Wen", "Xan",
                "Yor", "Zel"
            ][i % 26],
            [
                "ana", "is", "ora", "eth", "ia", "une", "as", "os", "en", "ai", "on", "us", "ar",
                "in", "el", "ea", "am", "an", "al", "io", "om", "ath", "ur", "ala", "ir", "a"
            ][(i / 26 + i * 7) % 26]
        );
        let name = if i >= 676 {
            format!("{} {}", name, i / 676 + 1)
        } else {
            name
        };
        let mut c = City {
            name,
            tile,
            nation: i,
            n,
            founded: self.year,
            wealth: 10.,
            culture: rand(&mut self.rng),
            faith: 0,
            secrecy: rand(&mut self.rng),
            tech: BTreeSet::new(),
            units: vec![],
            lineage: self.next + 1,
            relic: format!(
                "{} of {}",
                ["Shell", "Sickle", "Hammer"][self.tiles[tile].habitat()],
                i + 1
            ),
            food: 1.,
            peace: 0,
            embargo: 0,
            sanctuary: 0,
            claim: 0,
            bias: 0.,
            species: false,
            disaster: String::new(),
            damage: 0.,
            losses: 0,
            trade: 0.,
            dialect: i as u32,
            district: Default::default(),
        };
        if let Some(j) = from {
            let parent = &self.cities[j];
            c.culture = parent.culture;
            c.nation = parent.nation;
            c.tech = parent.tech.clone();
            c.lineage = parent.lineage;
            c.faith = parent.faith;
            c.dialect = parent.dialect;
            c.species = parent.species;
            c.relic = parent.relic.clone();
        }
        resize(
            &mut c.units,
            n,
            self.pop_tier,
            &mut self.next,
            self.year,
            &mut self.rng,
        );
        if let Some(j) = from {
            for u in &mut c.units {
                u.genes = self.cities[j].units[0].genes;
                u.parent = self.cities[j].units[0].id
            }
        }
        record(
            &mut self.events,
            self.year,
            &c,
            "Foundation",
            if from.is_none() {
                format!(
                    "{n} settlers founded the capital of {}",
                    country_name(c.nation)
                )
            } else {
                format!(
                    "{n} settlers established a new community in {}",
                    country_name(c.nation)
                )
            },
        );
        c.develop(&self.tiles[tile], true);
        self.cities.push(c);
    }
    pub fn tick(&mut self) {
        self.living.finished.clear();
        self.year += 1;
        self.rebuild_harvest();
        self.ecology();
        let seats = self.capitals();
        let y = self.year;
        let r = &mut self.rng;
        let level = tier(self.cities.iter().map(|c| c.n).sum());
        let log = &mut self.events;
        let mut emissions = 0.;
        let mut migrants = vec![];
        for (i, c) in self.cities.iter_mut().enumerate() {
            if c.n == 0 {
                c.units.clear();
                continue;
            }
            let t = &mut self.tiles[c.tile];
            let zone = t.habitat().min(2);
            let old = c.stage();
            let before = c.n;
            let weather = (rand(r) - 0.5) * 0.35 + 0.14 * (y as f64 * 0.27 + t.p[0] * 10.).sin();
            let adaptation = c.units[0].genes[zone * 3] as f64;
            let resource = t.resources();
            let temp = t.temp(y) + self.pollution;
            let fitness = ((temp + 20.) / 29.).clamp(0.18, 1.);
            let cap =
                (11500. + c.tech.len() as f64 * 1900. + (c.era().min(30) as f64).powi(3) * 225.)
                    * (1. + self.network.appeal(c.tile) * 0.048)
                    * self.pioneers.yield_factor(i)
                    * (1. + self.marches.harvest.get(i).copied().unwrap_or(0.).min(0.35))
                    * (resource[0] + 0.3 + weather + adaptation * 0.4 + c.trade)
                    * fitness
                    * (0.85 + 0.2 * c.district.harvest)
                    * (0.87 + 0.20 * self.systems.habitats[c.tile].web[1].biomass as f64);
            let cap = if c.sanctuary > y {
                cap.max(c.n as f64 * 1.5)
            } else {
                cap
            };
            c.food = (cap / c.n as f64).min(2.);
            let growth = 0.019 * (1. - c.n as f64 / cap).max(-4.) + weather * 0.018
                - c.damage * (0.013 - 0.006 * c.district.health)
                - (1. - c.district.housing) * 0.018;
            c.n = ((c.n as f64 * (1. + growth) + rand(r)) as u64).min(80_000_000);
            c.damage *= 0.87 - c.district.health * 0.07;
            c.trade *= 0.95;

            if c.tech.contains(&18) && !c.tech.contains(&31) {
                emissions += 0.00002 * (1. - 0.18 * self.labs[i].levels[3] as f64);
            }
            if rand(r) < 0.008 {
                let hazard = if rand(r) < 0.15 {
                    "Plague"
                } else {
                    [
                        ["Hurricane", "Flood"],
                        ["Drought", "Tornado"],
                        ["Avalanche", "Blizzard"],
                    ][zone][(rand(r) * 2.) as usize]
                };
                let protection = if c.tech.contains(&(zone + 9)) || c.tech.contains(&19) {
                    0.28
                } else {
                    1.
                };
                let fraction = rand(r).powi(3)
                    * 0.87
                    * protection
                    * (1. - 0.1 * self.labs[i].levels[0] as f64);
                strike(c, log, y, hazard, fraction);
                if hazard != "Plague" {
                    self.systems.habitats[c.tile].shock(fraction as f32)
                }
            }
            if c.n < 8 {
                c.n = 0;
                record(
                    log,
                    y,
                    c,
                    "Extinction",
                    "The last inhabitants were lost".into(),
                );
                c.units.clear();
                continue;
            }
            if old != c.stage() && y % 10 == 0 {
                record(log, y, c, "Society", format!("Became a {}", c.stage()));
            }
            let ambition = c.units[0].ambition as f64;
            if rand(r)
                < (0.002 + 0.003 * ambition + 0.001 * resource[2] + c.trade * 0.0045)
                    * self.labs[i].research_factor()
                    * self.realms.research_support(i)
                    * (1. - c.damage.min(0.85))
                    * (0.84 + 0.25 * c.district.education)
                    * (0.9
                        + 0.1 * self.living.places[i].leader.traits[0]
                        + 0.1 * self.living.places[i].leader.traits[1]
                        + if self.living.places[i].work[0] > 0 {
                            0.08
                        } else {
                            0.
                        })
            {
                let k = c.discover(t, r, self.labs[i].focus);
                record(
                    log,
                    y,
                    c,
                    "Discovery",
                    format!(
                        "{} sponsored the discovery of {}",
                        self.living.places[i].leader.name,
                        invention(k)
                    ),
                );
            }
            c.wealth = (c.wealth + c.food * 0.2 + c.trade - c.damage * 3.
                + c.district.output * 0.4
                + c.district.employment * 0.2)
                .max(0.);
            c.culture = (c.culture + (rand(r) - 0.5) * 0.013 / (1. + c.trade)).clamp(0., 1.);
            if rand(r) < 0.001 && c.trade < 0.12 {
                c.dialect = (y as u32).wrapping_mul(65536).wrapping_add(i as u32);
                record(log, y, c, "Culture", "A distinct dialect took root".into())
            }
            if c.n > 0 && seats[c.nation] != Some(i) && (c.n < 500 || rand(r) < 0.00035) {
                c.reclaim_rule(i, &seats, log, y);
                self.politics.courts[i].resistance = 0.;
                self.living.places[i].occupied = 0;
            }
            if c.n > 5500 && rand(r) < 0.0016 + (1. - c.food).max(0.) * 0.025 {
                migrants.push(i)
            }
            if level == 0 && c.n < before {
                for u in c.units.iter().skip(c.n as usize) {
                    record(
                        log,
                        y,
                        c,
                        "Death",
                        format!(
                            "Person {} died from {}",
                            u.id,
                            if c.damage > 0.1 {
                                &c.disaster
                            } else {
                                "scarcity"
                            }
                        ),
                    )
                }
            }
            resize(&mut c.units, c.n, level, &mut self.next, y, r);
            for u in &mut c.units {
                if level == 0 && y - u.born > 45 && rand(r) < 0.08 {
                    log.push(Event {
                        year: y,
                        tile: c.tile,
                        nation: c.nation,
                        kind: "Death".into(),
                        text: format!(
                            "{} Â· Person {} died of age, succeeded by {}",
                            c.name,
                            u.id,
                            self.next + 1
                        ),
                        figure: None,
                        impact: None,
                    });
                    u.parent = u.id;
                    self.next += 1;
                    u.id = self.next;
                    u.born = y;
                }
                u.memory = (u.memory + if c.damage > 0.1 { -2 } else { 1 }).clamp(-100, 100);
                u.goods = (u.goods + c.food as f32 - 0.95).max(0.);
                for (k, g) in u.genes.iter_mut().enumerate() {
                    let pressure = [
                        t.wildlife,
                        t.rain,
                        1. - t.rain,
                        t.rain,
                        weather.abs(),
                        t.forest,
                        (t.h / 5000.).min(1.),
                        (-temp / 25.).clamp(0., 1.),
                        t.ore,
                    ][k] as f32;
                    let target = if k / 3 == zone {
                        0.81 + pressure * 0.19
                    } else {
                        0.025 * pressure
                    };
                    *g = (*g
                        + (target - *g) * (0.00046 + c.bias as f32)
                        + (rand(r) as f32 - 0.5) * 0.0015)
                        .clamp(0., 1.)
                }
            }
            if !c.species && c.units[0].genes[zone * 3] > 0.6 {
                c.species = true;
                record(
                    log,
                    y,
                    c,
                    "Evolution",
                    "A divergent human lineage emerged".into(),
                )
            }
        }
        self.pollution = (self.pollution * 0.998 + emissions).min(8.);
        self.pop_tier = level;
        self.voyage_year();
        self.land_year();
        let active = self.cities.iter().filter(|c| c.n > 0).count();
        // An established world sends smaller waves. Ruins never consume space.
        for i in migrants {
            if !self.can_expand(active) || self.cities[i].n < 5500 {
                continue;
            }
            if self.cities[i].tech.contains(&3)
                && rand(&mut self.rng) < 0.31
                && self.launch_voyage(i).is_ok()
            {
                continue;
            }
            let source = self.cities[i].tile;
            let dest = self.tiles[source]
                .near
                .iter()
                .copied()
                .filter(|&j| {
                    self.tiles[j].h > 0.
                        && self.tiles[j].temp(y) > -8.
                        && self.can_settle(i, j)
                        && !self.cities.iter().any(|c| c.tile == j && c.n > 0)
                })
                .max_by_key(|&j| self.site_value(i, j, 0));
            if let Some(j) = dest {
                let n = self.cities[i].n / 8;
                self.cities[i].n -= n;
                self.marches.districts.remove(&j);
                self.found(j, n, Some(i));
                self.prepare_pioneers();
                self.record_parent(i, false);
            }
        }
        self.prepare();
        self.realm_year();
        self.frontier_year();
        self.prepare_corridors();
        self.foreign_year();
        self.service_year();
        self.rearm();
        self.forces_year();
        self.map_fronts();
        self.campaigns();
        self.release_lines();
        self.corridor_year();
        if y % 10 == 0 {
            let control = self.control();
            self.relations(&control);
            self.meet(&control);
        }
        self.align_armies();
        self.research();
        self.goods();
        self.civic();
        self.space_year();
        self.reconcile(true);
        self.commerce();
        self.transport_year();
        self.remember_year();
        self.milestones();
    }

    pub(crate) fn reconcile(&mut self, annual: bool) {
        self.reconcile_provinces();
        self.pop_tier = tier(self.population());
        for c in &mut self.cities {
            if annual && c.n > 0 {
                let before = c.district.level;
                let housed = c.district.housing;
                c.develop(&self.tiles[c.tile], false);
                let b = &c.district;
                if b.level > before {
                    record(
                        &mut self.events,
                        self.year,
                        c,
                        "Architecture",
                        format!(
                            "{} builders adopted {} construction. {} homes now house {} people",
                            b.style,
                            b.material.to_lowercase(),
                            b.counts[0],
                            b.used[0]
                        ),
                    );
                }
                if housed >= 0.9 && b.housing < 0.8 {
                    record(
                        &mut self.events,
                        self.year,
                        c,
                        "Housing",
                        format!(
                            "{} residents lack housing after {}. {} homes remain in service",
                            c.n - b.used[0],
                            if c.damage > 0.12 {
                                "severe damage"
                            } else {
                                "a change in demand"
                            },
                            b.counts[0]
                        ),
                    );
                }
            }
            resize(
                &mut c.units,
                c.n,
                self.pop_tier,
                &mut self.next,
                self.year,
                &mut self.rng,
            )
        }
    }
    fn relations(&mut self, control: &crate::geography::Control) {
        let links = self.trade_links();
        let zones: BTreeSet<_> = links
            .keys()
            .filter(|&&[i, j]| self.demilitarized(i, j))
            .copied()
            .collect();
        let mut opponents = self.opponents();
        let y = self.year;
        let r = &mut self.rng;
        self.routes.clear();
        for ([i, j], path) in links {
            let (l, h) = self.cities.split_at_mut(j);
            let (a, b) = (&mut l[i], &mut h[0]);
            let (ta, tb) = (&self.tiles[a.tile], &self.tiles[b.tile]);
            let sea = path.sea;
            let d = 1. - dot(ta.p, tb.p);
            let border = control
                .borders
                .contains_key(&crate::diplomacy::pair(a.nation, b.nation));
            let gap = (a.culture - b.culture).abs();
            let value = ta
                .resources()
                .iter()
                .zip(tb.resources())
                .map(|(x, y)| (x - y).abs())
                .sum::<f64>()
                * path.trade
                / (12. + d * 50.);
            let pact = self.systems.towns[i].pact_until > y || self.systems.towns[j].pact_until > y;
            let hostile = a.nation != b.nation
                && !zones.contains(&[i, j])
                && a.peace < y
                && b.peace < y
                && !self.diplomacy.protected(a.nation, b.nation);
            let sanctions = self.diplomacy.sanctioned(a.nation, b.nation);
            let pact = pact || self.diplomacy.free_trade(a.nation, b.nation);
            let embargo = a.embargo > y || b.embargo > y;
            let pi = &self.living.places[i];
            let pj = &self.living.places[j];
            let old_feud = self.politics.courts[i]
                .feud(j, y)
                .max(self.politics.courts[j].feud(i, y));
            let pinch = self.network.contested(&path.path);
            let dispute = pinch
                .map(|(v, kind, _)| format!("control of the {kind} at region {v}"))
                .unwrap_or_default();
            let factors = [
                (
                    dispute.as_str(),
                    pinch.map_or(0., |(_, _, shortage)| {
                        if !pact
                            && (embargo || sanctions || self.diplomacy.hostile(a.nation, b.nation))
                        {
                            0.05 + shortage * 0.17
                        } else {
                            0.
                        }
                    }),
                ),
                ("an inherited feud", old_feud * 0.16),
                (
                    "civil unrest",
                    pi.grievance.max(pj.grievance).min(1.) * 0.039,
                ),
                (
                    "a religious schism",
                    if pi.creed != pj.creed && (pi.sacred || pj.sacred) {
                        0.08
                    } else {
                        0.
                    },
                ),
                (
                    "a resource monopoly",
                    if (pi.deposits - pj.deposits).abs() > 12500. {
                        0.016
                    } else {
                        0.
                    },
                ),
                (
                    "rival territorial claims",
                    if a.claim.max(b.claim) > y { 0.42 } else { 0. },
                ),
                ("a trade blockade", if embargo { 0.2 } else { 0. }),
                (
                    "dependence on imported steel",
                    if embargo {
                        0.28 * self.systems.towns[i].dependence[5]
                            .max(self.systems.towns[j].dependence[5])
                    } else {
                        0.
                    },
                ),
                ("food shortages", (1. - a.food.min(b.food)).max(0.) * 0.2),
                (
                    "a religious schism",
                    if a.faith.abs_diff(b.faith) > 8 {
                        0.11
                    } else {
                        0.
                    },
                ),
                (
                    "control of mineral deposits",
                    (ta.ore - tb.ore).abs() * 0.012,
                ),
                (
                    "a contested mountain pass",
                    if border && path.mountains { 0.025 } else { 0. },
                ),
                (
                    "border friction",
                    if border {
                        if self.diplomacy.hostile(a.nation, b.nation) {
                            0.04
                        } else {
                            0.018
                        }
                    } else {
                        0.003
                    },
                ),
                (
                    "a strategic resource embargo",
                    self.corridors.pressure(i, j, embargo || sanctions),
                ),
                ("ideological differences", gap * 0.036),
            ];
            let risk = (if pact {
                0.45
            } else if self.diplomacy.hostile(a.nation, b.nation) {
                1.8
            } else {
                1.
            }) * factors.iter().map(|(_, v)| v).sum::<f64>()
                * path.military
                * (0.68 + pi.leader.traits[2] * 0.5 + pj.leader.traits[7] * 0.16);
            let cause = factors
                .into_iter()
                .max_by(|a, b| a.1.total_cmp(&b.1))
                .unwrap()
                .0;
            let busy = self
                .wars
                .iter()
                .any(|w| w.sides.contains(&i) || w.sides.contains(&j));
            let flows = [0.; 5];
            let nations = crate::diplomacy::pair(a.nation, b.nation);
            let status = if opponents.contains(&nations) {
                "War"
            } else if !busy && hostile && rand(r) < risk {
                opponents.insert(nations);
                for (place, env) in [(&*a, pi), (&*b, pj)] {
                    if env.encounter > 0 && env.grievance > 0.12 {
                        record(&mut self.events,y,place,"Grievance",format!("{} entered war with grievances after the {} intervention in year {}",env.leader.name,env.intervention,env.encounter))
                    }
                }
                // The fleet conducting a trade cannot be borrowed by its enemy.
                let (source, target, attacker, defender) = if crate::travel::can_invade(a, &path)
                    && (a.claim >= b.claim || !crate::travel::can_invade(b, &path))
                {
                    (i, j, &*a, &*b)
                } else {
                    (j, i, &*b, &*a)
                };
                self.wars.push(crate::war::Campaign::new(
                    source,
                    target,
                    attacker,
                    defender,
                    cause,
                    y,
                    &mut self.events,
                ));
                "War"
            } else if sanctions {
                "Sanctions"
            } else if embargo {
                "Blockade"
            } else {
                let amount = if sea && (a.damage + b.damage) > 0.3 {
                    value * 0.15
                } else {
                    value
                };
                a.trade += amount;
                b.trade += amount;
                let delta = (b.culture - a.culture) * 0.025 * path.contact;
                a.culture += delta;
                b.culture -= delta;
                let (giver, receiver, donor) = if rand(r) < 0.5 {
                    (&*a, &mut *b, i)
                } else {
                    (&*b, &mut *a, j)
                };
                if rand(r) < 0.12 * path.contact * self.labs[donor].openness(giver, y) {
                    if let Some(&k) = giver.tech.difference(&receiver.tech).next() {
                        receiver.tech.insert(k);
                        record(
                            &mut self.events,
                            y,
                            receiver,
                            "Exchange",
                            format!("Learned {} from {}", invention(k), giver.name),
                        )
                    }
                }
                if pact {
                    "Free trade"
                } else if self.diplomacy.allied(a.nation, b.nation) {
                    "Alliance"
                } else {
                    "Trade"
                }
            };
            self.routes.push(Route {
                a: i,
                b: j,
                status: status.into(),
                sea,
                value,
                flows,
            });
        }
    }
    pub fn command(&mut self, cmd: &str, id: usize) -> Result<(), String> {
        if id >= self.tiles.len() {
            return Err("Invalid location".into());
        }
        if let Ok(speed) = cmd.parse::<u32>() {
            if [0, 1, 10, 50].contains(&speed) {
                self.speed = speed;
                return Ok(());
            }
        }
        let city = self.cities.iter().position(|c| c.tile == id && c.n > 0);
        let y = self.year;
        let t = &mut self.tiles[id];
        let target = cmd
            .strip_prefix("Conflict with ")
            .map(|v| v.parse::<usize>().map_err(|_| "Invalid target"))
            .transpose()?;
        let cmd = if target.is_some() { "Conflict" } else { cmd };
        match cmd {
            "Raise" | "Lower" => {
                t.h += if cmd == "Raise" { 500. } else { -500. };
                t.refresh();
                if t.h <= 0. {
                    if let Some(i) = city {
                        strike(&mut self.cities[i], &mut self.events, y, "Submersion", 1.)
                    }
                }
            }
            "River" => {
                t.river = true;
                t.rain = (t.rain + 0.3).min(1.)
            }
            "Ore" => t.ore = 1.,
            "Wildlife" => t.wildlife = 1.,
            "Forest" => t.forest = 1.,
            "People" | "Beacon" if city.is_none() => {
                if t.h <= 0. {
                    return Err("Raise the seabed first".into());
                }
                self.found(id, if cmd == "People" { 64 } else { 450 }, None)
            }
            _ => {
                let i = city.ok_or("Select an inhabited region")?;
                let c = &mut self.cities[i];
                match cmd {
                    "People" | "Beacon" => c.n += 100,
                    "Eureka" => {
                        let k = c.discover(t, &mut self.rng, self.labs[i].focus);
                        record(&mut self.events, y, c, "Discovery", invention(k))
                    }
                    "Evolution" => c.bias += 0.005,
                    "Coastal traits" | "Plains traits" | "Alpine traits" => {
                        let start = match cmd {
                            "Coastal traits" => 0,
                            "Plains traits" => 3,
                            _ => 6,
                        };
                        for u in &mut c.units {
                            for g in &mut u.genes[start..start + 3] {
                                *g = (*g + 0.1).min(1.)
                            }
                        }
                    }
                    "Prophet" => {
                        c.faith += 10;
                        c.culture = rand(&mut self.rng)
                    }
                    "Ceasefire" => c.peace = y + 100,
                    "Sanctuary" => {
                        c.peace = c.peace.max(y + 50);
                        c.sanctuary = y + 50;
                        c.damage = 0.;
                        c.food = 1.5
                    }
                    "Blockade" => {
                        c.embargo = y + 30;
                        // Turn back existing shipments. Future smuggling attempts are resolved in goods().
                        self.systems
                            .recall(&mut self.living.places, |a, b| a == i || b == i);
                        c.trade = 0.
                    }
                    "Rebellion" => {
                        let seats = self.capitals();
                        let c = &mut self.cities[i];
                        if seats[c.nation] == Some(i) {
                            return Err("Choose a town outside the capital".into());
                        }
                        c.reclaim_rule(i, &seats, &mut self.events, y);
                        self.politics.courts[i].resistance = 0.;
                        self.living.places[i].occupied = 0;
                        c.claim = y + 50;
                    }
                    "Rival claim" => {
                        c.claim = y + 80;
                        c.peace = 0;
                    }
                    "Conflict" => {
                        if self.wars.iter().any(|w| w.sides.contains(&i)) {
                            return Err("Already at war".into());
                        }
                        let j = self
                            .cities
                            .iter()
                            .enumerate()
                            .filter(|(j, x)| {
                                x.n > 0
                                    && target.is_none_or(|wanted| *j == wanted)
                                    && x.nation != self.cities[i].nation
                                    && !self.wars.iter().any(|w| w.sides.contains(j))
                            })
                            .max_by(|(_, x), (_, z)| {
                                dot(self.tiles[x.tile].p, self.tiles[id].p)
                                    .total_cmp(&dot(self.tiles[z.tile].p, self.tiles[id].p))
                            })
                            .map(|(j, _)| j)
                            .ok_or("No available rival")?;
                        self.cities[i].peace = 0;
                        self.cities[j].peace = 0;
                        self.wars.push(crate::war::Campaign::new(
                            i,
                            j,
                            &self.cities[i],
                            &self.cities[j],
                            "divine intervention",
                            y,
                            &mut self.events,
                        ));
                        for route in &mut self.routes {
                            if [i, j].contains(&route.a) && [i, j].contains(&route.b) {
                                route.status = "War".into();
                                route.flows = [0.; 5]
                            }
                        }
                    }
                    "Plague" | "Hurricane" | "Tornado" | "Drought" | "Flood" | "Blight" => strike(
                        c,
                        &mut self.events,
                        y,
                        cmd,
                        0.1 + 0.56 * rand(&mut self.rng),
                    ),
                    _ => return Err("Unknown command".into()),
                }
            }
        }
        if matches!(cmd, "Ceasefire" | "Sanctuary") {
            self.wars
                .retain(|w| !w.sides.iter().any(|&i| self.cities[i].tile == id));
        }
        for r in &mut self.routes {
            if self.cities[r.a].tile == id || self.cities[r.b].tile == id {
                if cmd == "Blockade" {
                    r.status = "Blockade".into();
                    r.flows = [0.; 5];
                }
                if matches!(cmd, "Ceasefire" | "Sanctuary") && r.status == "War" {
                    r.status = "Truce".into();
                }
            }
        }
        let mut nation = usize::MAX;
        if let Some(c) = self.cities.iter_mut().find(|c| c.tile == id && c.n > 0) {
            c.faith += 1;
            nation = c.nation;
        }
        self.events.push(Event {
            year: y,
            tile: id,
            nation,
            kind: "Divine Event".into(),
            text: format!("{cmd} in region {id}"),
            figure: None,
            impact: None,
        });
        self.revision += 1;
        self.reconcile(false);
        Ok(())
    }
}
pub(crate) fn strike(c: &mut City, log: &mut Vec<Event>, y: u64, name: &str, fraction: f64) {
    let before = (c.n, c.damage, c.wealth);
    let dead = (c.n as f64 * fraction).round() as u64;
    c.n -= dead;
    c.losses += dead;
    c.damage = (c.damage + fraction).min(1.);
    c.disaster = name.into();
    c.wealth *= 1. - fraction;
    record(
        log,
        y,
        c,
        if fraction > 0.55 && c.n > 0 {
            "Survivor"
        } else {
            "Disaster"
        },
        format!("{name} killed {dead} people"),
    );
    log.last_mut().unwrap().impact =
        Some(serde_json::json!({"before":before,"after":[c.n,c.damage,c.wealth]}));
}

#[cfg(test)]
#[test]
fn enemy_provinces_do_not_exchange_even_with_a_local_trade_pact() {
    let mut s = Sim::new(721);
    for c in &mut s.cities {
        c.n = 0;
    }
    for i in 0..4 {
        s.cities[i].n = 3000;
        s.cities[i].nation = i % 2;
        s.cities[i].trade = 0.;
    }
    s.cities[3].tile = s.cities[2].tile;
    s.cities[2].culture = 0.;
    s.cities[3].culture = 1.;
    s.systems.towns[2].pact_until = 100;
    s.command("Conflict with 1", s.cities[0].tile).unwrap();
    // Keep the capitals outside trading range so the only trades are provincial.
    for i in 0..2 {
        let t = s.cities[i].tile;
        s.tiles[t].p = s.tiles[s.cities[2].tile].p.map(|v| -v);
    }
    s.relations(&s.control());
    let r = s.routes.iter().find(|r| r.a == 2 && r.b == 3).unwrap();
    assert_eq!(r.status, "War");
    assert_eq!(s.cities[2].culture, 0.);
    assert_eq!(s.cities[3].culture, 1.);
    assert_eq!(s.cities[2].trade + s.cities[3].trade, 0.);
}
