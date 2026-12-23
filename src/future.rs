use crate::{
    living::Society,
    sim::*,
    world::{rand, Tile},
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const TRACKS: [&str; 5] = ["Ecology", "Industry", "Intelligence", "Energy", "Space"];
const PROGRAMS: [[&str; 4]; 5] = [
    [
        "Seed banks",
        "Precision irrigation",
        "Cultured protein",
        "Closed biospheres",
    ],
    [
        "Standard parts",
        "Assembly lines",
        "Recycling plants",
        "Molecular fabrication",
    ],
    [
        "Logic engines",
        "Machine vision",
        "Adaptive robots",
        "Autonomous laboratories",
    ],
    [
        "Water mills",
        "Regional grids",
        "Grid storage",
        "Compact fusion",
    ],
    [
        "Star charts",
        "Flight control",
        "Reusable launchers",
        "Deep space freighters",
    ],
];
const GATES: [[usize; 4]; 5] = [
    [12, 19, 30, 35],
    [14, 18, 20, 33],
    [13, 24, 28, 29],
    [12, 20, 24, 31],
    [13, 23, 27, 34],
];
const DEST: [&str; 4] = ["Low orbit", "Moon", "Mars", "Asteroid belt"];

pub fn discipline(k: usize) -> usize {
    match k {
        19 | 30 | 35 => 0,
        14 | 18 | 21 | 33 => 1,
        13 | 22 | 24 | 28 | 29 => 2,
        20 | 25 | 26 | 31 => 3,
        16 | 23 | 27 | 32 | 34 => 4,
        _ => 5,
    }
}
#[derive(Default, Clone, Serialize, Deserialize)]
pub struct Post {
    pub people: u64,
    pub founded: u64,
    pub lost: u64,
    pub food: f64,
    pub parts: f64,
    pub health: f64,
    pub returned: f64,
    pub aid: f64,
    pub output: f64,
    pub demand: f64,
    pub isolated: bool,
    pub capacity: u64,
    pub losses: u64,
}
#[derive(Default, Clone, Serialize, Deserialize)]
pub struct Flight {
    pub target: usize,
    pub sent: u64,
    pub due: u64,
    pub crew: u64,
    pub food: f64,
    pub parts: f64,
}
#[derive(Default, Clone, Serialize, Deserialize)]
pub struct Lab {
    pub focus: usize,
    pub signature: Option<usize>,
    pub levels: [usize; 5],
    pub effort: [f64; 5],
    pub priority_until: u64,
    pub sharing: i8,
    pub sharing_until: u64,
    pub retrain_until: u64,
    pub relief_until: u64,
    pub automation: f64,
    pub disruption: f64,
    pub retrained: u64,
    pub scrap: f64,
    pub allocated: f64,
    pub drive: f64,
    pub ai: bool,
    pub started: bool,
    pub powered: bool,
    pub hangar: f64,
    pub posts: [Post; 4],
    pub flights: Vec<Flight>,
    pub discoveries: u64,
    pub last_exchange: Option<(u64, usize, usize)>,
    pub last_launch: u64,
}
impl Lab {
    pub fn specialty(&self, k: usize, factor: f64) -> f64 {
        if self.signature == Some(k) {
            factor
        } else {
            0.
        }
    }
    pub fn research_factor(&self) -> f64 {
        1. + self.drive * 0.08 + if self.ai { 0.26 } else { 0. } + self.specialty(2, 0.18)
    }
    pub fn openness(&self, c: &City, y: u64) -> f64 {
        if self.sharing_until > y {
            if self.sharing > 0 {
                1.
            } else {
                0.
            }
        } else {
            1. - c.secrecy
        }
    }
    pub fn direct(&mut self, cmd: &str, y: u64) -> Result<(), String> {
        match cmd {
            "Open science" | "Seal research" => {
                self.sharing = if cmd == "Open science" { 1 } else { -1 };
                self.sharing_until = y + 101
            }
            "Local priorities" => {
                self.priority_until = 0;
                self.sharing_until = 0
            }
            "Retrain workers" => self.retrain_until = y + 51,
            "Resupply" => {
                if !self.posts.iter().any(|p| p.people > 0) {
                    return Err("No inhabited outposts".into());
                }
                self.relief_until = y + 21
            }
            _ => {
                self.focus = TRACKS
                    .iter()
                    .position(|&name| Some(name) == cmd.strip_prefix("Research "))
                    .ok_or("Unknown program")?;
                self.priority_until = y + 101
            }
        }
        Ok(())
    }
    fn choose(&self, c: &City, p: &Society, t: &Tile) -> usize {
        // A place can pursue a field before its next engineering milestone is unlocked.
        let traits = p.leader.traits;
        let scores = [
            0.9 * (1.2 - c.food).max(0.) + traits[3] + if t.habitat() == 1 { 0.58 } else { 0. },
            t.ore * 0.54 + traits[5] + c.damage + if t.habitat() == 2 { 0.45 } else { 0. },
            traits[0] + 0.45 * c.district.education + 0.35 * p.drill,
            traits[2] + 0.55 * (1. - p.infrastructure) + 0.38 * t.rain,
            traits[1]
                + if t.habitat() == 0 { 0.54 } else { 0. }
                + if c.tech.contains(&27) { 0.52 } else { 0. },
        ];
        let score = |&k: &usize| {
            scores[k]
                + if self.levels[k] < 4 && c.tech.contains(&GATES[k][self.levels[k]]) {
                    0.62
                } else {
                    0.
                }
                - if self.levels[k] == 4 { 1.5 } else { 0. }
        };
        (0..5).max_by(|a, b| score(a).total_cmp(&score(b))).unwrap()
    }
    fn work(&mut self, c: &mut City, p: &mut Society, t: &Tile, y: u64, events: &mut Vec<Event>) {
        if y >= self.priority_until
            && (y % 12 == c.tile as u64 % 12 || p.leader.since + 1 == y || y == self.priority_until)
        {
            self.focus = self.choose(c, p, t);
        }
        if c.tech.contains(&18) && !self.started {
            self.started = true;
            record(
                events,
                y,
                c,
                "Industrial revolution",
                format!(
                    "Steam power transformed the workshops of {} under {}",
                    c.name, p.leader.name
                ),
            )
        }
        self.drive = (0.3
            + c.district.education * 0.46
            + if p.work[0] > 0 { 0.46 } else { 0. }
            + 0.22 * c.trade)
            * (1. - c.damage * 0.75);
        if c.tech.contains(&12) {
            for k in 0..5 {
                let level = self.levels[k];
                if level == 4 || !c.tech.contains(&GATES[k][level]) {
                    continue;
                }
                let cost = [58., 88., 132., 192.][level];
                self.effort[k] += (if self.focus == k { 1. } else { 0.045 })
                    * self.drive
                    * (if self.ai { 1.38 } else { 1. })
                    / cost;
                if self.effort[k] >= 1. {
                    self.effort[k] = 0.;
                    self.levels[k] += 1;
                    self.discoveries += 1;
                    if level == 2 && self.signature.is_none() {
                        self.signature = Some(k);
                        record(
                            events,
                            y,
                            c,
                            "Specialization",
                            format!(
                                "{} founded a permanent school of {} after developing {}",
                                p.leader.name, TRACKS[k], PROGRAMS[k][level]
                            ),
                        )
                    }
                    let msg = format!(
                        "{} completed {} in {} under {}",
                        c.name, PROGRAMS[k][level], TRACKS[k], p.leader.name
                    );
                    if level == 3 {
                        p.leader.memories.push(format!("Year {y} · {msg}"))
                    }
                    record(events, y, c, "Research", msg)
                }
            }
        }
        self.ai = c.tech.contains(&29) && p.work[0] > 0 && p.infrastructure > 0.32;
        let old = self.automation;
        let target = if c.tech.contains(&33) {
            0.77
        } else if c.tech.contains(&28) {
            0.48
        } else if self.started {
            0.18
        } else {
            0.
        };
        let capability = (target
            + if target > 0. {
                self.levels[2] as f64 * 0.04
            } else {
                0.
            })
            * p.infrastructure
            * (1. - c.damage);
        let maintenance = 0.006 * (c.n as f64).sqrt() * old * (1. - self.specialty(3, 0.45));
        self.powered = capability > 0. && c.wealth >= maintenance;
        if self.powered {
            c.wealth -= maintenance;
        }
        self.automation =
            (old * 0.90 + if self.powered { 0.1 * capability } else { 0. }).clamp(0., 1.);
        let retrain =
            (0.02 + 0.08 * c.district.education + if y < self.retrain_until { 0.18 } else { 0. })
                .min(1.);
        self.retrained = (c.district.employed[2] as f64 * self.disruption * retrain).round() as u64;
        self.disruption =
            (self.disruption * (1. - retrain) + (self.automation - old).max(0.)).min(1.);
        if old < 0.3
            && self.automation >= 0.3
            && !p
                .leader
                .memories
                .iter()
                .any(|v| v.ends_with("robotic production"))
        {
            p.leader
                .memories
                .push(format!("Year {y} · Expanded robotic production"));
            record(
                events,
                y,
                c,
                "Automation",
                format!(
                    "Robots now assist 30% of industrial tasks in {}. Training demand rose",
                    c.name
                ),
            );
        }
    }
    pub fn allocate(&mut self, c: &City, p: &mut Society) {
        // A small ring-fenced stock lets launch sites accumulate material across years.
        self.allocated = 0.;
        if c.tech.contains(&27) && p.work[6] > 0 {
            let allot = (p.reserve[5] * 0.07)
                .min((18. - self.hangar).max(0.))
                .min(2.);
            p.reserve[5] -= allot;
            p.consumed[5] += allot;
            self.hangar += allot;
            self.allocated = allot;
        }
    }
}
impl Sim {
    pub fn prepare_labs(&mut self) {
        while self.labs.len() < self.cities.len() {
            let i = self.labs.len();
            let c = &self.cities[i];
            let mut lab = Lab::default();
            lab.focus = lab.choose(c, &self.living.places[i], &self.tiles[c.tile]);
            self.labs.push(lab)
        }
    }
    pub fn research(&mut self) {
        let y = self.year;
        for (i, c) in self.cities.iter_mut().enumerate() {
            if c.n == 0 {
                continue;
            }
            self.labs[i].work(
                c,
                &mut self.living.places[i],
                &self.tiles[c.tile],
                y,
                &mut self.events,
            )
        }
        if y % 10 != 0 {
            return;
        }
        for r in &self.routes {
            if !matches!(r.status.as_str(), "Trade" | "Free trade" | "Alliance") {
                continue;
            }
            for (a, b) in [(r.a, r.b), (r.b, r.a)] {
                if self.cities[a].n == 0 || self.cities[b].n == 0 {
                    continue;
                }
                let k = self.labs[a].focus;
                let level = self.labs[b].levels[k];
                if self.labs[a].levels[k] <= level
                    || !self.cities[b].tech.contains(&GATES[k][level])
                {
                    continue;
                }
                if rand(&mut self.rng) < self.labs[a].openness(&self.cities[a], y) * 0.34 {
                    let dest = &mut self.labs[b];
                    dest.effort[k] = (dest.effort[k] + 0.12).min(1.);
                    dest.last_exchange = Some((y, a, k));
                }
            }
        }
    }
    pub fn research_report(&self, i: usize) -> Value {
        let l = &self.labs[i];
        let c = &self.cities[i];
        let paths:Vec<_>=(0..5).map(|k|{
      let level=l.levels[k];
      let gate=if !c.tech.contains(&12){Some(&12)}else{GATES[k].get(level)};
      json!({"name":TRACKS[k],"projects":PROGRAMS[k],"needs":gate.filter(|g|!c.tech.contains(g)).map(|&g|invention(g))})
   }).collect();
        json!({"program":l,"paths":paths,"openness":l.openness(c,self.year),"boost":l.research_factor(),"city":i,"launch":l.launch_status(c,&self.living.places[i],self.year)})
    }
}

impl Lab {
    fn launch_status(&self, c: &City, p: &Society, y: u64) -> &'static str {
        if c.n == 0 {
            "Home settlement lost"
        } else if !c.tech.contains(&27) {
            "Requires Spaceflight"
        } else if p.work[6] == 0 {
            "No launch crews"
        } else if c.embargo > y {
            "Blockaded"
        } else if c.damage > 0.45 {
            "Launch site damaged"
        } else if self.hangar < 1. {
            "Accumulating steel"
        } else if c.wealth < 2. {
            "Awaiting funds"
        } else {
            "Operational"
        }
    }
    fn arrivals(&mut self, y: u64, c: &City, events: &mut Vec<Event>) {
        self.flights.retain(|f| {
            if f.due > y {
                return true;
            }
            let d = f.target;
            let post = &mut self.posts[d];
            if f.crew > 0 && post.people == 0 {
                *post = Post {
                    founded: y,
                    health: 1.,
                    capacity: [420, 900, 2400, 660][d],
                    ..Default::default()
                };
                record(
                    events,
                    y,
                    c,
                    if d < 2 { "Colony" } else { "Planetfall" },
                    format!("{} settlers from {} reached {}", f.crew, c.name, DEST[d]),
                );
            }
            if f.crew > 0 || post.people > 0 {
                post.people += f.crew;
                post.food += f.food;
                post.parts += f.parts;
            }
            false
        });
    }
    fn colonies(
        &mut self,
        y: u64,
        c: &mut City,
        p: &mut Society,
        events: &mut Vec<Event>,
        charters: &[crate::colonial::Charter],
    ) {
        let space_bonus = self.specialty(4, 0.028);
        let connected = c.n > 0 && c.embargo <= y && c.damage <= 0.45 && p.work[6] > 0;
        for (d, post) in self.posts.iter_mut().enumerate() {
            if post.people == 0 {
                continue;
            }
            let connected = connected && !charters[d].closed(y);
            let age = y - post.founded;
            let maturity = (age as f64 / 45.).min(1.);
            let demand = (post.people as f64).sqrt() * 0.095;
            let local = ([0.46, 0.44, 0.56, 0.36][d]
                + maturity * 0.31
                + 0.055 * self.levels[0] as f64
                + if c.tech.contains(&35) { 0.20 } else { 0. })
                * post.health;
            let parts = ([0.035, 0.16, 0.11, 0.36][d] + 0.018 * self.levels[1] as f64)
                * post.health
                * demand;
            post.output = demand * local;
            post.demand = demand;
            post.food = (post.food + post.output).min(demand * 16.);
            post.parts = (post.parts + parts).min(demand * 12.);
            let wear = demand * (0.12 - 0.012 * self.levels[3] as f64 - space_bonus);
            let ration = (post.food / demand).min(1.);
            post.food = (post.food - demand).max(0.);
            let repair = (post.parts / wear).min(1.);
            post.parts = (post.parts - wear).max(0.);
            post.health =
                (post.health + 0.028 * repair - 0.088 * (1. - repair) - 0.04 * (1. - ration))
                    .clamp(0.1, 1.);
            if age > 0 && (y + c.tile as u64 + 31 * d as u64) % 137 == 0 {
                post.health = (post.health - 0.18).max(0.1);
                post.food *= 0.68;
                record(
                    events,
                    y,
                    c,
                    "Space weather",
                    format!(
                        "A solar storm damaged the {} settlement of {}",
                        DEST[d], c.name
                    ),
                );
            }
            let deaths = (((1. - ration) * 0.13 + (1. - post.health) * 0.045) * post.people as f64)
                .ceil() as u64;
            let births = if ration > 0.93 && post.health > 0.75 && post.people < post.capacity {
                ((post.people as f64 * 0.024).ceil() as u64).min(post.capacity - post.people)
            } else {
                0
            };
            post.people = post.people.saturating_sub(deaths) + births;
            post.losses += deaths;
            post.returned = 0.;
            post.aid = 0.;
            if post.people < 6 {
                post.losses += post.people;
                post.people = 0;
                post.lost = y;
                record(
                    events,
                    y,
                    c,
                    "Colony lost",
                    format!(
                        "The {} settlement of {} failed after {age} years",
                        DEST[d], c.name
                    ),
                );
                continue;
            }
            if post.isolated == connected {
                post.isolated = !connected;
                record(
                    events,
                    y,
                    c,
                    "Supply line",
                    format!(
                        "{} {} contact with {}",
                        DEST[d],
                        if connected { "restored" } else { "lost" },
                        c.name
                    ),
                );
            }
            if !connected {
                continue;
            }
            if d > 0 && post.parts > 4. * demand {
                let metal = (post.parts - 4. * demand).min(demand * 0.75) * charters[d].tariff();
                post.parts -= metal;
                post.returned = metal;
                p.reserve[5] += metal;
                p.imports[5] += metal;
                c.wealth += metal * 0.35
            }
            let urgent = self.relief_until > y;
            let in_transit = self.flights.iter().any(|f| f.target == d);
            if !in_transit && (post.food < demand * 6. || post.parts < demand || urgent) {
                let limit = if urgent { 0.25 } else { 0.06 };
                let food = (demand * 9. - post.food).max(0.).min(p.reserve[0] * limit);
                let stock = (demand * 2. - post.parts)
                    .max(0.)
                    .min(self.hangar * if urgent { 0.35 } else { 0.1 });
                if food + stock > 0.05 && c.wealth >= 0.18 {
                    c.wealth -= 0.18;
                    p.reserve[0] -= food;
                    p.exports[0] += food;
                    self.hangar -= stock;
                    post.aid = food;
                    self.flights.push(Flight {
                        target: d,
                        sent: y,
                        due: y + if d >= 2 { 2 } else { 1 },
                        crew: 0,
                        food,
                        parts: stock,
                    })
                }
            }
        }
        p.colonies = self.posts.iter().filter(|post| post.people > 0).count() as u64;
    }
    fn launch(&mut self, y: u64, c: &mut City, p: &mut Society, events: &mut Vec<Event>) {
        if self.launch_status(c, p, y) != "Operational" || y < self.last_launch + 8 {
            return;
        }
        let mut destination = None;
        if c.tech.contains(&32) && p.orbit > 0 && c.n > 2048 {
            for d in 0..4 {
                if self.posts[d].people > 0
                    || self.flights.iter().any(|f| f.target == d)
                    || self.posts[d].lost > 0 && y < self.posts[d].lost + 40
                {
                    continue;
                }
                if d > 0 && (self.posts[d - 1].people < 70 || self.posts[d - 1].health < 0.65) {
                    continue;
                }
                if d >= 2 && (!c.tech.contains(&34) || p.probes == 0) {
                    continue;
                }
                if d == 3 && (self.levels[4] < 4 || !c.tech.contains(&33)) {
                    continue;
                }
                destination = Some(d);
                break;
            }
        }
        if let Some(d) = destination {
            let cost = (4. + d as f64) * (1. - self.levels[4] as f64 * 0.08);
            if c.wealth < cost || self.hangar < cost || p.reserve[0] < 9. {
                return;
            }
            let crew = [64, 88, 124, 76][d];
            c.n -= crew;
            c.wealth -= cost;
            self.hangar -= cost;
            p.reserve[0] -= 9.;
            p.exports[0] += 9.;
            let due = y + [1, 2, 4, 6][d];
            self.flights.push(Flight {
                target: d,
                sent: y,
                due,
                crew,
                food: 9.,
                parts: cost * 0.55,
            });
            let msg = format!(
                "{} sent {crew} settlers to {}. Arrival expected in year {due}",
                c.name, DEST[d]
            );
            p.leader.memories.push(format!("Year {y} · {msg}"));
            record(events, y, c, "Launch", msg);
        } else {
            c.wealth -= 2.;
            self.hangar -= 1.;
            p.orbit += 1;
            p.intel = 1.;
            if p.orbit == 1 {
                record(
                    events,
                    y,
                    c,
                    "Spaceflight",
                    format!("{} placed its first satellite in orbit", c.name),
                )
            }
            if c.tech.contains(&34) {
                p.probes += 1;
                if p.probes == 1 {
                    record(
                        events,
                        y,
                        c,
                        "Expedition",
                        format!("A probe from {} surveyed the outer system", c.name),
                    )
                }
            }
        }
        self.last_launch = y
    }
}
impl Sim {
    pub fn space_year(&mut self) {
        for (i, lab) in self.labs.iter_mut().enumerate() {
            let c = &mut self.cities[i];
            let p = &mut self.living.places[i];
            lab.scrap = (p.consumed[5] - lab.allocated)
                .max(0.)
                .min((c.n as f64).sqrt() * 0.12);
            if lab.flights.is_empty() && p.colonies == 0 && !c.tech.contains(&27) {
                continue;
            }
            if !lab.flights.is_empty() {
                let charters = self.colonial.register(i, lab);
                lab.flights
                    .retain(|f| f.crew > 0 || !charters[f.target].closed(self.year));
            }
            lab.arrivals(self.year, c, &mut self.events);
            lab.colonies(
                self.year,
                c,
                p,
                &mut self.events,
                self.colonial.register(i, lab),
            );
            lab.launch(self.year, c, p, &mut self.events);
        }
        self.colonial_year();
    }
    pub fn offworld(&self) -> u64 {
        self.labs
            .iter()
            .map(|l| {
                l.posts.iter().map(|p| p.people).sum::<u64>()
                    + l.flights.iter().map(|f| f.crew).sum::<u64>()
            })
            .sum()
    }
    pub fn space_report(&self) -> Value {
        let mut settlements = vec![];
        let mut flights = vec![];
        for (i, l) in self.labs.iter().enumerate() {
            for (d, p) in l.posts.iter().enumerate() {
                if p.founded > 0 {
                    settlements.push(json!([
                        i,
                        d,
                        p.people,
                        p.founded,
                        p.lost,
                        (p.health * 100.).round(),
                        (p.food * 100.).round(),
                        (p.parts * 100.).round(),
                        (p.output * 100.).round(),
                        (p.demand * 100.).round(),
                        (p.returned * 100.).round(),
                        p.isolated,
                        p.capacity,
                        p.losses
                    ]));
                }
            }
            for f in &l.flights {
                flights.push(json!([
                    i,
                    f.target,
                    f.sent,
                    f.due,
                    f.crew,
                    (f.food * 100.).round(),
                    (f.parts * 100.).round()
                ]));
            }
        }
        json!({"settlements":settlements,"flights":flights,"people":self.offworld(),"destinations":DEST})
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;
    fn mature() -> Sim {
        let mut s = Sim::new(721);
        let c = &mut s.cities[0];
        c.n = 20000;
        c.tech.extend(0..36);
        c.wealth = 500.;
        c.develop(&s.tiles[c.tile], true);
        let p = &mut s.living.places[0];
        p.work[0] = 8;
        p.work[6] = 5;
        p.orbit = 1;
        p.probes = 1;
        p.reserve = [500.; 6];
        let l = &mut s.labs[0];
        l.hangar = 18.;
        l.levels = [4; 5];
        s.reconcile(false);
        s.year = 40;
        s
    }
    #[test]
    fn boarding_arrival_and_checkpoint() {
        let mut s = mature();
        let pop = s.population();
        let n = s.cities[0].n;
        s.space_year();
        assert_eq!(s.labs[0].flights[0].crew, 64);
        assert_eq!(s.cities[0].n, n - 64);
        assert_eq!(s.population(), pop);
        assert_eq!(s.living.places[0].exports[0], 9.);
        s.reconcile(false);
        let mut db = Db::open(":memory:");
        db.save(&mut s);
        let mut restored = db.load(912);
        assert_eq!(restored.space_report(), s.space_report());
        for v in [&mut s, &mut restored] {
            v.year += 1;
            v.labs[0].arrivals(v.year, &v.cities[0], &mut v.events);
            assert_eq!(v.labs[0].posts[0].people, 64);
            assert_eq!(v.offworld(), 64);
            assert_eq!(v.population(), pop);
            assert!(v.labs[0].flights.is_empty());
            assert_eq!(v.labs[0].posts[0].food, 9.);
        }
        for _ in 0..80 {
            s.tick();
            restored.tick();
        }
        assert_eq!(s.space_report(), restored.space_report());
        assert_eq!(
            bincode::serialize(&s.labs).unwrap(),
            bincode::serialize(&restored.labs).unwrap()
        );
    }
    #[test]
    fn colonies_expand_ship_metal_and_fail_without_supplies() {
        let mut s = mature();
        for year in 40..142 {
            s.year = year;
            s.labs[0].hangar = 18.;
            s.space_year();
        }
        assert!(s.labs[0].posts.iter().all(|p| p.people > 0));
        assert!(s.living.places[0].imports[5] > 0.);
        s.cities[0].embargo = 1000;
        s.labs[0].levels = [0; 5];
        s.cities[0].tech.remove(&35);
        for year in 142..440 {
            s.year = year;
            s.space_year()
        }
        assert!(s.labs[0].posts[0].lost > 0);
        assert!(s.events.iter().any(|e| e.kind == "Colony lost"));
        assert!(s.labs[0].flights.is_empty());
    }
    #[test]
    fn directed_projects_diverge_and_secrecy_blocks_exchange() {
        let mut s = mature();
        let t = s.cities[0].tile;
        s.labs[0].levels = [0; 5];
        s.cities[1].tech.extend(0..36);
        s.act("Research Industry", t).unwrap();
        s.act("Seal research", t).unwrap();
        s.act("Research Ecology", s.cities[1].tile).unwrap();
        s.routes.push(Route {
            a: 0,
            b: 1,
            status: "Trade".into(),
            sea: false,
            value: 0.8,
            flows: [0.; 5],
        });
        s.labs[0].effort[1] = 0.999;
        s.labs[1].effort[0] = 0.999;
        for y in 41..100 {
            s.year = y;
            s.research()
        }
        assert_eq!(s.labs[0].levels[1], 1);
        assert_eq!(s.labs[1].levels[0], 1);
        assert!(s.labs[1].last_exchange.is_none());
        assert!(s.labs[0].automation > 0.3 && s.labs[0].ai);
        assert!(s.labs[0].disruption > 0.);
        s.act("Open science", t).unwrap();
        assert_eq!(s.labs[0].openness(&s.cities[0], s.year), 1.);
        s.act("Local priorities", t).unwrap();
        assert_eq!(
            s.labs[0].openness(&s.cities[0], s.year),
            1. - s.cities[0].secrecy
        );
    }
    #[test]
    fn space_and_recycling_balance_the_ledger() {
        let mut s = mature();
        for _ in 0..40 {
            s.tick();
            let town = &s.systems.towns[0];
            let p = &s.living.places[0];
            for k in 0..6 {
                let balance = town.previous[k] + p.made[k] + p.imports[k]
                    - p.exports[k]
                    - p.consumed[k]
                    - town.discarded[k]
                    - p.reserve[k];
                assert!(balance.abs() < 1e-7, "{k} {balance}");
            }
            assert!(s.labs[0].hangar >= 0.);
        }
    }
}
