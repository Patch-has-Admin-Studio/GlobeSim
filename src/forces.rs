//! Military formations live alongside the legacy annual campaign snapshots.
//! Soldiers are residents on duty: mobilizing never creates or removes people.
use crate::{
    diplomacy::{country_name, pair},
    sim::*,
    travel::{can_invade, Journey},
    war::Campaign,
    world::rand,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;

type Pair = [usize; 2];
const AIMS: [&str; 5] = [
    "Annex",
    "Resources",
    "Reparations",
    "Regime change",
    "Buffer zone",
];
const ORDERS: [&str; 5] = ["Maneuver", "Dig in", "Bombard", "Landing", "Interdict"];

#[derive(Default, Serialize, Deserialize)]
pub struct Forces {
    towns: Vec<Base>,
    units: BTreeMap<usize, Formation>,
    fronts: BTreeMap<Pair, Front>,
    convoys: Vec<Convoy>,
    terms: Vec<Terms>,
    occupations: Vec<Occupation>,
    battles: Vec<Action>,
    last: Option<u64>,
}
#[derive(Default, Serialize, Deserialize)]
struct Base {
    depot: u8,
    arsenal: u8,
    port: u8,
    stock: f64,
    graves: u64,
    guns: u8,
    aim: String,
    doctrine: String,
    escort: bool,
    ready: u64,
}
#[derive(Serialize, Deserialize)]
struct Formation {
    id: usize,
    home: usize,
    nation: usize,
    lane: usize,
    kind: String,
    order: String,
    troops: u64,
    ships: u32,
    morale: f64,
    supply: f64,
    target: usize,
    path: Vec<usize>,
    progress: f64,
    cost: u32,
    tile: usize,
    ready: bool,
    started: u64,
}
#[derive(Serialize, Deserialize)]
struct Convoy {
    home: usize,
    target: usize,
    amount: f64,
    path: Vec<usize>,
    progress: f64,
    speed: f64,
    sea: bool,
    started: u64,
    escort: bool,
    tile: usize,
}
#[derive(Serialize, Deserialize)]
struct Terms {
    sides: Pair,
    nations: Pair,
    year: u64,
    until: u64,
    kind: String,
    paid: f64,
    due: f64,
    negotiated: bool,
}
#[derive(Serialize, Deserialize)]
struct Occupation {
    city: usize,
    owner: usize,
    former: usize,
    since: u64,
    garrison: u64,
    control: f64,
}
#[derive(Serialize, Deserialize)]
struct Action {
    year: u64,
    tile: usize,
    sides: Pair,
    kind: String,
    story: String,
}
#[derive(Serialize, Deserialize)]
struct Proposal {
    from: usize,
    year: u64,
    terms: String,
    accepted: bool,
}
#[derive(Default, Serialize, Deserialize)]
pub(crate) struct Front {
    sides: Pair,
    started: u64,
    year: u64,
    aims: [String; 2],
    orders: [String; 2],
    pub contact: [bool; 3],
    pub trenches: [[f64; 3]; 2],
    pub bombard: [bool; 2],
    pub landing: [bool; 2],
    pub supply: [f64; 2],
    pub naval: [f64; 2],
    pub efficiency: [[f64; 3]; 2],
    pub fatigue: [f64; 2],
    pub limit: u64,
    depots: [u8; 2],
    guns: [u8; 2],
    graves: [u64; 2],
    delivery: [f64; 2],
    fort: [f64; 2],
    offer: Option<Proposal>,
    outcome: String,
    sea: bool,
}
pub(crate) struct Settlement {
    pub winner: usize,
    pub victory: bool,
    pub kind: String,
    pub negotiated: bool,
}

fn at(path: &[usize], progress: f64) -> usize {
    path[((path.len() - 1) as f64 * progress.clamp(0., 1.)).round() as usize]
}
impl Formation {
    fn new(home: usize, lane: usize, c: &City, y: u64) -> Self {
        let fleet = lane == 3;
        let n = (c.n / 20).max(3);
        let troops = if fleet {
            (c.n / 200).max(2)
        } else if lane == 1 {
            n - n / 4 * 2
        } else {
            n / 4
        };
        Self {
            id: home * 4 + lane,
            home,
            nation: c.nation,
            lane,
            kind: if fleet { "Fleet" } else { "Army" }.into(),
            order: "Reserve".into(),
            troops,
            ships: if fleet {
                (1 + (troops as f64).sqrt() as u32 / 2).min(80)
            } else {
                0
            },
            morale: 0.78,
            supply: 1.,
            target: home,
            path: vec![c.tile],
            progress: 0.,
            cost: 0,
            tile: c.tile,
            ready: true,
            started: y,
        }
    }
    fn deploy(&mut self, target: usize, j: &Journey, order: &str, y: u64) {
        if self.target != target || self.path != j.path {
            self.progress = j
                .path
                .iter()
                .position(|&tile| tile == self.tile)
                .unwrap_or(0) as f64
                / j.path.len().saturating_sub(1).max(1) as f64;
            self.path.clone_from(&j.path);
            self.cost = j.cost.max(1);
            self.target = target;
            self.ready = false;
            self.started = y;
        }
        self.order = order.into();
    }
    fn advance(&mut self, goal: f64, speed: f64) {
        let step = (speed / self.cost.max(1) as f64).min(1.);
        self.progress += (goal - self.progress).clamp(-step, step);
        self.progress = self.progress.clamp(0., 1.);
        self.tile = at(&self.path, self.progress);
        self.ready = (goal - self.progress).abs() < 0.0001;
    }
    fn homeward(&mut self, speed: f64) {
        self.advance(0., speed);
        self.order = if self.ready { "Reserve" } else { "Return" }.into();
        if self.ready {
            self.target = self.home;
            self.path.truncate(1);
            self.cost = 0;
        }
    }
}
impl Sim {
    pub fn prepare_forces(&mut self) {
        self.forces
            .towns
            .resize_with(self.cities.len(), Base::default);
        self.forces.units.retain(|_, u| {
            self.cities
                .get(u.home)
                .is_some_and(|c| c.n > 0 && c.nation == u.nation)
        });
    }
    pub fn demilitarized(&self, i: usize, j: usize) -> bool {
        self.forces.terms.iter().any(|t| {
            t.until > self.year
                && t.kind == "Buffer zone"
                && pair(t.nations[0], t.nations[1])
                    == pair(self.cities[i].nation, self.cities[j].nation)
        })
    }
    fn in_buffer(&self, i: usize) -> bool {
        self.forces
            .terms
            .iter()
            .any(|t| t.until > self.year && t.kind == "Buffer zone" && t.sides.contains(&i))
    }
    fn muster(&mut self, i: usize, fleet: bool) {
        for lane in if fleet { 3..4 } else { 0..3 } {
            self.forces
                .units
                .entry(i * 4 + lane)
                .or_insert_with(|| Formation::new(i, lane, &self.cities[i], self.year));
        }
    }
    fn military_cost(&mut self, i: usize, cost: f64, parts: f64) -> Result<(), String> {
        if self.living.places[i].reserve[5] < parts {
            return Err(format!("Needs {parts:.1} tools in this town"));
        }
        if !self.realms.spend(self.cities[i].nation, cost) {
            return Err(format!("Needs {cost:.1} in the national treasury"));
        }
        self.living.places[i].reserve[5] -= parts;
        Ok(())
    }
    fn action_log(&mut self, sides: Pair, tile: usize, kind: &str, story: String) {
        for i in sides {
            record(
                &mut self.events,
                self.year,
                &self.cities[i],
                kind,
                story.clone(),
            );
        }
        self.forces.battles.push(Action {
            year: self.year,
            sides,
            tile,
            kind: kind.into(),
            story,
        });
        if self.forces.battles.len() > 64 {
            self.forces.battles.remove(0);
        }
    }
    pub fn force_command(&mut self, i: usize, target: usize, cmd: &str) -> Result<(), String> {
        if [i, target]
            .iter()
            .any(|&id| self.cities.get(id).is_none_or(|c| c.n == 0))
        {
            return Err("Choose an inhabited town".into());
        }
        if self.forces.towns.len() != self.cities.len() {
            self.prepare_forces();
        }
        let y = self.year;
        let war = self
            .wars
            .iter()
            .find(|w| w.sides.contains(&i))
            .map(|w| w.sides);
        let fleet = i * 4 + 3;
        if self.in_buffer(i) && cmd != "Recall" {
            return Err("A demilitarized zone is in effect here".into());
        }
        match cmd {
            "Depot" | "Arsenal" | "Shipyard" | "Battery" | "Fortress" => {
                let b = &self.forces.towns[i];
                let (level, cost, parts) = match cmd {
                    "Depot" => (b.depot, 1., 0.),
                    "Shipyard" => {
                        if !self.has_port(i) || !self.cities[i].tech.contains(&3) {
                            return Err("Requires a port and sailing".into());
                        }
                        (b.port, 2., 0.4)
                    }
                    "Battery" => {
                        if b.arsenal == 0 || !self.cities[i].tech.contains(&14) {
                            return Err("Requires steel and an arsenal".into());
                        }
                        (b.guns, 2.5, 0.8)
                    }
                    "Fortress" => ((self.living.places[i].fort >= 0.99) as u8 * 3, 2., 0.3),
                    _ => (b.arsenal, 1.5, 0.3),
                };
                if level >= 3 {
                    return Err("Already fully upgraded".into());
                }
                self.military_cost(i, cost, parts)?;
                let b = &mut self.forces.towns[i];
                match cmd {
                    "Depot" => b.depot += 1,
                    "Shipyard" => b.port += 1,
                    "Battery" => b.guns += 1,
                    "Fortress" => {
                        self.living.places[i].fort = (self.living.places[i].fort + 0.28).min(1.)
                    }
                    _ => b.arsenal += 1,
                }
            }
            "Muster" => {
                if self.forces.units.contains_key(&(i * 4)) || self.cities[i].n < 80 {
                    return Err("Needs 80 people and no standing army".into());
                }
                self.military_cost(i, 1., 0.)?;
                self.muster(i, false);
            }
            "Launch" => {
                if self.forces.towns[i].port == 0
                    || !self.has_port(i)
                    || self.forces.units.contains_key(&fleet)
                    || y < self.forces.towns[i].ready
                {
                    return Err("Requires an available naval yard".into());
                }
                self.military_cost(i, 2., 0.5)?;
                self.muster(i, true);
            }
            "Recall" => {
                for id in i * 4..=fleet {
                    if let Some(u) = self.forces.units.get_mut(&id) {
                        if matches!(u.order.as_str(), "Guard" | "Escort") {
                            u.order = "Return".into()
                        }
                    }
                }
                self.forces.towns[i].escort = false;
            }
            "Escort" | "Guard left" | "Guard center" | "Guard right" => {
                let escort = cmd == "Escort";
                let id = i * 4
                    + match cmd {
                        "Guard left" => 0,
                        "Guard center" => 1,
                        "Guard right" => 2,
                        _ => 3,
                    };
                let formation = self
                    .forces
                    .units
                    .get(&id)
                    .ok_or("Muster the formation first")?;
                if formation.target != i
                    || i == target
                    || (!escort && war.is_some())
                    || self.in_buffer(target)
                {
                    return Err(
                        "Choose another destination and an available formation at home".into(),
                    );
                }
                let [a, b] = [i, target].map(|k| self.cities[k].nation);
                if escort {
                    if !self.routes.iter().any(|r| {
                        pair(r.a, r.b) == pair(i, target)
                            && matches!(r.status.as_str(), "Trade" | "Alliance" | "Free trade")
                    }) {
                        return Err("Select an active shipping route".into());
                    }
                } else if a != b && !self.diplomacy.allied(a, b) {
                    return Err("Only friendly towns may receive troops".into());
                }
                let route = if escort {
                    self.journey(i, target)
                } else {
                    self.invasion(i, target)
                }
                .filter(|j| can_invade(&self.cities[i], j) && (!escort || j.sea))
                .ok_or("No accessible route")?;
                self.forces.units.get_mut(&id).unwrap().deploy(
                    target,
                    &route,
                    if escort { "Escort" } else { "Guard" },
                    y,
                );
                if escort {
                    self.forces.towns[i].escort = true;
                }
            }
            "Offer buffer" | "Offer payments" | "Offer border" | "Accept terms"
            | "Reject terms" => {
                let sides = war.ok_or("No active campaign")?;
                let f = self
                    .forces
                    .fronts
                    .get_mut(&sides)
                    .ok_or("Wait for the first campaign report")?;
                if cmd.starts_with("Offer ") {
                    if f.offer.is_some() {
                        return Err("Await the existing proposal".into());
                    }
                    let terms = match cmd {
                        "Offer border" => {
                            if self.capital_of(self.cities[i].nation) == Some(i) {
                                return Err("A capital cannot be ceded".into());
                            }
                            "Cession"
                        }
                        "Offer payments" => "Reparations",
                        _ => "Buffer zone",
                    };
                    self.forces.fronts.get_mut(&sides).unwrap().offer = Some(Proposal {
                        from: i,
                        year: y,
                        terms: terms.into(),
                        accepted: false,
                    });
                } else {
                    let offer = f
                        .offer
                        .as_mut()
                        .filter(|o| o.from != i && !o.accepted)
                        .ok_or("Only the other side can reply")?;
                    if cmd == "Accept terms" {
                        offer.accepted = true;
                    } else {
                        f.offer = None;
                    }
                }
            }
            _ if AIMS.contains(&cmd) => {
                self.forces.towns[i].aim = cmd.into();
                if let Some(f) = war.and_then(|s| self.forces.fronts.get_mut(&s)) {
                    f.aims[(f.sides[1] == i) as usize] = cmd.into();
                }
            }
            _ if ORDERS.contains(&cmd) => {
                if cmd == "Bombard" && self.forces.towns[i].guns == 0 {
                    return Err("Build an artillery battery first".into());
                }
                if matches!(cmd, "Landing" | "Interdict") && !self.forces.units.contains_key(&fleet)
                {
                    return Err("Launch a fleet first".into());
                }
                self.forces.towns[i].doctrine = cmd.into();
            }
            _ => return Err("Unknown armed forces command".into()),
        }
        record(
            &mut self.events,
            y,
            &self.cities[i],
            "Command",
            format!("Military orders · {cmd}"),
        );
        Ok(())
    }
    pub fn forces_report(&self) -> Value {
        json!({"towns":self.forces.towns,"units":self.forces.units.values().collect::<Vec<_>>(),
            "convoys":self.forces.convoys,"battles":self.forces.battles,"terms":self.forces.terms,
            "occupations":self.forces.occupations})
    }
    pub fn forces_year(&mut self) {
        self.prepare_forces();
        if self.forces.last == Some(self.year) {
            return;
        }
        self.forces.last = Some(self.year);
        self.enforce_terms();
        let mut fighting = vec![false; self.cities.len()];
        for w in &self.wars {
            for &i in &w.sides {
                fighting[i] = true;
            }
        }
        self.forces.fronts.retain(|s, f| {
            self.wars
                .iter()
                .any(|w| w.sides == *s && w.started == f.started)
        });
        self.forces.convoys.retain(|q| {
            self.wars.iter().any(|w| {
                w.started == q.started && pair(q.home, q.target) == pair(w.sides[0], w.sides[1])
            })
        });
        self.advance_reserves(&fighting);
        for w in self.wars.clone() {
            if w.sides
                .iter()
                .any(|&i| self.cities[i].n == 0 || self.cities[i].peace >= self.year)
            {
                continue;
            }
            let (route, blocked) = w.approach(self);
            let mut f = self.forces.fronts.remove(&w.sides).unwrap_or_default();
            f.sides = w.sides;
            f.started = w.started;
            f.year = self.year;
            f.supply = [1.; 2];
            f.efficiency = [[1.; 3]; 2];
            f.contact = [false; 3];
            f.delivery = [0.; 2];
            f.bombard = [false; 2];
            f.naval = [0.; 2];
            f.landing = [false; 2];
            for k in 0..2 {
                let i = w.sides[k];
                let base = &self.forces.towns[i];
                if f.aims[k].is_empty() {
                    let goal = if !base.aim.is_empty() {
                        base.aim.as_str()
                    } else if w.cause.contains("resource") || w.cause.contains("ore") {
                        "Resources"
                    } else if w.cause.contains("trade") || w.cause.contains("feud") {
                        "Reparations"
                    } else if w.cause.contains("faith") || w.cause.contains("ideolog") {
                        "Regime change"
                    } else if k == 1 && self.cities[i].claim <= self.year {
                        "Buffer zone"
                    } else {
                        "Annex"
                    };
                    f.aims[k] = goal.into();
                }
                f.graves[k] = base.graves;
                f.fort[k] = self.living.places[i].fort;
                f.guns[k] = base.guns;
                f.depots[k] = base.depot;
            }
            // A signed settlement stops gunfire and patrols before casualties
            // are computed. Ownership changes in campaigns() below.
            let stand_down = f.offer.as_ref().is_some_and(|o| o.accepted);
            if let Some(j) = route.as_ref().filter(|_| !blocked && !stand_down) {
                self.advance_front(&w, &mut f, j);
                self.naval_combat(&w, &mut f, j);
                self.field_supplies(&w, &mut f, j);
            } else {
                for i in w.sides {
                    for id in i * 4..i * 4 + 4 {
                        if let Some(u) =
                            self.forces.units.get_mut(&id).filter(|u| {
                                !matches!(u.order.as_str(), "Guard" | "Escort" | "Return")
                            })
                        {
                            u.order = if stand_down { "Return" } else { "Stranded" }.into();
                            u.ready = false;
                        }
                    }
                }
            }
            self.forces.fronts.insert(w.sides, f);
        }
        self.intercept_shipping();
    }
    fn advance_reserves(&mut self, fighting: &[bool]) {
        let y = self.year;
        for (i, &war) in fighting.iter().enumerate() {
            let c = &self.cities[i];
            if c.n == 0 {
                continue;
            }
            if self.in_buffer(i) {
                for id in 4 * i..4 * i + 4 {
                    self.forces.units.remove(&id);
                }
                continue;
            }
            let base = &mut self.forces.towns[i];
            // Civilian steel and food set real limits on the army's budget.
            if base.depot > 0 || war {
                let p = &mut self.living.places[i];
                let demand = (c.n as f64).sqrt();
                let space = (0.05 + 0.10 * base.depot as f64) * demand;
                let load = (space - base.stock).max(0.).min(p.reserve[0] * 0.08);
                p.reserve[0] -= load;
                base.stock = base.stock * 0.99 + load;
            }
            if war || (y + i as u64) % 13 == 0 && c.n > 2000 {
                let ship = c.tech.contains(&3) && self.has_port(i);
                let guns = c.tech.contains(&14);
                let upgrades = if self.forces.towns[i].depot == 0 {
                    Some("Depot")
                } else if ship && self.forces.towns[i].port == 0 {
                    Some("Shipyard")
                } else if self.forces.towns[i].arsenal == 0 {
                    Some("Arsenal")
                } else if guns && self.forces.towns[i].guns == 0 {
                    Some("Battery")
                } else {
                    None
                };
                if let Some(cmd) =
                    upgrades.filter(|_| self.realms.balance(self.cities[i].nation) > 6.)
                {
                    let _ = self.force_command(i, i, cmd);
                }
                if ship
                    && self.forces.towns[i].port > 0
                    && !self.forces.units.contains_key(&(i * 4 + 3))
                    && self.forces.towns[i].ready <= y
                {
                    let _ = self.force_command(i, i, "Launch");
                }
                if !war
                    && !self.forces.units.contains_key(&(i * 4))
                    && self.realms.balance(self.cities[i].nation) > 10.
                {
                    let _ = self.force_command(i, i, "Muster");
                }
            }
        }
        for id in self.forces.units.keys().copied().collect::<Vec<_>>() {
            let unit = &self.forces.units[&id];
            let i = unit.home;
            let target = unit.target;
            let navy = unit.lane == 3;
            if fighting[i] && !matches!(unit.order.as_str(), "Escort" | "Guard" | "Return") {
                continue;
            }
            let a = &self.cities[i];
            let b = &self.cities[target];
            let valid = b.n > 0
                && !self.in_buffer(target)
                && match unit.order.as_str() {
                    "Guard" => {
                        !fighting[i]
                            && (a.nation == b.nation || self.diplomacy.allied(a.nation, b.nation))
                            && self
                                .invasion(i, target)
                                .is_some_and(|j| j.path == unit.path)
                    }
                    "Escort" => {
                        self.routes.iter().any(|r| {
                            pair(i, target) == pair(r.a, r.b)
                                && matches!(r.status.as_str(), "Trade" | "Free trade" | "Alliance")
                        }) && self
                            .journey(i, target)
                            .is_some_and(|j| j.sea && j.path == unit.path)
                    }
                    _ => false,
                };
            let u = self.forces.units.get_mut(&id).unwrap();
            let speed = if navy {
                560.
            } else {
                180. + a.era() as f64 * 12.
            };
            if valid {
                let goal = if navy {
                    sea_position(&u.path, &self.tiles, 0.5)
                } else {
                    1.
                };
                u.advance(goal, speed * (0.45 + 0.55 * u.supply));
                let cost = (u.troops as f64).sqrt() * 0.01;
                let food = &mut self.living.places[i].reserve[0];
                let received = (*food).min(cost);
                *food -= received;
                u.supply = (0.7 * u.supply + 0.3 * received / cost.max(0.001)).min(1.);
                u.morale = (0.85 * u.morale + 0.15 * u.supply).clamp(0.1, 1.);
            } else {
                u.homeward(speed);
                if navy {
                    self.forces.towns[i].escort = false;
                }
                if u.ready {
                    u.supply = 1.;
                    u.morale = (u.morale + 0.1).min(1.);
                    if !navy {
                        let nominal = Formation::new(i, u.lane, a, y).troops;
                        u.troops = nominal.min(u.troops + (nominal / 8).max(1));
                    } else {
                        u.troops = u.troops.min(a.n / 10);
                    }
                }
            }
        }
    }
    fn advance_front(&mut self, w: &Campaign, f: &mut Front, j: &Journey) {
        let counterattack = self.can_counterattack(w, j);
        let shore = j
            .path
            .iter()
            .rposition(|&v| self.tiles[v].h <= 0.)
            .map_or(0., |index| {
                ((index + 1) as f64 / j.path.len().saturating_sub(1).max(1) as f64).min(1.)
            });
        f.limit = 32 + (j.cost as u64 / 200).min(18) + if j.mountains { 6 } else { 0 };
        f.sea = j.sea;
        f.contact = [true; 3];
        for k in 0..2 {
            let i = w.sides[k];
            let enemy = w.sides[1 - k];
            self.muster(i, false);
            let mut route = j.clone();
            if k == 1 {
                route.path.reverse()
            }
            let c = &self.cities[i];
            let p = &self.living.places[i];
            let base = &self.forces.towns[i];
            let order = if !base.doctrine.is_empty() {
                base.doctrine.as_str()
            } else if p.order == "Fortify" || f.fatigue[k] > 0.64 {
                "Dig in"
            } else if base.guns > 0 && (self.year + i as u64) % 3 == 0 {
                "Bombard"
            } else if j.sea && k == 0 {
                "Landing"
            } else if j.sea {
                "Interdict"
            } else {
                "Maneuver"
            };
            f.orders[k] = order.into();
            let step = 185. + c.era().min(24) as f64 * 19. + base.depot as f64 * 24.;
            let speed = step * (1. - 0.45 * p.severity) * (0.7 + 0.3 * p.infrastructure);
            if let Some(u) = self.forces.units.get_mut(&(i * 4 + 3)) {
                if j.sea && !matches!(u.order.as_str(), "Escort" | "Return") {
                    u.deploy(
                        enemy,
                        &route,
                        if order == "Interdict" {
                            "Raid"
                        } else {
                            "Screen"
                        },
                        self.year,
                    );
                    let pos = sea_position(&u.path, &self.tiles, 0.5);
                    u.advance(pos, speed * 2.7);
                    if u.ready {
                        f.naval[k] =
                            (u.ships as f64).sqrt() * u.morale * (1. + 0.11 * base.port as f64);
                    }
                } else if !j.sea && u.order != "Escort" {
                    u.homeward(speed * 2.7)
                }
            }
            for l in 0..3 {
                let u = self.forces.units.get_mut(&(i * 4 + l)).unwrap();
                if u.order == "Return" || u.order == "Guard" {
                    f.contact[l] = false;
                    continue;
                }
                u.deploy(enemy, &route, "Advance", self.year);
                u.troops = w.forces[k][l];
                let goal = if k == 0 {
                    w.fronts[l]
                } else {
                    1. - w.fronts[l]
                };
                let dist = if k == 1 && !counterattack {
                    0.
                } else if j.sea && l > 0 {
                    if k == 0 {
                        goal.max(shore)
                    } else {
                        goal.min(1. - shore)
                    }
                } else {
                    goal
                };
                let terrain = if l == 2 && j.mountains {
                    0.67
                } else if l == 1 && j.river {
                    0.82
                } else {
                    1.
                };
                let lane = match (p.order.as_str(), l) {
                    ("Flank", 0) | ("Right flank", 2) | ("Reinforce center", 1) => 1.26,
                    _ => 1.,
                };
                u.advance(dist, speed * terrain * lane * (0.55 + u.supply * 0.45));
                if !u.ready && u.troops > 0 {
                    f.contact[l] = false;
                }
                if u.ready {
                    u.order = if order == "Dig in" {
                        "Entrench"
                    } else {
                        "Hold front"
                    }
                    .into();
                }
                if u.ready && order == "Dig in" {
                    f.trenches[k][l] = (f.trenches[k][l] + 0.22).min(1.);
                } else {
                    f.trenches[k][l] *= if u.ready { 0.84 } else { 0.52 };
                }
                f.efficiency[k][l] = (0.77 + u.morale * 0.31)
                    * (1. + 0.35 * f.trenches[k][l] + 0.048 * base.arsenal as f64)
                    * (1. - f.fatigue[k] * 0.24);
            }
        }
        let mut raids = vec![];
        for k in 0..2 {
            let i = w.sides[k];
            let supplies = &mut self.living.places[i].reserve[5];
            let rounds = 0.15 * self.forces.towns[i].guns as f64;
            if f.contact.iter().any(|&c| c)
                && f.orders[k] == "Bombard"
                && rounds > 0.
                && *supplies >= rounds
            {
                *supplies -= rounds;
                f.bombard[k] = true;
                let enemy = w.sides[1 - k];
                self.living.places[enemy].fort *= 0.93;
                self.cities[enemy].damage = (self.cities[enemy].damage + 0.012).min(1.);
                for l in 0..3 {
                    if f.contact[l] {
                        f.trenches[1 - k][l] *= 0.63;
                        f.efficiency[k][l] *= 1.18 + rounds * 0.22;
                    }
                }
                if self.year % 3 == 0 {
                    raids.push((i, enemy));
                }
            }
            f.landing[k] =
                j.sea && f.naval[k] > f.naval[1 - k] && f.orders[k] == "Landing" && f.contact[0];
            if f.landing[k] {
                f.efficiency[k][0] *= 1.32;
                f.efficiency[k][1] *= 1.12;
            }
        }
        for (i, enemy) in raids {
            self.action_log(
                w.sides,
                self.cities[enemy].tile,
                "Bombardment",
                format!(
                    "The batteries at {} shelled the defenses of {}",
                    self.cities[i].name, self.cities[enemy].name
                ),
            );
        }
    }
    fn naval_combat(&mut self, w: &Campaign, f: &mut Front, j: &Journey) {
        if !j.sea || f.naval.contains(&0.) {
            return;
        }
        let strength = f.naval;
        let mut sunk = [0; 2];
        let mut deaths = [0; 2];
        let mut tile = 0;
        for k in 0..2 {
            let i = w.sides[k];
            let id = i * 4 + 3;
            let u = self.forces.units.get_mut(&id).unwrap();
            tile = u.tile;
            let exposure = (strength[1 - k] / strength[k].max(0.01)).min(2.);
            let hit = (exposure * 0.48 + 0.14).min(0.91);
            if rand(&mut self.rng) < hit {
                sunk[k] = (1 + (u.ships as f64 * 0.14 * exposure) as u32).min(u.ships);
                deaths[k] = (u.troops * sunk[k] as u64 / u.ships.max(1) as u64)
                    .min(self.cities[i].n.saturating_sub(1));
                u.ships -= sunk[k];
                u.troops -= deaths[k];
                u.morale *= 0.87;
                self.cities[i].n -= deaths[k];
                self.cities[i].losses += deaths[k];
                self.forces.towns[i].graves += deaths[k];
                if u.ships == 0 {
                    self.forces.units.remove(&id);
                    self.forces.towns[i].ready = self.year + 4;
                    f.naval[k] = 0.;
                    f.landing[k] = false;
                }
            }
        }
        if sunk != [0, 0] {
            self.action_log(
                w.sides,
                tile,
                "Naval battle",
                format!(
                    "{} and {} fought at sea. {} and {} ships sank respectively. {} crew lost",
                    self.cities[w.sides[0]].name,
                    self.cities[w.sides[1]].name,
                    sunk[0],
                    sunk[1],
                    deaths[0] + deaths[1]
                ),
            );
        }
    }

    fn field_supplies(&mut self, w: &Campaign, f: &mut Front, j: &Journey) {
        let mut incidents = vec![];
        for k in 0..2 {
            let home = w.sides[k];
            let target = w.sides[1 - k];
            let c = &self.cities[home];
            let need = (w.forces[k].iter().sum::<u64>() as f64).sqrt() * 0.085;
            let base = &mut self.forces.towns[home];
            let lane = home * 4 + 1;
            let goal = self.forces.units[&lane].progress;
            let path = if k == 0 {
                j.path.clone()
            } else {
                j.path.iter().rev().copied().collect()
            };
            let screen = f.naval[k] > 0.;
            let enemy = f.naval[1 - k];
            let mut delivered = 0.;
            let mut returned = 0.;
            self.forces.convoys.retain_mut(|q|{
                if q.home!=home{return true}
                // Return stranded stores when a crossing closes; never deliver
                // them on a new route without first taking that journey.
                if q.path!=path{ returned+=q.amount;return false }
                let before=q.progress;
                q.progress=(q.progress+q.speed).min(1.);
                q.tile=at(&q.path,q.progress);
                if q.sea && enemy>0. {
                    let fleet=&self.forces.units[&(target*4+3)];
                    if let Some(ix)=q.path.iter().position(|&t|t==fleet.tile){
                        let at=ix as f64 / q.path.len().saturating_sub(1).max(1) as f64;
                        if before<at && at<=q.progress {
                            let loss=if screen {0.18}else if fleet.order=="Raid" {0.76}else{0.46};
                            incidents.push((fleet.tile,format!("A patrol from {} intercepted {:.2} food bound for the {} front",self.cities[target].name,q.amount*loss,c.name)));
                            q.amount*=1.-loss;
                        }
                    }
                }
                if q.progress>=goal {delivered+=q.amount;false}else{true}
            });
            base.stock += returned;
            if goal < 0.001 {
                let load = base.stock.min(need);
                base.stock -= load;
                delivered += load;
            } else if c.embargo <= self.year && base.stock > 0. && need > 0. {
                let amount = base.stock.min(need);
                base.stock -= amount;
                let speed = (360. + base.depot as f64 * 110. + c.era().min(25) as f64 * 21.)
                    / j.cost.max(1) as f64;
                self.forces.convoys.push(Convoy {
                    home,
                    target,
                    path,
                    amount,
                    progress: 0.,
                    speed,
                    sea: j.sea,
                    started: w.started,
                    escort: screen,
                    tile: c.tile,
                });
            }
            f.delivery[k] = delivered;
            let budget = self.realms.spend(c.nation, 0.012 + need * 0.025);
            let strain = (delivered / need.max(0.001)).min(1.);
            let paid = if budget { 1. } else { 0.88 };
            let pressure = (enemy - f.naval[k]).clamp(0., 3.) * 0.075;
            f.supply[k] = (0.68 + 0.36 * strain + 0.04 * base.depot as f64 - pressure) * paid;
            let carried = (self.year - w.started) < 2;
            if carried {
                f.supply[k] = f.supply[k].max(0.86);
            }
            let reserves = self
                .forces
                .units
                .values()
                .filter(|u| u.order == "Guard" && u.target == home && u.ready)
                .map(|u| u.troops as f64 * u.supply * u.morale)
                .sum::<f64>();
            let support = (reserves / (1. + w.forces[k].iter().sum::<u64>() as f64)).min(0.42);
            for l in 0..3 {
                let u = self.forces.units.get_mut(&(home * 4 + l)).unwrap();
                u.supply = (0.38 * u.supply
                    + 0.62 * f.supply[k] * if k == 0 { j.military } else { 1. })
                .clamp(0., 1.2);
                u.morale = (0.85 * u.morale
                    + 0.15 * (u.supply * 0.75 + self.living.places[home].trust * 0.32))
                    .clamp(0.1, 1.);
                f.efficiency[k][l] *= 1. + support;
            }
            let attrition = w.losses[k] as f64 / (c.n as f64 + 1.);
            f.fatigue[k] = (f.fatigue[k]
                + 0.016
                + 0.012 * (1. - strain)
                + 0.06 * attrition.min(1.)
                + 0.025 * c.damage)
                .min(1.);
        }
        for (tile, story) in incidents {
            self.action_log(w.sides, tile, "Interception", story);
        }
    }
    fn intercept_shipping(&mut self) {
        // Only ships physically sharing a sea leg are exposed to a raid.
        let raiders: Vec<_> = self
            .forces
            .units
            .values()
            .filter(|u| u.order == "Raid" && u.ready && u.ships > 0)
            .map(|u| (u.home, u.target, u.tile))
            .collect();
        if raiders.is_empty() {
            return;
        }
        let mut reported = vec![];
        for n in 0..self.systems.freight.len() {
            let ship = &self.systems.freight[n];
            if !ship.sea || ship.raid || ship.due > self.year {
                continue;
            }
            let a = ship.a;
            let b = ship.b;
            for &(home, target, tile) in &raiders {
                let enemy = self.cities[target].nation;
                if ![a, b].iter().any(|&i| self.cities[i].nation == enemy) {
                    continue;
                }
                if !self.journey(a, b).is_some_and(|j| j.path.contains(&tile)) {
                    continue;
                }
                let escorted = [a, b].iter().any(|&id| {
                    self.forces.units.get(&(id * 4 + 3)).is_some_and(|u| {
                        u.order == "Escort" && u.ready && pair(id, u.target) == pair(a, b)
                    })
                });
                if rand(&mut self.rng) < if escorted { 0.84 } else { 0.12 } {
                    if escorted {
                        reported.push((
                            [home, target],
                            tile,
                            format!(
                                "Escorts protected the convoy between {} and {}",
                                self.cities[a].name, self.cities[b].name
                            ),
                        ));
                    }
                    break;
                }
                let shipment = &mut self.systems.freight[n];
                let mut total = 0.;
                for (k, v) in shipment.cargo.iter_mut().enumerate() {
                    let prize = *v * if escorted { 0.12 } else { 0.42 };
                    *v -= prize;
                    total += prize.abs();
                    self.living.places[home].reserve[k] += prize.abs();
                }
                shipment.raid = true;
                if total > 0. {
                    reported.push((
                        [home, target],
                        tile,
                        format!(
                            "Warships from {} seized {:.2} goods on the {}–{} route",
                            self.cities[home].name, total, self.cities[a].name, self.cities[b].name
                        ),
                    ));
                }
                break;
            }
        }
        for (sides, tile, story) in reported {
            self.action_log(sides, tile, "Interception", story)
        }
    }
    pub(crate) fn operations(&self, w: &Campaign) -> Option<&Front> {
        self.forces
            .fronts
            .get(&w.sides)
            .filter(|f| f.started == w.started && f.year == self.year)
    }
    pub(crate) fn can_counterattack(&self, w: &Campaign, j: &Journey) -> bool {
        let [a, b] = w.sides.map(|i| &self.cities[i]);
        can_invade(b, j)
            && j.path
                .iter()
                .all(|&v| self.military_access(b.nation, a.nation, v))
    }
    pub(crate) fn army_report(&self, w: &Campaign) -> Value {
        let Some(f) = self.operations(w) else {
            return Value::Null;
        };
        let units = w
            .sides
            .iter()
            .flat_map(|&i| (i * 4..i * 4 + 4).filter_map(|id| self.forces.units.get(&id)))
            .collect::<Vec<_>>();
        let mut report = json!(f);
        report["units"] = json!(units);
        report["convoys"] = json!(self
            .forces
            .convoys
            .iter()
            .filter(|c| w.sides.contains(&c.home))
            .collect::<Vec<_>>());
        report["actions"] = json!(self
            .forces
            .battles
            .iter()
            .filter(|a| a.year == self.year && a.sides == w.sides)
            .collect::<Vec<_>>());
        report
    }
    pub(crate) fn record_dead(&mut self, w: &Campaign, casualties: [[u64; 3]; 2]) {
        for k in 0..2 {
            let i = w.sides[k];
            let Some(b) = self.forces.towns.get_mut(i) else {
                continue;
            };
            b.graves += casualties[k].iter().sum::<u64>();
            if let Some(f) = self.forces.fronts.get_mut(&w.sides) {
                f.graves[k] = b.graves;
            }
            for l in 0..3 {
                if let Some(u) = self.forces.units.get_mut(&(i * 4 + l)) {
                    u.troops = w.forces[k][l];
                    u.morale = (u.morale
                        - 0.3 * casualties[k][l] as f64 / (1 + u.troops + casualties[k][l]) as f64)
                        .max(0.1);
                }
            }
        }
    }
    pub(crate) fn settlement(
        &mut self,
        w: &Campaign,
        score: f64,
        routed: [bool; 2],
    ) -> Option<Settlement> {
        let age = self.year - w.started;
        let mut winner = if routed[0] {
            1
        } else if routed[1] || score >= 0.5 {
            0
        } else {
            1
        };
        let mut expired = age >= 42;
        let mut goal = "Annex".to_string();
        if let Some(f) = self.operations(w) {
            if let Some(o) = &f.offer {
                let side = (o.from == w.sides[1]) as usize;
                let favors = if side == 0 { 1. - score } else { score };
                let due = self.year >= o.year + 2;
                let cession = o.terms == "Cession";
                let valid = !cession || self.capital_of(self.cities[o.from].nation) != Some(o.from);
                if valid
                    && (o.accepted
                        || due && (cession || f.fatigue[1 - side] > 0.23 || favors < 0.58))
                {
                    return Some(Settlement {
                        winner: 1 - side,
                        victory: o.terms != "Buffer zone",
                        kind: o.terms.clone(),
                        negotiated: true,
                    });
                }
                if due || !valid {
                    self.forces.fronts.get_mut(&w.sides).unwrap().offer = None;
                }
            }
            let f = &self.forces.fronts[&w.sides];
            expired = age >= f.limit.max(30) || f.fatigue.iter().all(|v| *v >= 0.96);
            if !expired && !f.contact.iter().any(|&reached| reached) {
                return None;
            }
            if !routed.contains(&true)
                && f.fatigue[0].max(f.fatigue[1]) >= 1.
                && (f.fatigue[0] - f.fatigue[1]).abs() > 0.22
            {
                winner = (f.fatigue[0] > f.fatigue[1]) as usize;
                expired = true;
            }
            goal = f.aims[winner].clone();
        }
        if !expired && !routed.contains(&true) && (0.14..=0.86).contains(&score) {
            return None;
        }
        let gain = if winner == 0 { score } else { 1. - score };
        let victory = !routed[winner] && (gain > 0.68 || routed[1 - winner]);
        Some(Settlement {
            winner,
            victory,
            kind: if victory { goal } else { "Buffer zone".into() },
            negotiated: false,
        })
    }
    pub(crate) fn peace_outcome(
        &mut self,
        w: &Campaign,
        nations: Pair,
        result: &Settlement,
        annexed: bool,
    ) -> String {
        let winner = result.winner;
        let sides = [w.sides[winner], w.sides[1 - winner]];
        let [i, j] = sides;
        let [a, b] = [nations[winner], nations[1 - winner]];
        let [name, other] = [a, b].map(country_name);
        let y = self.year;
        let mut due = 0.;
        let mut until = y + 10;
        let mut kind = result.kind.clone();
        let story = if annexed {
            self.forces.occupations.retain(|o| o.city != j);
            if a != j {
                self.forces.occupations.push(Occupation {
                    city: j,
                    owner: a,
                    former: b,
                    since: y,
                    garrison: 0,
                    control: 0.28,
                });
            }
            if result.negotiated {
                format!("{other} ceded {} to {name}", self.cities[j].name)
            } else {
                format!("{name} defeated {other}")
            }
        } else if result.victory && kind == "Regime change" {
            let seat = self.capital_of(b).unwrap_or(j);
            let charter = if self.living.places[seat].regime == "Republic" {
                "Crown"
            } else {
                "Republic"
            };
            let _ = self.realm_command(seat, seat, charter);
            let p = &mut self.living.places[seat];
            p.leader.term = y;
            p.trust *= 0.75;
            format!("{name} forced a new {} government in {other}", p.regime)
        } else if result.victory && kind == "Resources" {
            let mut total = 0.;
            for k in [0, 1, 2, 5] {
                let seized = self.living.places[j].reserve[k] * 0.2;
                self.living.places[j].reserve[k] -= seized;
                self.living.places[i].reserve[k] += seized;
                total += seized;
            }
            let minerals = self.corridors.transfer_stock(j, i, 0.15);
            format!("{other} surrendered {total:.1} basic goods and {minerals:.1} strategic minerals to {name}")
        } else if result.victory && kind == "Reparations" {
            due = (self.realms.balance(b) * 0.32 + self.cities[j].wealth * 0.02).clamp(0.5, 500.);
            format!("{other} owes {name} {due:.1} in reparations over ten years")
        } else {
            kind = "Buffer zone".into();
            until = y + 25;
            for id in sides {
                self.living.places[id].fort *= 0.35;
                self.cities[id].peace = until;
                for n in id * 4..id * 4 + 4 {
                    self.forces.units.remove(&n);
                }
            }
            format!("{name} and {other} agreed to a demilitarized frontier until year {until}")
        };
        if let Some(f) = self.forces.fronts.get_mut(&w.sides) {
            f.outcome = story.clone();
        }
        self.forces.terms.push(Terms {
            sides,
            nations: [a, b],
            year: y,
            until,
            kind,
            paid: 0.,
            due,
            negotiated: result.negotiated,
        });
        self.forces.convoys.retain(|q| !sides.contains(&q.home));
        for id in sides {
            for k in id * 4..id * 4 + 4 {
                if annexed && id == j {
                    self.forces.units.remove(&k);
                } else if let Some(u) = self
                    .forces
                    .units
                    .get_mut(&k)
                    .filter(|u| u.order != "Escort")
                {
                    u.order = "Return".into();
                }
            }
        }
        story
    }
    fn enforce_terms(&mut self) {
        let y = self.year;
        for t in &mut self.forces.terms {
            if t.due <= t.paid || y > t.until {
                continue;
            }
            let [recipient, payer] = t.nations;
            let installment = (t.due - t.paid)
                .min(t.due / 10.)
                .min(self.realms.balance(payer));
            if installment > 0. && self.realms.spend(payer, installment) {
                self.realms.tax(recipient, installment);
                t.paid += installment;
            }
        }
        self.forces.terms.retain(|t| y < t.until + 8);
        self.forces.occupations.retain_mut(|o| {
            let c = &self.cities[o.city];
            if c.n == 0 || c.nation != o.owner || y - o.since > 40 {
                return false;
            }
            let p = &mut self.living.places[o.city];
            let r = &mut self.politics.courts[o.city].resistance;
            o.garrison = c.n / 45;
            if self
                .realms
                .spend(o.owner, (o.garrison as f64).sqrt() * 0.006)
            {
                *r *= 0.962;
                p.trust = (p.trust + 0.012).min(1.);
            } else {
                p.grievance = (p.grievance + 0.018).min(1.);
                o.garrison /= 2;
            }
            o.control = 1. - *r;
            *r > 0.025
        });
    }
}

fn sea_position(path: &[usize], tiles: &[crate::world::Tile], goal: f64) -> f64 {
    let n = path.len().saturating_sub(1).max(1);
    path.iter()
        .enumerate()
        .filter(|(_, v)| tiles[**v].h <= 0.)
        .min_by_key(|(k, _)| k.abs_diff((n as f64 * goal).round() as usize))
        .map_or(0., |(k, _)| k as f64 / n as f64)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn towns(sea: bool) -> Sim {
        let mut s = Sim::new(721);
        let a = s.cities[0].tile;
        let m = s.tiles[a].near[0];
        let b = s.tiles[m]
            .near
            .iter()
            .copied()
            .find(|&n| n != a && !s.tiles[a].near.contains(&n))
            .unwrap();
        s.cities[1].tile = b;
        for (k, id) in [a, m, b].into_iter().enumerate() {
            let angle = (k as f64 - 1.) * 0.056;
            s.tiles[id].p = [angle.cos(), 0., angle.sin()];
            s.tiles[id].h = if sea && id == m { -400. } else { 110. };
            s.tiles[id].river = false;
        }
        s.tiles[a].near = vec![m];
        s.tiles[m].near = vec![a, b];
        s.tiles[b].near = vec![m];
        for i in 0..2 {
            s.cities[i].n = 9000;
            s.cities[i].tech.extend([3, 14]);
            s.realms.tax(i, 45.);
            s.living.places[i].reserve = [100.; 6];
        }
        s.revision += 1;
        s.prepare_corridors();
        s
    }
    fn war(s: &mut Sim) {
        s.wars.push(Campaign::new(
            0,
            1,
            &s.cities[0],
            &s.cities[1],
            "a disputed frontier",
            0,
            &mut s.events,
        ));
    }
    fn year(s: &mut Sim) {
        s.year += 1;
        s.forces_year();
        s.campaigns();
    }

    #[test]
    fn columns_need_time_and_batteries_need_supplies() {
        let mut s = towns(false);
        assert!(s.force_command(0, 0, "Battery").is_err());
        s.force_command(0, 0, "Arsenal").unwrap();
        s.force_command(0, 0, "Battery").unwrap();
        s.force_command(0, 0, "Bombard").unwrap();
        s.force_command(1, 1, "Dig in").unwrap();
        war(&mut s);
        year(&mut s);
        let w = &s.wars[0];
        assert_eq!(w.losses, [0, 0]);
        assert_eq!(w.fronts, [0.5; 3]);
        assert!(!s.forces.convoys.is_empty());
        assert!(s.forces.units[&1].progress > 0. && s.forces.units[&1].progress < 0.5);
        let mut db = crate::db::Db::open(":memory:");
        db.save(&mut s);
        let mut loaded = db.load(721);
        assert_eq!(s.forces_report(), loaded.forces_report());
        for _ in 0..3 {
            year(&mut s);
            year(&mut loaded);
        }
        assert_eq!(s.forces_report(), loaded.forces_report());
        let f = s.operations(&s.wars[0]).unwrap();
        assert!(f.bombard[0] && f.trenches[1][1] > 0.);
        assert!(f.delivery[0] > 0.);
        assert_eq!(s.forces.towns[1].graves, s.wars[0].losses[1]);
        assert!(s.forces.towns[1].graves > 0);
        s.living.places[0].reserve[5] = 0.;
        year(&mut s);
        assert!(!s.operations(&s.wars[0]).unwrap().bombard[0]);
    }
    #[test]
    fn payments_transfer_once_and_buffer_expires() {
        let mut s = towns(false);
        war(&mut s);
        year(&mut s);
        s.force_command(0, 0, "Offer payments").unwrap();
        assert!(s.force_command(0, 0, "Accept terms").is_err());
        s.force_command(1, 1, "Accept terms").unwrap();
        year(&mut s);
        assert!(s.wars.is_empty() && s.cities[0].nation == 0);
        assert_eq!(s.forces.terms[0].paid, 0.);
        let a = s.realms.balance(0);
        let b = s.realms.balance(1);
        year(&mut s);
        s.forces_year();
        let paid = s.forces.terms[0].paid;
        assert!(paid > 0.);
        assert!((a - s.realms.balance(0) - paid).abs() < 1e-8);
        assert!((s.realms.balance(1) - b - paid).abs() < 1e-8);
        let mut s = towns(false);
        war(&mut s);
        year(&mut s);
        s.force_command(0, 0, "Offer buffer").unwrap();
        s.force_command(1, 1, "Accept terms").unwrap();
        year(&mut s);
        assert!(s.demilitarized(1, 0));
        assert!(s.force_command(0, 0, "Muster").is_err());
        s.year += 25;
        assert!(!s.demilitarized(0, 1));
    }
    #[test]
    fn guards_march_and_return_without_duplicating_residents() {
        let mut s = towns(false);
        s.cities[1].nation = 0;
        s.prepare_corridors();
        let n = s.population();
        s.force_command(0, 0, "Muster").unwrap();
        s.force_command(0, 1, "Guard right").unwrap();
        year(&mut s);
        assert!(s.forces.units[&2].progress > 0.);
        assert_eq!(s.forces.units[&0].progress, 0.);
        s.force_command(0, 0, "Recall").unwrap();
        for _ in 0..3 {
            year(&mut s);
        }
        assert_eq!(s.forces.units[&2].target, 0);
        assert_eq!(s.population(), n);
    }
    #[test]
    fn escorts_can_protect_cargo_and_captured_stores_are_not_duplicated() {
        let mut s = towns(true);
        let crossing = s.tiles[s.cities[0].tile].near[0];
        s.cities[2].tile = s.cities[0].tile;
        s.muster(0, true);
        s.muster(1, true);
        let raider = s.forces.units.get_mut(&3).unwrap();
        raider.order = "Raid".into();
        raider.target = 1;
        raider.tile = crossing;
        let escort = s.forces.units.get_mut(&7).unwrap();
        escort.order = "Escort".into();
        escort.target = 2;
        s.systems.freight.push(crate::systems::Shipment {
            a: 1,
            b: 2,
            sea: true,
            sent: 0,
            due: 1,
            cargo: [10., -3., 0., 0., 0., 0.],
            pact: false,
            raid: false,
        });
        s.year = 1;
        s.rng = 1;
        s.intercept_shipping();
        assert_eq!(s.systems.freight[0].cargo[0], 10.);
        s.forces.units.remove(&7);
        s.rng = 1;
        s.intercept_shipping();
        s.intercept_shipping();
        assert!(s.systems.freight[0].raid);
        assert!(
            (s.living.places[0].reserve[0] + s.systems.freight[0].cargo[0] - 110.).abs() < 1e-8
        );
        assert!(
            (s.living.places[0].reserve[1] - s.systems.freight[0].cargo[1] - 103.).abs() < 1e-8
        );
    }
    #[test]
    fn navies_meet_at_sea_and_casualties_are_counted_once() {
        let mut s = towns(true);
        assert!(s.force_command(0, 0, "Shipyard").is_err());
        for i in 0..2 {
            s.corridor_command(i, i, "Build port").unwrap();
            s.force_command(i, i, "Shipyard").unwrap();
            s.force_command(i, i, "Launch").unwrap();
        }
        let n = s.population();
        war(&mut s);
        for _ in 0..8 {
            year(&mut s);
            if let Some(action) = s.forces.battles.iter().find(|e| e.kind == "Naval battle") {
                assert!(s.tiles[action.tile].h <= 0.);
                assert_eq!(
                    n - s.population(),
                    s.forces.towns.iter().map(|b| b.graves).sum::<u64>()
                );
                return;
            }
        }
        panic!("Opposing fleets did not engage");
    }
}
