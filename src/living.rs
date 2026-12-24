use crate::{
    sim::*,
    world::{dot, rand},
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
#[derive(Default, Clone, Serialize, Deserialize, Debug)]
pub struct Citizen {
    pub name: String,
    pub parent: String,
    pub since: u64,
    pub term: u64,
    pub house: String,
    pub traits: [f64; 9],
    pub party: String,
    pub rival: String,
    pub memories: Vec<String>,
}
#[derive(Default, Clone, Serialize, Deserialize, Debug)]
pub struct Society {
    pub leader: Citizen,
    pub former: Vec<Citizen>,
    pub founder: String,
    pub creed: String,
    pub regime: String,
    pub trust: f64,
    pub graft: f64,
    pub grievance: f64,
    pub devotion: f64,
    pub sacred: bool,
    pub sponsor: String,
    pub toll: f64,
    pub reserve: [f64; 6],
    pub prices: [f64; 6],
    pub made: [f64; 6],
    pub consumed: [f64; 6],
    pub deposits: f64,
    pub imports: [f64; 6],
    pub exports: [f64; 6],
    pub infrastructure: f64,
    pub strain: f64,
    pub wages: f64,
    pub exiles: i64,
    pub displaced: u64,
    pub scars: u64,
    pub veterans: u64,
    pub drill: f64,
    pub fort: f64,
    pub intel: f64,
    pub order: String,
    pub brigade: String,
    pub weather: String,
    pub severity: f64,
    pub sanctuary: u64,
    pub mandate: String,
    pub until: u64,
    pub marvel: String,
    pub encounter: u64,
    pub intervention: String,
    pub orbit: u64,
    pub probes: u64,
    pub colonies: u64,
    pub treasury: f64,
    pub spoils: f64,
    pub work: [u64; 7],
    pub opened: [u64; 15],
    pub state: String,
    pub shortfall: String,
    pub lastwar: String,
    pub occupied: u64,
    pub debt: f64,
}
#[derive(Default, Serialize, Deserialize)]
pub struct Living {
    pub places: Vec<Society>,
    pub policies: BTreeSet<String>,
    pub flags: BTreeSet<String>,
    pub alerts: Vec<String>,
    pub wonders: BTreeMap<usize, String>,
    #[serde(skip)]
    pub finished: Vec<crate::war::Campaign>,
    pub year: u64,
}
pub(crate) fn elect(y: u64, r: &mut u64, c: &City, p: &mut Society, hereditary: bool) {
    let given = [
        "Ansa", "Teo", "Rin", "Yali", "Esha", "Keir", "Zara", "Luka", "Ilan", "Nima", "Leya",
        "Orin", "Aven", "Eno", "Maia", "Esra",
    ];
    let surnames = [
        "Tor", "Sen", "Vara", "Lo", "Dara", "Yen", "Sei", "Kira", "Sura", "Vel", "Mor", "Vale",
        "An", "Kai", "Zil", "Orel",
    ];
    let mut leader = Citizen::default();
    leader.traits = std::array::from_fn(|_| rand(r));
    leader.house = if hereditary && !p.leader.house.is_empty() {
        leader.parent = p.leader.name.clone();
        p.leader.house.clone()
    } else {
        format!("{}-{}", surnames[(rand(r) * 16.) as usize], c.name)
    };
    leader.name = format!(
        "{} {} · {}",
        given[(rand(r) * 16.) as usize],
        leader.house,
        y
    );
    leader.since = y;
    leader.term = y + if p.regime == "Republic" {
        8
    } else {
        18 + (rand(r) * 26.) as u64
    };
    leader.party = if leader.traits[3] > 0.72 {
        "Civic league"
    } else if leader.traits[5] > 0.66 {
        "Merchant guild"
    } else if leader.traits[6] > 0.7 {
        "Temple council"
    } else {
        "Frontier guard"
    }
    .into();
    if p.leader.name.is_empty() {
        p.founder = leader.name.clone();
        p.sponsor = leader.house.clone()
    } else {
        if !hereditary {
            leader.rival = p.leader.name.clone()
        }
        p.former.insert(0, std::mem::take(&mut p.leader));
        p.former.truncate(6)
    }
    p.leader = leader;
}
impl Sim {
    pub fn prepare(&mut self) {
        while self.living.places.len() < self.cities.len() {
            let c = &self.cities[self.living.places.len()];
            let scale = (c.n as f64).sqrt();
            let mut p = Society {
                regime: "Council".into(),
                creed: format!("{} tradition", c.name),
                trust: 0.71,
                infrastructure: 0.72,
                deposits: self.tiles[c.tile].ore * 19000.,
                reserve: [scale * 0.4; 6],
                prices: [1.; 6],
                weather: "Clear".into(),
                order: "Balanced".into(),
                brigade: "Hunters".into(),
                ..Default::default()
            };
            elect(c.founded, &mut self.rng, c, &mut p, false);
            if let Some(parent) = self
                .cities
                .iter()
                .take(self.living.places.len())
                .position(|x| x.lineage == c.lineage)
            {
                let home = &self.living.places[parent];
                p.creed = home.creed.clone();
                p.leader.parent = home.leader.name.clone();
                p.sponsor = home.sponsor.clone();
            }
            for k in 0..8 {
                if c.district.counts[k] > 0 {
                    p.opened[k] = c.founded + 1;
                }
            }
            self.living.places.push(p)
        }
        self.ensure_systems();
        self.prepare_courts();
        self.prepare_labs();
        self.prepare_realms();
        self.prepare_pioneers();
        self.prepare_corridors();
        self.prepare_forces();
    }
    pub fn goods(&mut self) {
        let available_labor = self.wartime_labor();
        let y = self.year;
        for (i, (c, p)) in self
            .cities
            .iter_mut()
            .zip(&mut self.living.places)
            .enumerate()
        {
            let m = &mut self.systems.towns[i];
            m.previous = p.reserve;
            m.discarded = [0.; 6];
            p.exiles = 0;
            p.imports = [0.; 6];
            p.exports = [0.; 6];
            if c.n == 0 {
                continue;
            }
            let t = &self.tiles[c.tile];
            let season = (y as f64 * 1.618 + t.p[2] * 8.).sin();
            p.severity = (c.damage + 0.34 * season.abs() + 0.1 * self.pollution).min(1.);
            p.weather = if c.damage > 0.12 {
                c.disaster.clone()
            } else if t.temp(y) < -2. {
                "Snow".into()
            } else if season > 0.5 && t.rain > 0.45 {
                "Rain".into()
            } else if season < -0.6 && t.rain < 0.46 {
                "Dry winds".into()
            } else {
                "Clear".into()
            };
            let scale = (c.n as f64).sqrt();
            let d = &c.district;
            let build = [
                c.tech.contains(&17),
                c.n > 450 || c.faith > 0,
                c.n > 3000,
                c.n >= 500,
                c.n >= 800,
                t.habitat() == 0 && c.tech.contains(&3),
                c.tech.contains(&27),
            ];
            let available = (c.n * 55 / 100).saturating_sub(d.employed.iter().sum::<u64>());
            let mut left = available;
            for (k, eligible) in build.iter().enumerate() {
                p.work[k] = if *eligible {
                    (c.n / 250 + 1).min(left)
                } else {
                    0
                };
                left -= p.work[k];
            }
            for k in 0..15 {
                if p.opened[k] == 0
                    && if k < 8 {
                        d.counts[k] > 0
                    } else {
                        p.work[k - 8] > 0
                    }
                {
                    p.opened[k] = y + 1;
                    if k < 8 {
                        let name = [
                            "Homes",
                            "Schools",
                            "Workshops",
                            "Community halls",
                            "Farms",
                            "Clinics",
                            "Markets",
                            "Warehouses",
                        ][k];
                        record(
                            &mut self.events,
                            y,
                            c,
                            "Construction",
                            format!(
                                "{name} opened under {} with {} workers and capacity for {} people",
                                p.leader.name, d.employed[k], d.capacity[k]
                            ),
                        );
                    } else {
                        record(
                            &mut self.events,
                            y,
                            c,
                            "Construction",
                            format!(
                                "{} opened under {}",
                                [
                                    "Universities",
                                    "Temples",
                                    "Prisons",
                                    "Government",
                                    "Barracks",
                                    "Shipyards",
                                    "Launch sites"
                                ][k - 8],
                                p.leader.name
                            ),
                        )
                    }
                }
            }
            if p.work[0] > 0 {
                c.district.education = (c.district.education + 0.008).min(1.);
            }
            if p.work[1] > 0 && p.devotion != 0. {
                p.devotion = (p.devotion + p.devotion.signum() * 0.00045).clamp(-1., 1.)
            }
            if p.work[2] > 0 {
                p.grievance = (p.grievance - 0.00072).max(0.);
                if p.regime == "Junta" {
                    p.trust *= 0.985;
                }
            }
            let mut prod = t.resources();
            prod[0] = (c.food * 0.6 + 0.15 + 0.18 * c.district.harvest) * (1. + season * 0.14);
            let h = &mut self.systems.habitats[c.tile];
            let protect = if h.protected > y { 0.22 } else { 1. };
            m.boats = if t.habitat() == 0 {
                (c.district.employed[4] as f64 * (1. - c.damage)).ceil() as u64
            } else {
                0
            };
            m.boats = m.boats.div_ceil(if c.era() >= 7 { 24 } else { 12 });
            let lab = &self.labs[i];
            let effective = available_labor[i]
                * (1.
                    + lab.automation * 0.65
                    + lab.levels[1] as f64 * 0.05
                    + lab.specialty(1, 0.18))
                * (1. - c.damage * 0.7)
                * (0.97 + 0.09 * m.firms[1].share)
                * (0.6 + p.infrastructure * 0.4)
                * (1. - m.congestion * 0.13)
                * self.corridors.factory_factor(i, c)
                * if p.state == "Strike" {
                    0.52
                } else if m.crash_until > y {
                    0.72
                } else {
                    1.
                };
            let d = &c.district;
            let staff = if d.jobs[2] == 0 {
                0.04
            } else {
                d.employed[2] as f64 / d.jobs[2] as f64
            };
            let metal = (prod[2] * scale * 0.09 * staff * effective).min(p.deposits);
            p.deposits -= metal;
            m.extracted = metal / 0.09;
            if !m.depleted && p.deposits <= 0.0001 {
                m.depleted = true;
                record(
                    &mut self.events,
                    y,
                    c,
                    "Depletion",
                    "Ore seams ran out. Foundries now depend on imports".into(),
                );
            } else if p.deposits > 0.0001 {
                m.depleted = false
            }
            m.logging = prod[1] * scale * 0.38 * protect * effective;
            m.catch = if t.habitat() == 0 {
                let catch_capacity = m.boats as f64
                    * if c.tech.contains(&3) {
                        5.
                    } else if c.tech.contains(&0) {
                        3.
                    } else {
                        1.25
                    };
                (t.wildlife * scale * 0.26).min(catch_capacity) * protect * effective
            } else {
                0.
            };
            h.web[0].biomass = (h.web[0].biomass - m.logging as f32 / 180000.).max(0.);
            h.web[2].biomass = (h.web[2].biomass - m.catch as f32 / 140000.).max(0.);
            let crops = prod[0]
                * scale
                * effective
                * (1. + lab.levels[0] as f64 * 0.06 + lab.specialty(0, 0.24))
                * (0.8 + 0.31 * h.web[1].biomass as f64);
            p.made = [
                crops + m.catch,
                m.logging,
                m.extracted,
                prod[3] * scale * 0.24 * effective,
                prod[4] * scale * effective,
                0.,
            ];
            for k in 0..5 {
                p.reserve[k] += p.made[k]
            }
            let mut materials = 0.;
            if p.mandate == "Reconstruction" && y < p.until && c.damage > 0. {
                let repair = c
                    .damage
                    .min(0.12)
                    .min(p.reserve[1] / scale)
                    .min(p.treasury.max(0.) / scale);
                materials = (repair * scale).min(p.reserve[1]).min(p.treasury.max(0.));
                p.reserve[1] -= materials;
                p.treasury -= materials;
                c.damage = (c.damage - repair).max(0.);
                p.infrastructure = (p.infrastructure + repair * 0.5).min(1.);
                if repair > 0. && c.damage < 0.0001 {
                    record(
                        &mut self.events,
                        y,
                        c,
                        "Reconstruction",
                        format!(
                            "The last repairs under {} restored transport to {:.0}%",
                            p.leader.name,
                            p.infrastructure * 100.
                        ),
                    );
                }
            }
            let steel = (scale * c.district.output * 0.19 * effective)
                .min(p.reserve[2])
                .min(p.reserve[1] * 2.);
            p.reserve[2] -= steel;
            p.reserve[1] -= steel * 0.5;
            // Recycle metal from the previous year's domestic consumption.
            let recovered = lab.scrap * (0.1 * lab.levels[1] as f64 + 0.06 * lab.levels[3] as f64);
            p.reserve[5] += steel + recovered;
            p.made[5] = steel + recovered;
            p.consumed = [0., materials + steel * 0.5, steel, 0., 0., 0.];
            self.labs[i].allocate(c, p);
            p.brigade = if c.tech.contains(&29) {
                "Autonomous squadrons"
            } else if c.tech.contains(&27) {
                "Orbital reconnaissance"
            } else if c.tech.contains(&23) {
                "Armour and air wings"
            } else if c.tech.contains(&18) {
                "Rifle corps and artillery"
            } else if c.tech.contains(&14) {
                "Cavalry and siege engines"
            } else if c.tech.contains(&5) {
                "Spears and archers"
            } else {
                "Hunters"
            }
            .into();
            if p.until <= y {
                p.mandate.clear();
                p.order = "Balanced".into()
            }
        }
        self.deliveries();
        // Older saves or terrain edits may leave a route across a new strait.
        let routes = std::mem::take(&mut self.routes);
        let mut journeys = Vec::with_capacity(routes.len());
        for mut route in routes {
            if let Some(path) = self.journey(route.a, route.b) {
                route.sea = path.sea;
                journeys.push(path);
                self.routes.push(route);
            }
        }
        for (r, path) in self.routes.iter_mut().zip(journeys) {
            let (i, j) = (r.a, r.b);
            if self.cities[i].n == 0 || self.cities[j].n == 0 {
                r.flows = [0.; 5];
                continue;
            }
            let (l, h) = self.living.places.split_at_mut(j);
            let (a, b) = (&mut l[i], &mut h[0]);
            r.flows = [0.; 5];
            let closed =
                r.status == "Blockade" || self.cities[i].embargo > y || self.cities[j].embargo > y;
            let pact = !closed
                && (self.systems.towns[i].pact_until > y
                    || self.systems.towns[j].pact_until > y
                    || matches!(r.status.as_str(), "Alliance" | "Free trade"));
            if !matches!(
                r.status.as_str(),
                "Trade" | "Alliance" | "Free trade" | "Blockade"
            ) {
                continue;
            }
            let smuggled = closed && rand(&mut self.rng) < 0.18;
            let raid = r.sea && rand(&mut self.rng) < 0.04 * (1. - a.drill.min(b.drill));
            let haul = 0.84
                + 0.24
                    * (self.systems.towns[i].firms[2].share + self.systems.towns[j].firms[2].share);
            let throughput = haul
                * path.trade
                * if closed {
                    if smuggled {
                        0.12
                    } else {
                        0.
                    }
                } else {
                    a.infrastructure.min(b.infrastructure)
                        * if pact { 1.3 } else { 1. - a.toll.max(b.toll) }
                };
            if smuggled || raid {
                let msg = if raid {
                    "Pirates intercepted a shipment"
                } else {
                    "Smugglers breached the blockade"
                };
                record(
                    &mut self.events,
                    y,
                    &self.cities[i],
                    "Trade",
                    format!("{msg} on the route to {}", self.cities[j].name),
                );
            }
            let scale = [i, j].map(|k| (self.cities[k].n as f64).sqrt());
            let mut cargo = [0.; 6];
            for k in 0..6 {
                let gap = a.reserve[k] / scale[0] - b.reserve[k] / scale[1];
                let (from, sign) = if gap >= 0. {
                    (&mut *a, 1.)
                } else {
                    (&mut *b, -1.)
                };
                let volume = (gap.abs() * scale[0].min(scale[1]) * 0.12 * throughput)
                    .min(from.reserve[k] * 0.18);
                if volume < 0.0001 {
                    continue;
                }
                from.reserve[k] -= volume;
                from.exports[k] += volume;
                cargo[k] = sign * volume * if raid { 0.33 } else { 1. };
                if k < 5 {
                    r.flows[k] = cargo[k]
                }
            }
            if cargo.iter().any(|v| *v != 0.) {
                let volume = cargo.iter().map(|v| v.abs()).sum::<f64>();
                self.corridors
                    .pay_tolls(&path, i, j, &mut self.cities, volume);
                if let Some(operator) = self.corridors.operator([i, j], &path, y) {
                    // Haulage goes to the carrier financing the actual line,
                    // including its contracts across national boundaries.
                    let company = &mut self.systems.towns[operator].firms[2];
                    for k in [i, j] {
                        let charge = (volume * 0.00004)
                            .min(self.cities[k].wealth.max(0.))
                            .min((150. - company.capital).max(0.));
                        self.cities[k].wealth -= charge;
                        company.capital += charge;
                    }
                }
                let years = 1
                    + u64::from(r.sea && a.infrastructure.min(b.infrastructure) < 0.9)
                    + u64::from(path.cost / 480).min(6);
                self.systems.freight.push(crate::systems::Shipment {
                    a: i,
                    b: j,
                    sea: r.sea,
                    sent: y,
                    due: y + years,
                    cargo,
                    pact,
                    raid,
                });
            }
            if !closed && a.creed != b.creed {
                if rand(&mut self.rng) < 0.008 * path.contact
                    && (a.devotion - b.devotion).abs() > 0.32
                {
                    let (from, to, id) = if a.devotion > b.devotion {
                        (&*a, &mut *b, j)
                    } else {
                        (&*b, &mut *a, i)
                    };
                    to.creed = from.creed.clone();
                    to.devotion = from.devotion * 0.65;
                    record(
                        &mut self.events,
                        y,
                        &self.cities[id],
                        "Religion",
                        format!("Merchants spread the {} faith", to.creed),
                    )
                }
            }
            if self.cities[i].nation != self.cities[j].nation && rand(&mut self.rng) < 0.002 {
                a.intel = 1.;
                a.grievance = (a.grievance + 0.12).min(1.);
                record(
                    &mut self.events,
                    y,
                    &self.cities[i],
                    "Espionage",
                    format!(
                        "Scouts returned from {} with military intelligence",
                        self.cities[j].name
                    ),
                )
            }
        }
    }

    pub fn civic(&mut self) {
        let seats = self.capitals();
        let mut borders_changed = false;
        let y = self.year;
        let r = &mut self.rng;
        let log = &mut self.events;
        let mut refugees = vec![];
        let mut war = vec![false; self.cities.len()];
        for w in &self.wars {
            for i in w.sides {
                war[i] = true
            }
        }
        for (i, (c, p)) in self
            .cities
            .iter_mut()
            .zip(&mut self.living.places)
            .enumerate()
        {
            if c.n == 0 {
                continue;
            }
            let scale = (c.n as f64).sqrt();
            let supply = p.reserve[0] / scale;
            let needs = [
                0.68,
                0.12,
                0.01,
                0.055,
                0.045,
                if war[i] { 0.15 } else { 0.035 },
            ];
            for k in 0..6 {
                let target = needs[k] * scale;
                let take = p.reserve[k].min(target);
                p.reserve[k] -= take;
                p.consumed[k] += take;
                let cap = scale * (if c.district.counts[7] > 0 { 4. } else { 1.2 });
                p.reserve[k] = p.reserve[k].min(cap)
                    * if k == 0 {
                        if c.tech.contains(&4) {
                            0.96
                        } else {
                            0.78
                        }
                    } else {
                        0.995
                    };
                self.systems.towns[i].discarded[k] =
                    ((self.systems.towns[i].previous[k] + p.made[k] + p.imports[k])
                        - p.consumed[k]
                        - p.exports[k]
                        - p.reserve[k])
                        .max(0.);
                p.prices[k] = (2. * target / (p.reserve[k] + take + 0.1)).clamp(0.35, 6.);
            }
            let scarcity = (1. - supply / 0.68).clamp(0., 1.);
            p.shortfall = if scarcity > 0.05 {
                if c.embargo > y {
                    "Blockade"
                } else if war[i] {
                    "War disrupted deliveries"
                } else if c.damage > 0.15 {
                    "Damaged fields"
                } else if p.infrastructure < 0.4 {
                    "Broken transport links"
                } else {
                    "Local production below demand"
                }
            } else {
                ""
            }
            .into();
            if scarcity > 0.15 && c.sanctuary <= y {
                c.food = c.food.min(1. - scarcity);
                let deaths = (c.n as f64 * scarcity * 0.013) as u64;
                c.n -= deaths;
                c.losses += deaths;
                if p.state != "Famine" {
                    record(
                        log,
                        y,
                        c,
                        "Famine",
                        format!(
                            "{} left {:.0}% of food demand unmet",
                            p.shortfall,
                            scarcity * 100.
                        ),
                    )
                }
            }
            let invested = (p.treasury * 0.005).min(0.8);
            p.treasury -= invested;
            p.infrastructure = (p.infrastructure + 0.013 + invested * 0.01
                - c.damage * 0.12
                - if war[i] { 0.04 } else { 0. })
            .clamp(0.08, 1.);
            p.graft = (p.graft * 0.97
                + p.leader.traits[5] * 0.014
                + if p.regime == "Crown" { 0.004 } else { 0. })
            .min(1.);
            p.wages = (1. - self.labs[i].disruption * 0.5)
                * (c.district.employment + 0.15)
                * (1. - p.graft)
                * (1. - scarcity);
            p.treasury += p.wages * 0.3 + if p.work[3] > 0 { 0.1 } else { 0. };
            let spend = (0.03
                + if war[i] { 0.8 } else { 0. }
                + p.work.iter().sum::<u64>() as f64 / c.n.max(1) as f64 * 3.)
                * (1. + p.graft);
            p.debt = (p.debt * 0.94 + (spend - p.treasury).max(0.)).min(10.);
            p.treasury = (p.treasury - spend).max(0.);
            p.strain = (0.22 * p.graft
                + 0.6 * scarcity
                + c.damage * 0.48
                + p.grievance * 0.21
                + self.labs[i].disruption * 0.35
                + p.debt * 0.07
                + if war[i] { 0.2 } else { 0. })
            .min(1.);
            p.trust =
                (p.trust * 0.9 + 0.1 * (0.83 - p.strain + 0.1 * p.leader.traits[3])).clamp(0., 1.);
            p.toll = if p.mandate == "Open markets" {
                0.
            } else {
                (p.graft * 0.5 + p.debt * 0.02).min(0.55)
            };
            p.devotion = (p.devotion * 0.998 + if p.sacred { 0.003 } else { 0. }).clamp(-1., 1.);
            p.drill = (p.drill * 0.98
                + if p.work[4] > 0 { 0.016 } else { 0. }
                + if war[i] { 0.02 } else { 0. })
            .min(1.);
            p.fort = (p.fort * 0.99
                + if p.scars > 0 || c.n > 5000 {
                    p.infrastructure * 0.011
                } else {
                    0.
                })
            .min(1.);
            p.intel *= 0.94;
            p.grievance *= 0.995;
            p.state = if scarcity > 0.15 {
                "Famine"
            } else if p.debt > 3. {
                "Recession"
            } else if p.strain > 0.32 && c.era() >= 7 {
                "Strike"
            } else if war[i] {
                "Mobilizing"
            } else if p.trust > 0.72 {
                "Prosperous"
            } else {
                "Stable"
            }
            .into();
            if p.state == "Recession" || p.state == "Strike" {
                c.wealth *= 0.975;
            }
            if c.n > 1000 && p.regime == "Council" {
                p.regime = if p.leader.traits[6] > 0.76 {
                    "Temple state"
                } else if p.leader.traits[2] > 0.53 {
                    "Crown"
                } else {
                    "Republic"
                }
                .into();
                record(
                    log,
                    y,
                    c,
                    "Politics",
                    format!("{} established a {}", p.leader.name, p.regime),
                )
            }
            let plot = self.politics.courts[i].advance(y, i, c, p, r, log);
            let revolt = !plot
                && (p.strain > 0.48 || p.grievance > 0.65)
                && rand(r) < if p.work[2] > 0 { 0.045 } else { 0.055 };
            if p.regime == "Junta" && y % 10 == 0 {
                p.trust = (p.trust + 0.08).min(1.);
                p.graft += 0.06;
                record(
                    log,
                    y,
                    c,
                    "Propaganda",
                    format!(
                        "{} used public money to promote the ruling party",
                        p.leader.name
                    ),
                )
            }
            if p.state == "Strike" && y % 5 == 0 {
                record(
                    log,
                    y,
                    c,
                    "Strike",
                    format!(
                        "Workers halted production under {} after a fall in living standards",
                        p.leader.name
                    ),
                )
            }
            if p.regime == "Temple state" && p.devotion < -0.15 && y % 10 == 0 {
                p.grievance += 0.1;
                p.trust *= 0.9;
                record(
                    log,
                    y,
                    c,
                    "Dissent",
                    format!(
                        "Worshippers of {} challenged the temple over {}",
                        p.creed, p.intervention
                    ),
                )
            }
            if p.debt > 2. && y % 8 == 0 {
                record(
                    log,
                    y,
                    c,
                    "Recession",
                    format!("Debt reached {:.1} after spending outpaced revenue", p.debt),
                )
            }
            if p.scars > 0 && p.veterans > 0 && p.drill > 0.45 && revolt {
                p.leader.party = "Veterans".into();
                p.grievance += 0.2;
            }
            let intrigue = plot;
            if y >= p.leader.term || revolt || intrigue {
                let old = p.leader.name.clone();
                let event = if revolt {
                    p.trust = 0.63;
                    p.grievance = 0.12;
                    c.wealth *= 0.8;
                    if seats[c.nation] != Some(i) {
                        c.reclaim_rule(i, &seats, log, y);
                        p.occupied = 0;
                        self.politics.courts[i].resistance = 0.;
                        borders_changed = true;
                        c.claim = y + 50;
                        "Separatist uprising"
                    } else if p.drill > 0.62 {
                        p.regime = "Junta".into();
                        "Military coup"
                    } else {
                        p.regime = "Republic".into();
                        "Popular revolution"
                    }
                } else if intrigue {
                    p.graft *= 0.25;
                    if p.grievance > 0.21 || p.strain > 0.35 {
                        "Assassination"
                    } else {
                        "Corruption scandal"
                    }
                } else if p.regime == "Republic" {
                    "Election"
                } else {
                    "Succession"
                };
                let heir = !intrigue && !revolt && p.regime != "Republic" && rand(r) < 0.82;
                self.politics.succeed(i, y, r, c, p, heir, event);
                if !heir && p.regime == "Crown" {
                    p.grievance += 0.25;
                    c.damage = (c.damage + 0.12).min(1.);
                    record(
                        log,
                        y,
                        c,
                        "Civil war",
                        format!("Rival houses fought over the succession to {old}"),
                    )
                }
                record(
                    log,
                    y,
                    c,
                    event,
                    format!(
                        "{} succeeded {} with support from the {}",
                        p.leader.name, old, p.leader.party
                    ),
                );
            }
            if rand(r) < 0.00032 && c.n > 500 {
                let old = p.creed.clone();
                p.creed = format!("Way of {}", p.leader.house);
                p.grievance += 0.15;
                record(
                    log,
                    y,
                    c,
                    "Religion",
                    format!("{} split from {} under {}", p.creed, old, p.leader.name),
                )
            }
            if self.politics.courts[i].resistance > 0. && y - p.occupied == 25 && c.nation != i {
                p.grievance += 0.25;
                c.claim = y + 30;
                record(
                    log,
                    y,
                    c,
                    "Resistance",
                    format!(
                        "The survivors of the occupation in {} organized resistance",
                        p.occupied
                    ),
                )
            }
            if c.n > 200 && (war[i] || scarcity > 0.3 || c.damage > 0.35) {
                let count = (c.n as f64 * (0.001 + 0.008 * p.strain)) as u64;
                if count > 0 {
                    refugees.push((i, count))
                }
            }
        }
        for (i, n) in refugees {
            let origin = &self.cities[i];
            let pos = self.tiles[origin.tile].p;
            let dest = self
                .routes
                .iter()
                .filter(|r| r.a == i || r.b == i)
                .map(|r| if r.a == i { r.b } else { r.a })
                .filter(|&j| self.cities[j].n > 0 && !war[j] && self.cities[j].food > 0.85)
                .max_by_key(|&j| {
                    ((dot(pos, self.tiles[self.cities[j].tile].p)
                        + if self.cities[j].sanctuary > y { 1. } else { 0. })
                        * 10000.) as i64
                });
            if let Some(j) = dest {
                self.cities[i].n -= n;
                self.cities[j].n += n;
                self.living.places[i].exiles -= n as i64;
                self.living.places[j].exiles += n as i64;
                self.living.places[i].displaced += n;
                if y % 5 == 0 {
                    record(
                        log,
                        y,
                        &self.cities[i],
                        "Refugees",
                        format!("{n} people took refuge in {}", self.cities[j].name),
                    )
                }
            }
        }
        if borders_changed {
            self.align_armies();
        }
    }
    pub fn milestones(&mut self) {
        let y = self.year;
        self.living.year = y;
        if self.living.alerts.len() > 64 {
            self.living.alerts.remove(0);
        }
        for e in &self.events {
            if e.year != y {
                continue;
            }
            let marker = match e.kind.as_str() {
                "Independence"
                | "Space war"
                | "Federation"
                | "Coalition"
                | "Betrayal"
                | "League"
                | "Cold war"
                | "Colonial revolt"
                | "Spaceflight"
                | "Colony"
                | "Planetfall"
                | "Automation"
                | "Industrial revolution"
                | "Colony lost"
                | "Civil war"
                | "Conquest"
                | "War"
                | "Extinction"
                | "Expedition"
                | "Assassination"
                | "Conspiracy"
                | "Cultural revolution"
                | "Encirclement" => e.kind.as_str(),
                _ if e.text.contains("Nuclear strike") => "Nuclear strike",
                _ => "",
            };
            if !marker.is_empty() && self.living.flags.insert(marker.into()) {
                self.living.alerts.push(format!("Year {y} · {}", e.text));
                if self.living.policies.contains(marker) {
                    self.speed = 0
                }
            }
        }
        if self.population() == 0 && self.living.policies.contains("Last survivor") {
            self.speed = 0
        }
    }
}

impl Sim {
    pub fn intervention(&mut self, cmd: &str, id: usize) -> Result<bool, String> {
        let y = self.year;
        if let Some(key) = cmd.strip_prefix("Pause at ") {
            if ![
                "Independence",
                "Space war",
                "Federation",
                "Coalition",
                "Betrayal",
                "League",
                "Cold war",
                "Colonial revolt",
                "Spaceflight",
                "Colony",
                "Planetfall",
                "Automation",
                "Industrial revolution",
                "Colony lost",
                "Civil war",
                "Assassination",
                "Conspiracy",
                "Cultural revolution",
                "Encirclement",
                "Conquest",
                "War",
                "Extinction",
                "Expedition",
                "Nuclear strike",
                "Last survivor",
            ]
            .contains(&key)
            {
                return Err("Unknown milestone".into());
            }
            if !self.living.policies.remove(key) {
                self.living.policies.insert(key.into());
            }
            return Ok(true);
        }
        if id >= self.tiles.len() {
            return Err("Invalid location".into());
        }
        self.prepare();
        let city = self.cities.iter().position(|c| c.n > 0 && c.tile == id);
        match cmd {
            _ if cmd.starts_with("Relief to ") => {
                let i = city.ok_or("Select an inhabited origin")?;
                let j = cmd[10..]
                    .parse::<usize>()
                    .map_err(|_| "Invalid destination")?;
                if i == j || self.cities.get(j).is_none_or(|c| c.n == 0) {
                    return Err("Select another inhabited place".into());
                }
                let mut amounts = [0.; 2];
                for (k, v) in amounts.iter_mut().enumerate() {
                    *v = self.living.places[i].reserve[k] * 0.25;
                }
                if amounts.iter().sum::<f64>() < 0.01 {
                    return Err("There are no supplies to share".into());
                }
                for (k, &v) in amounts.iter().enumerate() {
                    self.living.places[i].reserve[k] -= v;
                    self.living.places[j].reserve[k] += v;
                }
                let p = &mut self.living.places[j];
                p.devotion = (p.devotion + 0.20).min(1.);
                p.grievance = (p.grievance - 0.10).max(0.);
                let msg = format!(
                    "{} delivered {:.2} food and {:.2} timber to {} by divine request",
                    self.cities[i].name, amounts[0], amounts[1], self.cities[j].name
                );
                for k in [i, j] {
                    record(&mut self.events, y, &self.cities[k], "Aid", msg.clone())
                }
            }
            "Open science"
            | "Seal research"
            | "Local priorities"
            | "Resupply"
            | "Retrain workers"
            | "Research Ecology"
            | "Research Industry"
            | "Research Intelligence"
            | "Research Energy"
            | "Research Space" => {
                let i = city.ok_or("Select a settlement")?;
                self.labs[i].direct(cmd, y)?;
                if cmd == "Local priorities" {
                    self.labs[i].priority_until = y + 1;
                }
            }
            "Expose plot" | "Back reform" | "Amnesty" | "Rival house" => {
                let i = city.ok_or("Select a settlement")?;
                self.politics.courts[i].intervene(
                    cmd,
                    y,
                    &mut self.living.places[i],
                    &self.cities[i],
                    &mut self.events,
                )?;
            }
            "Nature reserve" | "Rewild" => {}
            "Transit network" | "Free trade" => {
                let i = city.ok_or("Select a settlement")?;
                let town = &mut self.systems.towns[i];
                if cmd == "Transit network" {
                    town.transit = y + 80
                } else {
                    town.pact_until = y + 50
                }
            }
            "Island" | "Continent" | "Lake" | "Meteor" | "Volcano" | "Earthquake" | "Tsunami"
            | "Sanctuary forest" | "Wild herds" => {
                let origin = self.tiles[id].p;
                let radius = match cmd {
                    "Continent" => 0.145,
                    "Island" => 0.038,
                    "Lake" => 0.024,
                    _ => 0.046,
                };
                let mut touched = BTreeSet::new();
                for (i, t) in self.tiles.iter_mut().enumerate() {
                    let d = (2. - 2. * dot(origin, t.p)).max(0.).sqrt() / radius;
                    if d > 1. {
                        continue;
                    }
                    touched.insert(i);
                    match cmd {
                        "Continent" | "Island" => {
                            t.h = t.h.max(35. + (1. - d) * 1600.);
                            t.refresh()
                        }
                        "Lake" => {
                            t.h = -55.;
                            t.refresh()
                        }
                        "Volcano" => {
                            t.h += (1. - d) * 4300.;
                            t.refresh()
                        }
                        "Meteor" => {
                            t.h -= (1. - d) * 975.;
                            t.refresh()
                        }
                        "Sanctuary forest" => {
                            t.forest = 1.;
                            t.rain = 0.9
                        }
                        "Wild herds" => {
                            t.wildlife = 1.;
                            t.fauna = if t.h <= 0. { "Whales" } else { "Wild horses" }.into()
                        }
                        _ => {}
                    }
                }
                for &j in &touched {
                    if j != id {
                        self.habitat_command(j, cmd)
                    }
                }
                for c in &mut self.cities {
                    if !touched.contains(&c.tile) || c.n == 0 {
                        continue;
                    }
                    let fraction = if self.tiles[c.tile].h <= 0. {
                        1.
                    } else {
                        match cmd {
                            "Volcano" | "Meteor" => 0.65,
                            "Earthquake" => 0.32,
                            "Tsunami" if self.tiles[c.tile].habitat() == 0 => 0.46,
                            _ => 0.,
                        }
                    };
                    if fraction > 0. {
                        strike(c, &mut self.events, y, cmd, fraction)
                    }
                }
            }
            "Vision" | "Miracle" | "Sacred site" | "Relic" | "Bless harvest" | "Open markets"
            | "Unify" | "Election" | "Crown heir" | "Fortify" | "Flank" | "Retreat"
            | "Sabotage bridge" | "Rally" | "Protect" | "Reveal iron" | "Restore ruins"
            | "Right flank" | "Reinforce center" | "Balanced" | "Reconstruction" => {
                let i = city.ok_or("Select an inhabited place")?;
                let c = &mut self.cities[i];
                let p = &mut self.living.places[i];
                p.mandate = cmd.into();
                p.until = y + 25;
                match cmd {
                    "Vision" => {
                        p.creed = format!("Vision of {}", c.name);
                        c.faith += 12
                    }
                    "Miracle" => {
                        c.damage = 0.;
                        p.trust = 1.;
                        p.devotion = 1.
                    }
                    "Sacred site" => p.sacred = true,
                    "Relic" => {
                        p.marvel = format!("Star of {}", c.name);
                        c.relic = p.marvel.clone();
                        c.culture = 1.
                    }
                    "Bless harvest" => {
                        p.reserve[0] += 5. * (c.n as f64).sqrt();
                        c.sanctuary = y + 20
                    }
                    "Open markets" => {
                        p.toll = 0.;
                        c.embargo = 0
                    }
                    "Unify" => {
                        p.grievance = 0.;
                        p.trust = 1.;
                        c.peace = y + 50
                    }
                    "Election" => {
                        p.regime = "Republic".into();
                        p.leader.term = y + 1
                    }
                    "Crown heir" => {
                        p.regime = "Crown".into();
                        self.politics
                            .succeed(i, y, &mut self.rng, c, p, true, "Coronation");
                        record(
                            &mut self.events,
                            y,
                            c,
                            "Succession",
                            format!("{} inherited the crown", p.leader.name),
                        )
                    }
                    "Sabotage bridge" => {
                        self.corridors.damage_bridges(i, y);
                        p.infrastructure = 0.09;
                        c.trade = 0.;
                        p.grievance += 0.3
                    }
                    "Protect" => {
                        c.sanctuary = y + 100;
                        c.peace = y + 100;
                        p.sanctuary = y + 100;
                        self.wars.retain(|w| !w.sides.contains(&i))
                    }
                    "Reveal iron" => {
                        p.deposits += 18000.;
                        self.tiles[id].ore = 1.
                    }
                    "Reconstruction" => {
                        // Construction runs through the normal yearly production budget.
                    }
                    "Restore ruins" => {
                        p.infrastructure = 1.;
                        c.damage = 0.;
                        p.scars = 0
                    }
                    _ => {
                        p.order = cmd.into();
                        if cmd == "Fortify" {
                            p.fort = 1.
                        }
                        if cmd == "Rally" {
                            p.drill = 1.
                        }
                    }
                }
            }
            _ => return Ok(false),
        }
        self.events.push(Event {
            year: y,
            tile: id,
            nation: city.map_or(usize::MAX, |i| self.cities[i].nation),
            kind: "Divine Event".into(),
            text: format!("{cmd} in region {id}"),
            figure: None,
            impact: None,
        });
        self.revision += 1;
        self.reconcile(false);
        Ok(true)
    }
    pub fn act(&mut self, cmd: &str, id: usize) -> Result<(), String> {
        let old = self.wars.clone();
        if !self.intervention(cmd, id)? {
            self.command(cmd, id)?
        }
        self.prepare();
        if id < self.tiles.len() && cmd.parse::<u32>().is_err() && !cmd.starts_with("Pause at ") {
            self.habitat_command(id, cmd)
        }
        self.finish_intervention(cmd, old);
        if cmd.parse::<u32>().is_ok() || cmd.starts_with("Pause at ") {
            return Ok(());
        }
        self.living
            .wonders
            .insert(id, format!("Year {} · {cmd}", self.year));
        if let Some(i) = self.cities.iter().position(|c| c.tile == id && c.n > 0) {
            let p = &mut self.living.places[i];
            p.encounter = self.year;
            p.intervention = cmd.into();
            if cmd == "Ore" {
                p.deposits += 18000.
            }
            if cmd == "Prophet" {
                p.creed = format!("Children of {}", p.leader.house)
            }
            let hurt = cmd.starts_with("Conflict with ")
                || matches!(
                    cmd,
                    "Plague"
                        | "Hurricane"
                        | "Meteor"
                        | "Earthquake"
                        | "Volcano"
                        | "Blockade"
                        | "Conflict"
                        | "Rival house"
                        | "Sabotage bridge"
                        | "Blight"
                        | "Drought"
                        | "Tornado"
                        | "Flood"
                        | "Tsunami"
                );
            p.devotion = (p.devotion + if hurt { -0.42 } else { 0.3 }).clamp(-1., 1.);
            if hurt {
                p.grievance += 0.32
            }
            p.leader
                .memories
                .push(format!("Year {} · {cmd}", self.year))
        }
        self.milestones();
        Ok(())
    }
    pub(crate) fn finish_intervention(&mut self, cmd: &str, old: Vec<crate::war::Campaign>) {
        self.wars
            .retain(|w| w.sides.iter().all(|&i| self.cities[i].n > 0));
        for w in old {
            if !self.wars.iter().any(|x| x.sides == w.sides) {
                for i in w.sides {
                    record(
                        &mut self.events,
                        self.year,
                        &self.cities[i],
                        "Peace",
                        format!("Forces withdrew following {cmd}"),
                    )
                }
                self.living.finished.push(w)
            }
        }
        self.release_lines();
        self.routes
            .retain(|r| self.cities[r.a].n > 0 && self.cities[r.b].n > 0);
        self.prepare_corridors();
        self.refresh_geography();
        self.align_armies();
    }
}
