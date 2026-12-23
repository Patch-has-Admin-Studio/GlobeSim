//! Off-world political identities outlive changes of government on Earth.
//! An address is 4 * home index + destination. A lost settlement loses its
//! treaties too, so a later expedition cannot inherit old wars or cargo.
use crate::{
    future::{Lab, Post},
    sim::*,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
const DEST: [&str; 4] = ["Orbital", "Lunar", "Martian", "Belt"];
const LOCAL: [&str; 4] = [
    "Habitat assembly",
    "Miners' guild",
    "Free republic",
    "Fleet council",
];

#[derive(Default, Serialize, Deserialize)]
pub struct Colonial {
    slots: Vec<Charter>,
    federation_count: u64,
}
#[derive(Clone, Default, Serialize, Deserialize)]
pub(crate) struct Charter {
    founded: u64,
    loyalty: f64,
    defense: f64,
    identity: f64,
    tax: f64,
    policy_until: u64,
    independent: u64,
    rebellion: u64,
    blockade: u64,
    ally: Option<usize>,
    enemy: Option<usize>,
    partner: Option<usize>,
    federation: Option<u64>,
    food: f64,
    parts: f64,
    piracy: f64,
    losses: u64,
    truce: u64,
    war_end: u64,
}
impl Charter {
    fn new(founded: u64) -> Self {
        Self {
            founded,
            loyalty: 0.78,
            defense: 0.15,
            tax: 0.23,
            ..Default::default()
        }
    }
    pub(crate) fn closed(&self, y: u64) -> bool {
        self.blockade > y || self.rebellion > 0 || self.independent > 0
    }
    pub(crate) fn tariff(&self) -> f64 {
        self.tax
    }
    fn federal_partner(&self, b: &Charter) -> bool {
        self.federation.is_some() && self.federation == b.federation
    }
    fn government(&self, d: usize) -> &'static str {
        if self.rebellion != 0 {
            "Revolutionary council"
        } else if self.federation.is_some() {
            "Federal assembly"
        } else if self.independent > 0 {
            LOCAL[d]
        } else if self.identity > 0.48 {
            "Home rule"
        } else {
            "Earth governor"
        }
    }
}
fn post(l: &[Lab], a: usize) -> &Post {
    &l[a / 4].posts[a % 4]
}
fn post_mut(l: &mut [Lab], a: usize) -> &mut Post {
    &mut l[a / 4].posts[a % 4]
}
fn chance(y: u64, id: usize, salt: u64) -> f64 {
    // Separate deterministic streams keep political rolls independent of
    // iteration order and preserve the random sequence for early history.
    let mut x = (y ^ ((id as u64) << 32) ^ salt).wrapping_mul(0x9e3779b97f4a7c15);
    x = (x ^ (x >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94d049bb133111eb);
    ((x ^ (x >> 31)) >> 11) as f64 / 9007199254740992.
}
fn label(c: &[City], a: usize) -> String {
    format!("{} {}", c[a / 4].name, DEST[a % 4])
}
fn event(
    log: &mut Vec<Event>,
    c: &[City],
    y: u64,
    a: usize,
    b: Option<usize>,
    kind: &str,
    msg: String,
) {
    record(log, y, &c[a / 4], kind, msg.clone());
    if let Some(b) = b.filter(|&b| b / 4 != a / 4) {
        record(log, y, &c[b / 4], kind, msg)
    }
}
#[derive(Clone, Copy)]
enum Link {
    Ally,
    Trade,
    War,
}
impl Colonial {
    fn unlink(&mut self, a: usize, k: Link) {
        let get = |s: &Charter| match k {
            Link::Ally => s.ally,
            Link::Trade => s.partner,
            Link::War => s.enemy,
        };
        if let Some(b) = get(&self.slots[a]) {
            for i in [a, b] {
                let x = &mut self.slots[i];
                match k {
                    Link::Ally => x.ally = None,
                    Link::Trade => {
                        x.partner = None;
                        x.food = 0.;
                        x.parts = 0.
                    }
                    Link::War => {
                        x.enemy = None;
                        x.war_end = 0
                    }
                }
            }
        }
    }
    pub(crate) fn register(&mut self, i: usize, lab: &Lab) -> &[Charter] {
        if self.slots.len() < 4 * i + 4 {
            self.slots.resize(4 * i + 4, Charter::default())
        }
        for (d, p) in lab.posts.iter().enumerate() {
            let a = i * 4 + d;
            if self.slots[a].founded != p.founded && p.people > 0 {
                self.retire(a);
                self.slots[a] = Charter::new(p.founded);
            }
        }
        &self.slots[4 * i..4 * i + 4]
    }
    fn retire(&mut self, a: usize) {
        for k in [Link::Ally, Link::War, Link::Trade] {
            self.unlink(a, k)
        }
        self.slots[a] = Charter::default();
    }
    fn organize(&mut self, labs: &[Lab]) -> Vec<usize> {
        let mut active = vec![];
        for (i, l) in labs.iter().enumerate() {
            if l.posts.iter().all(|p| p.people == 0) && self.slots.len() <= 4 * i {
                continue;
            }
            self.register(i, l);
            for (d, p) in l.posts.iter().enumerate() {
                let a = i * 4 + d;
                if p.people > 0 {
                    active.push(a)
                } else if self.slots[a].founded > 0 {
                    self.retire(a)
                }
            }
        }
        active
    }
    fn independence(&mut self, a: usize, y: u64) {
        let x = &mut self.slots[a];
        x.independent = y.max(1);
        x.tax = 0.;
        x.rebellion = 0;
        x.identity = 1.;
    }
    fn bilateral(
        &mut self,
        y: u64,
        a: usize,
        b: usize,
        cmd: &str,
    ) -> Result<(&'static str, &'static str), String> {
        let (x, z) = (&self.slots[a], &self.slots[b]);
        let peaceful = x.enemy.is_none() && z.enemy.is_none();
        match cmd {
            "Alliance" => {
                if !peaceful || x.ally.is_some() || z.ally.is_some() {
                    return Err("Both posts need peace and an open alliance seat".into());
                }
                self.slots[a].ally = Some(b);
                self.slots[b].ally = Some(a);
                Ok(("Colonial alliance", "signed a defense compact with"))
            }
            "Betray" => {
                if x.ally != Some(b) {
                    return Err("Select the current ally".into());
                }
                self.unlink(a, Link::Ally);
                if self.slots[a].partner == Some(b) {
                    self.unlink(a, Link::Trade)
                }
                self.slots[b].loyalty = (self.slots[b].loyalty - 0.15).max(0.);
                Ok(("Betrayal", "abandoned its defense pact with"))
            }
            "Federate" => {
                if !peaceful || x.independent == 0 || z.independent == 0 || x.federal_partner(z) {
                    return Err(
                        "Choose peaceful independent posts in different jurisdictions".into(),
                    );
                }
                let id = x.federation.or(z.federation).unwrap_or_else(|| {
                    self.federation_count += 1;
                    self.federation_count
                });
                if let Some(old) = z.federation.filter(|&v| v != id) {
                    for x in &mut self.slots {
                        if x.federation == Some(old) {
                            x.federation = Some(id)
                        }
                    }
                    for i in 0..self.slots.len() {
                        if self.slots[i].federation == Some(id)
                            && self.slots[i]
                                .enemy
                                .is_some_and(|e| self.slots[e].federation == Some(id))
                        {
                            self.unlink(i, Link::War)
                        }
                    }
                }
                self.slots[a].federation = Some(id);
                self.slots[b].federation = Some(id);
                Ok(("Federation", "established a common government with"))
            }
            "Trade" => {
                if x.enemy == Some(b) || x.blockade > y || z.blockade > y || x.partner == Some(b) {
                    return Err("Choose a new unblocked partner outside the conflict".into());
                }
                self.unlink(a, Link::Trade);
                self.unlink(b, Link::Trade);
                self.slots[a].partner = Some(b);
                self.slots[b].partner = Some(a);
                Ok(("Space trade", "opened a freight exchange with"))
            }
            "War" => {
                if !peaceful || x.ally == Some(b) || x.federal_partner(z) {
                    return Err("Choose two non-allied posts at peace".into());
                }
                if x.partner == Some(b) {
                    self.unlink(a, Link::Trade)
                }
                self.slots[a].enemy = Some(b);
                self.slots[b].enemy = Some(a);
                self.slots[a].war_end = y + 8;
                self.slots[b].war_end = y + 8;
                Ok(("Space war", "mobilized its fleet against"))
            }
            _ => Err("Unknown colonial pact".into()),
        }
    }
}

impl Sim {
    fn valid_post(&self, a: usize) -> bool {
        a / 4 < self.labs.len() && post(&self.labs, a).people > 0
    }
    fn barred(&self, a: usize, b: usize) -> bool {
        let s = &self.colonial.slots;
        s[a].independent == 0
            && s[b].independent == 0
            && self.cities[a / 4].nation != self.cities[b / 4].nation
            && self
                .diplomacy
                .sanctioned(self.cities[a / 4].nation, self.cities[b / 4].nation)
    }
    fn colonial_pact(&mut self, a: usize, b: usize, cmd: &str) -> Result<(), String> {
        if cmd == "Trade" && self.barred(a, b) {
            return Err("Founder sanctions block this exchange".into());
        }
        let (kind, verb) = self.colonial.bilateral(self.year, a, b, cmd)?;
        event(
            &mut self.events,
            &self.cities,
            self.year,
            a,
            Some(b),
            kind,
            format!(
                "{} {verb} {}",
                label(&self.cities, a),
                label(&self.cities, b)
            ),
        );
        Ok(())
    }
    pub fn colonial_command(&mut self, cmd: &str, a: usize, b: usize) -> Result<(), String> {
        if !self.valid_post(a) {
            return Err("Select a living colony".into());
        }
        let pair = matches!(cmd, "Alliance" | "Betray" | "Federate" | "War" | "Trade");
        if pair && (!self.valid_post(b) || a == b) {
            return Err("Choose a different living colony".into());
        }
        self.colonial.organize(&self.labs);
        let y = self.year;
        let x = &mut self.colonial.slots[a];
        if x.independent > 0 && matches!(cmd, "Autonomy" | "Levy" | "Rebellion" | "Independence") {
            return Err("Already independent".into());
        }
        let name = label(&self.cities, a);
        match cmd {
            "Autonomy" | "Levy" => {
                let home = cmd == "Autonomy";
                x.tax = if home { 0.03 } else { 0.68 };
                x.policy_until = y + 61;
                x.loyalty = (x.loyalty + if home { 0.2 } else { -0.24 }).clamp(0., 1.);
            }
            "Rebellion" => {
                if x.rebellion > 0 {
                    return Err("Already in revolt".into());
                }
                x.rebellion = y + 5;
                x.loyalty = x.loyalty.min(0.18);
                record(
                    &mut self.events,
                    y,
                    &self.cities[a / 4],
                    "Colonial revolt",
                    format!("{name} rose against Earth. Decision in year {}", y + 5),
                );
            }
            "Independence" => {
                self.colonial.independence(a, y);
                record(
                    &mut self.events,
                    y,
                    &self.cities[a / 4],
                    "Independence",
                    format!("{name} gained a peaceful release from Earth"),
                );
            }
            "Ceasefire" => {
                let enemy = x.enemy;
                if x.rebellion > 0 {
                    x.loyalty = 0.56
                }
                x.rebellion = 0;
                x.truce = y + 30;
                x.blockade = 0;
                if let Some(e) = enemy {
                    self.colonial.slots[e].truce = y + 30
                }
                self.colonial.unlink(a, Link::War);
                event(
                    &mut self.events,
                    &self.cities,
                    y,
                    a,
                    enemy,
                    "Orbital peace",
                    format!("{name} declared a ceasefire"),
                );
            }
            "Blockade" => {
                x.blockade = y + 13;
                record(
                    &mut self.events,
                    y,
                    &self.cities[a / 4],
                    "Orbital blockade",
                    format!("{name} was cut off for twelve years"),
                )
            }
            "Defend" => {
                let p = post_mut(&mut self.labs, a);
                if p.parts < 0.5 || x.defense >= 1. {
                    return Err("Requires 0.5 parts and room for defenses".into());
                }
                p.parts -= 0.5;
                x.defense = (x.defense + 0.25).min(1.);
            }
            _ if pair => self.colonial_pact(a, b, cmd)?,
            _ => return Err("Unknown colonial intervention".into()),
        }
        event(
            &mut self.events,
            &self.cities,
            y,
            a,
            pair.then_some(b),
            "Divine Event",
            format!(
                "{cmd} at {name}{}",
                if pair {
                    format!(" with {}", label(&self.cities, b))
                } else {
                    String::new()
                }
            ),
        );
        Ok(())
    }

    pub fn colonial_report(&self) -> Value {
        let mut posts = vec![];
        for (i, l) in self.labs.iter().enumerate() {
            for (d, p) in l.posts.iter().enumerate() {
                if p.people == 0 {
                    continue;
                }
                let id = i * 4 + d;
                let default = Charter::new(p.founded);
                let x = self
                    .colonial
                    .slots
                    .get(id)
                    .filter(|x| x.founded == p.founded)
                    .unwrap_or(&default);
                let culture = if x.identity < 0.28 {
                    self.living.places[i].creed.clone()
                } else {
                    format!(
                        "{} {}",
                        DEST[d],
                        if x.identity > 0.7 {
                            ["Pilots", "Forgers", "Riverwrights", "Navigators"][d]
                        } else {
                            "settlers"
                        }
                    )
                };
                posts.push(json!({"id":id,"loyalty":x.loyalty,"government":x.government(d),"culture":culture,"tax":x.tax,
                "tribute":p.returned,"rebellion":x.rebellion,"independent":x.independent,"blockade":x.blockade,
                "ally":x.ally,"enemy":x.enemy,"partner":x.partner,"federation":x.federation,"food":x.food,"parts":x.parts,
                "piracy":x.piracy,"losses":x.losses,"defense":x.defense}));
            }
        }
        json!({"posts":posts})
    }
    fn orbital_damage(&mut self, a: usize, severity: f64) -> u64 {
        let p = post_mut(&mut self.labs, a);
        let loss = ((p.people as f64 * severity).ceil() as u64).min(p.people.saturating_sub(1));
        p.people -= loss;
        p.losses += loss;
        p.health = (p.health - severity * 0.9).max(0.1);
        self.colonial.slots[a].losses += loss;
        loss
    }
    fn colonial_state(&mut self, a: usize) {
        let y = self.year;
        let p = post(&self.labs, a);
        let c = &self.cities[a / 4];
        let home = &self.living.places[a / 4];
        let d = a % 4;
        let age = y.saturating_sub(p.founded);
        let x = &mut self.colonial.slots[a];
        x.food = 0.;
        x.parts = 0.;
        x.piracy = 0.;
        if x.blockade <= y {
            x.blockade = 0
        }
        x.defense =
            (x.defense * 0.993 + 0.002 * p.health + if x.enemy.is_some() { 0.01 } else { 0. })
                .clamp(0., 1.);
        if x.independent > 0 {
            // Independent councils choose a local specialty in place of Earth's resupply.
            // Production is capped in years of demand, like the founding economy.
            let bonus = p.health * p.demand;
            let p = post_mut(&mut self.labs, a);
            match d {
                0 => x.defense = (x.defense + 0.003).min(1.),
                1 => p.parts = (p.parts + bonus * 0.08).min(12. * p.demand),
                2 => {
                    p.output += bonus * 0.12;
                    p.food = (p.food + bonus * 0.12).min(p.demand * 16.)
                }
                _ => x.defense = (x.defense + 0.002).min(1.),
            }
            return;
        }
        if y >= x.policy_until {
            let greed = home.leader.traits[5];
            x.tax =
                (0.06 + 0.35 * greed + 0.10 * home.graft + if c.wealth < 20. { 0.08 } else { 0. })
                    .clamp(0.05, 0.65);
        }
        let delta = (0.0015 + d as f64 * 0.0008) * (if p.isolated { 2. } else { 1. });
        let old = x.identity;
        x.identity = (x.identity + delta).min(1.);
        if old <= 0.48 && x.identity > 0.48 {
            record(
                &mut self.events,
                y,
                c,
                "Home rule",
                format!("{} established its own assembly", label(&self.cities, a)),
            )
        }
        let target = (1.02 + home.trust * 0.14
            - x.identity * 0.43
            - x.tax * 0.95
            - if p.isolated { 0.34 } else { 0. }
            - (1. - p.health) * 0.40
            + if p.aid > 0. { 0.09 } else { 0. }
            - if x.ally.is_some() { 0.06 } else { 0. })
        .clamp(0., 1.);
        x.loyalty = (x.loyalty + (target - x.loyalty) * 0.035).clamp(0., 1.);
        if c.n == 0 {
            record(
                &mut self.events,
                y,
                c,
                "Independence",
                format!(
                    "{} took sovereignty after its founder fell",
                    label(&self.cities, a)
                ),
            );
            self.colonial.independence(a, y);
            return;
        }
        if x.rebellion == 0
            && x.truce <= y
            && age >= 45
            && x.loyalty < 0.29
            && chance(y, a, 31) < 0.075
        {
            x.rebellion = y + 5;
            record(
                &mut self.events,
                y,
                c,
                "Colonial revolt",
                format!(
                    "{} refused Earth taxes. A revolt will be decided in year {}",
                    label(&self.cities, a),
                    y + 5
                ),
            )
        }
        if x.rebellion != 0 && x.rebellion <= y {
            let ally = x.ally;
            let odds =
                (0.47 + x.defense * 0.37 + d as f64 * 0.06 - x.loyalty * 0.6 - home.drill * 0.14
                    + c.damage * 0.35
                    + if ally.is_some() { 0.22 } else { 0. })
                .clamp(0.08, 0.97);
            let won = chance(y, a, 77) < odds;
            let name = label(&self.cities, a);
            let dead = self.orbital_damage(a, if won { 0.026 } else { 0.075 });
            if won {
                self.colonial.independence(a, y)
            } else {
                let x = &mut self.colonial.slots[a];
                x.loyalty = 0.55;
                x.rebellion = 0;
                x.truce = y + 55;
            }
            event(
                &mut self.events,
                &self.cities,
                y,
                a,
                ally,
                if won { "Independence" } else { "Orbital peace" },
                format!(
                    "{name} {}. {dead} died{}",
                    if won {
                        "won independence"
                    } else {
                        "returned to Earth rule"
                    },
                    ally.map(|b| format!(". Military aid came from {}", label(&self.cities, b)))
                        .unwrap_or_default()
                ),
            )
        }
    }
    fn orbital_war(
        &mut self,
        a: usize,
        b: usize,
        members: &std::collections::BTreeMap<u64, usize>,
    ) {
        let y = self.year;
        let strength = |i: usize| {
            let x = &self.colonial.slots[i];
            let p = post(&self.labs, i);
            let defense = x.defense
                + 0.13
                    * x.federation
                        .and_then(|f| members.get(&f))
                        .copied()
                        .unwrap_or(1)
                        .saturating_sub(1)
                        .min(4) as f64;
            let ally = x
                .ally
                .map_or(0., |j| post(&self.labs, j).people as f64 * 0.20);
            (p.people as f64 + ally).sqrt() * p.health * (0.45 + defense + chance(y, i, 987) * 0.7)
        };
        let (u, v) = (strength(a), strength(b));
        let (win, lose) = if u > v { (a, b) } else { (b, a) };
        self.orbital_damage(win, 0.002);
        self.orbital_damage(lose, 0.012);
        if chance(y, lose, 35) < 0.25 {
            self.colonial.slots[lose].blockade = y + 3
        }
        if self.colonial.slots[a].war_end <= y || post(&self.labs, lose).people < 12 {
            let loot = post(&self.labs, lose).parts * 0.22;
            post_mut(&mut self.labs, lose).parts -= loot;
            post_mut(&mut self.labs, win).parts += loot;
            self.colonial.unlink(a, Link::War);
            for i in [a, b] {
                self.colonial.slots[i].truce = y + 35
            }
            event(
                &mut self.events,
                &self.cities,
                y,
                a,
                Some(b),
                "Orbital peace",
                format!(
                    "{} defeated {} and seized {loot:.2} parts",
                    label(&self.cities, win),
                    label(&self.cities, lose)
                ),
            );
        }
    }
    fn exchange(&mut self, a: usize, b: usize) {
        let y = self.year;
        let (x, z) = (&self.colonial.slots[a], &self.colonial.slots[b]);
        if x.blockade > y || z.blockade > y || self.barred(a, b) {
            return;
        }
        let (u, v) = (post(&self.labs, a), post(&self.labs, b));
        let dose = u.demand.min(v.demand) * if x.federal_partner(z) { 0.65 } else { 0.32 };
        let risk = if x.ally == Some(b) || x.federal_partner(z) {
            0.002
        } else {
            0.009
        };
        let theft = chance(y, a, 45) < risk * (1. - (x.defense + z.defense) * 0.42);
        let mut stolen = 0.;
        for (is_food, h, k) in [(true, u.food, v.food), (false, u.parts, v.parts)] {
            let rate = ((h - k) * 0.2).clamp(-dose, dose);
            let (source, target) = if rate > 0. { (a, b) } else { (b, a) };
            let n = rate.abs();
            let lost = if theft { n * 0.45 } else { 0. };
            self.colonial.slots[source].piracy += lost;
            stolen += lost;
            for (i, qty) in [(source, -n), (target, n - lost)] {
                let p = post_mut(&mut self.labs, i);
                let x = &mut self.colonial.slots[i];
                if is_food {
                    p.food += qty;
                    x.food = qty
                } else {
                    p.parts += qty;
                    x.parts = qty
                }
            }
        }
        if stolen > 0.001 {
            event(
                &mut self.events,
                &self.cities,
                y,
                a,
                Some(b),
                "Piracy",
                format!(
                    "Pirates stole {stolen:.2} cargo between {} and {}",
                    label(&self.cities, a),
                    label(&self.cities, b)
                ),
            )
        }
    }
    pub(crate) fn colonial_year(&mut self) {
        let active = self.colonial.organize(&self.labs);
        if active.is_empty() {
            return;
        }
        let y = self.year;
        let mut members = std::collections::BTreeMap::new();
        for &a in &active {
            self.colonial_state(a);
            if let Some(f) = self.colonial.slots[a].federation {
                *members.entry(f).or_insert(0) += 1;
            }
        }
        for &a in &active {
            let x = &self.colonial.slots[a];
            if x.federation.is_some_and(|f| members.get(&f) == Some(&1)) {
                self.colonial.slots[a].federation = None
            }
            if let Some(b) = self.colonial.slots[a].partner.filter(|&b| b > a) {
                self.exchange(a, b)
            }
            if let Some(b) = self.colonial.slots[a].enemy.filter(|&b| b > a) {
                self.orbital_war(a, b, &members)
            }
        }
        if active.len() < 2 {
            return;
        }
        // Rotating sample of one contact per decade, plus standing allies.
        for (i, &a) in active
            .iter()
            .enumerate()
            .filter(|(_, a)| **a % 10 == (y % 10) as usize)
        {
            let x = &self.colonial.slots[a];
            let b = if let Some(j) = x.ally.filter(|_| chance(y, a, 1) < 0.55) {
                j
            } else {
                active[(i + 1 + (chance(y, a, 2) * (active.len() - 1) as f64) as usize)
                    % active.len()]
            };
            let z = &self.colonial.slots[b];
            if x.enemy.is_some() || z.enemy.is_some() {
                continue;
            }
            let (m, n) = (self.cities[a / 4].nation, self.cities[b / 4].nation);
            let dependent = x.independent == 0 && z.independent == 0;
            let hostile = dependent && m != n && self.diplomacy.hostile(m, n);
            let friendly = dependent && (m == n || self.diplomacy.allied(m, n));
            let mutual = x.ally == Some(b);
            let independence = x.independent > 0 && z.independent > 0;
            let oppressed = x.loyalty < 0.48 && z.loyalty < 0.48;
            let roll = chance(y, a, 3);
            let cmd = if mutual && hostile && roll < 0.09 {
                "Betray"
            } else if independence && mutual && !x.federal_partner(z) && roll < 0.18 {
                "Federate"
            } else if !mutual
                && !friendly
                && !x.federal_partner(z)
                && x.truce <= y
                && z.truce <= y
                && roll < if hostile { 0.16 } else { 0.004 }
            {
                "War"
            } else if x.ally.is_none()
                && z.ally.is_none()
                && !hostile
                && roll < if oppressed || friendly { 0.38 } else { 0.08 }
            {
                "Alliance"
            } else if x.partner.is_none() && z.partner.is_none() && !hostile && roll < 0.58 {
                "Trade"
            } else {
                continue;
            };
            let _ = self.colonial_pact(a, b, cmd);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn setup() -> Sim {
        let mut s = Sim::new(721);
        s.year = 100;
        for i in [0, 1] {
            s.living.places[i].colonies = 4;
            s.living.places[i].work[6] = 8;
            for p in &mut s.labs[i].posts {
                *p = Post {
                    people: 100,
                    capacity: 250,
                    parts: 8.,
                    food: 9.,
                    health: 1.,
                    demand: 1.,
                    founded: 7,
                    ..Default::default()
                };
            }
        }
        s
    }
    #[test]
    fn pact_independence_federal_merger_and_recovery() {
        let mut s = setup();
        assert_eq!(s.colonial_report()["posts"].as_array().unwrap().len(), 8);
        assert!(s.colonial_command("Alliance", 0, usize::MAX).is_err());
        assert!(s.colonial_command("Alliance", 0, 0).is_err());
        assert!(s.colonial_command("Federate", 0, 1).is_err());
        for i in 0..4 {
            s.colonial_command("Independence", i, usize::MAX).unwrap()
        }
        for (a, b) in [(0, 1), (2, 3), (1, 3)] {
            s.colonial_command("Federate", a, b).unwrap()
        }
        assert!(s.colonial_command("War", 0, 3).is_err());
        assert!(s.colonial.slots[..4]
            .iter()
            .all(|x| x.federation == Some(1) && x.tax == 0.));
        s.colonial_command("Alliance", 0, 4).unwrap();
        assert!(s.colonial_command("War", 0, 4).is_err());
        let mut db = crate::db::Db::open(":memory:");
        db.save(&mut s);
        let mut restored = db.load(0);
        assert_eq!(s.colonial_report(), restored.colonial_report());
        restored.colonial_command("Betray", 0, 4).unwrap();
        restored.colonial_command("War", 0, 4).unwrap();
        for year in 101..=108 {
            restored.year = year;
            restored.colonial_year()
        }
        for id in [0, 4] {
            let x = &restored.colonial.slots[id];
            assert!(x.losses > 0 && x.enemy.is_none());
        }
    }
    #[test]
    fn freight_piracy_and_blockade_conserve_goods() {
        let mut s = setup();
        s.labs[0].posts[1].food = 0.;
        s.labs[0].posts[0].parts = 0.;
        s.colonial_command("Trade", 0, 1).unwrap();
        let cargo = |s: &Sim| {
            s.labs[0].posts[..2]
                .iter()
                .map(|p| p.food + p.parts)
                .sum::<f64>()
        };
        let before = cargo(&s);
        s.year = (100..100000).find(|&y| chance(y, 0, 45) < 0.001).unwrap();
        s.exchange(0, 1);
        let taken = s.colonial.slots[0].piracy + s.colonial.slots[1].piracy;
        assert!(taken > 0. && (before - cargo(&s) - taken).abs() < 1e-8);
        assert!(s.labs[0].posts[1].food > 0. && s.labs[0].posts[0].parts > 0.);
        s.colonial_command("Blockade", 1, usize::MAX).unwrap();
        let food = s.labs[0].posts[1].food;
        s.exchange(0, 1);
        assert_eq!(s.labs[0].posts[1].food, food);
        s.labs[0].posts[1].people = 0;
        s.colonial.organize(&s.labs);
        assert_eq!(s.colonial.slots[0].partner, None);
    }
    #[test]
    fn colonial_taxes_and_secession() {
        let mut s = setup();
        s.colonial_command("Autonomy", 1, 0).unwrap();
        s.colonial_command("Levy", 5, 0).unwrap();
        s.space_year();
        assert!(s.labs[1].posts[1].returned > s.labs[0].posts[1].returned);
        assert!(s.colonial.slots[5].loyalty < s.colonial.slots[1].loyalty);
        s.colonial_command("Rebellion", 5, 0).unwrap();
        s.colonial_command("Independence", 1, 0).unwrap();
        for year in 101..=105 {
            s.year = year;
            s.space_year()
        }
        assert_eq!(s.colonial.slots[5].rebellion, 0);
        assert!(s.colonial.slots[5].losses > 0);
        assert_eq!(s.labs[0].posts[1].returned, 0.);
        assert!(s.labs[0].posts[1].isolated);
    }
}
