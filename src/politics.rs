use crate::{
    living::{elect, Society},
    sim::*,
    world::rand,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Default, Serialize, Deserialize)]
pub struct Politics {
    pub courts: Vec<Court>,
    // Profiles go to SQLite at the next checkpoint, never into the growing world blob.
    #[serde(skip)]
    pub retired: Vec<(usize, Value)>,
}
#[derive(Default, Serialize, Deserialize)]
pub struct Court {
    pub generation: u64,
    pub accession: String,
    pub heir: String,
    pub rival: String,
    pub challenger: String,
    pub plot: u64,
    pub reform: f64,
    pub movement: String,
    pub identity: String,
    pub resistance: f64,
    pub feud_with: Option<usize>,
    pub feud_year: u64,
    pub enemy: String,
    pub serial: u64,
}
impl Court {
    fn candidates(&mut self, i: usize, p: &Society, c: &City) {
        let seed = (i * 37 + self.serial as usize * 13 + c.tile) % 16;
        self.heir = [
            "Ada", "Tari", "Miri", "Sila", "Daro", "Vera", "Niko", "Ona", "Asa", "Juna", "Rua",
            "Bela", "Liri", "Sami", "Soren", "Koi",
        ][seed]
            .into();
        self.challenger =
            ["Iria", "Vik", "Ara", "Sola", "Hiro", "Ren", "Ash", "Kiri"][(seed + 3) % 8].into();
        let rival = [
            "Aren", "Neri", "Sorin", "Alin", "Iris", "Torin", "Nuri", "Rao",
        ];
        let first = format!("{}-{}", rival[seed % 8], c.name);
        self.rival = if first == p.leader.house {
            format!("{}-{}", rival[(seed + 1) % 8], c.name)
        } else {
            first
        };
        self.plot = 0;
    }
    pub fn feud(&self, other: usize, y: u64) -> f64 {
        if self.feud_with == Some(other) {
            (1. - y.saturating_sub(self.feud_year) as f64 / 180.).max(0.)
        } else {
            0.
        }
    }
    fn conspire(&mut self, y: u64, c: &City, p: &mut Society, log: &mut Vec<Event>) {
        self.plot = y + 3;
        let msg = format!(
            "{} {} rallied a rival court against {}. A challenge is expected in year {}",
            self.challenger, self.rival, p.leader.name, self.plot
        );
        p.leader.memories.push(format!("Year {y} · {msg}"));
        record(log, y, c, "Conspiracy", msg)
    }
    pub fn intervene(
        &mut self,
        cmd: &str,
        y: u64,
        p: &mut Society,
        c: &City,
        log: &mut Vec<Event>,
    ) -> Result<(), String> {
        match cmd {
            "Rival house" if self.plot == 0 => self.conspire(y, c, p, log),
            "Rival house" => return Err("A challenge is already underway".into()),
            "Expose plot" if self.plot != 0 => {
                self.plot = 0;
                p.graft *= 0.6;
                record(
                    log,
                    y,
                    c,
                    "Trial",
                    format!(
                        "{} exposed the conspiracy of House {}",
                        p.leader.name, self.rival
                    ),
                );
            }
            "Expose plot" => return Err("No active conspiracy".into()),
            "Back reform" => {
                self.reform = (self.reform + 0.36).min(1.);
                p.grievance += 0.08
            }
            "Amnesty" => {
                self.resistance *= 0.25;
                p.grievance *= 0.3;
                self.feud_with = None;
            }
            _ => return Err("Unknown court intervention".into()),
        }
        Ok(())
    }
    pub fn advance(
        &mut self,
        y: u64,
        i: usize,
        c: &mut City,
        p: &mut Society,
        r: &mut u64,
        log: &mut Vec<Event>,
    ) -> bool {
        if self.resistance > 0. {
            if c.nation == i || y.saturating_sub(p.occupied) > 75 {
                self.resistance = 0.
            } else {
                self.resistance = (self.resistance * 0.966 + p.grievance.min(1.) * 0.016
                    - p.trust * 0.009)
                    .clamp(0., 1.);
                c.trade *= 1. - 0.34 * self.resistance;
                p.treasury *= 1. - 0.12 * self.resistance;
                if self.resistance > 0.35 && rand(r) < self.resistance * 0.1 {
                    p.infrastructure *= 0.8;
                    p.grievance += 0.14;
                    record(
                        log,
                        y,
                        c,
                        "Resistance",
                        format!(
                            "Supporters of {} disrupted supply roads under {} rule",
                            self.identity, self.enemy
                        ),
                    )
                }
            }
        }
        // Dissent can become a lasting change of religion and public institutions.
        if self.movement.is_empty()
            && (self.reform > 0. || (c.n >= 500 && rand(r) < 0.0004 + p.strain * 0.001))
        {
            self.reform = self.reform.max(0.12);
            self.movement = format!(
                "{} of {}",
                if p.devotion < 0. {
                    "Free assemblies"
                } else {
                    "Pilgrims"
                },
                p.leader.house
            );
            record(
                log,
                y,
                c,
                "Movement",
                format!(
                    "The {} challenged the {} under {}",
                    self.movement, p.creed, p.leader.name
                ),
            );
        }
        if !self.movement.is_empty() {
            self.reform = (self.reform + 0.012 + 0.056 * p.strain + 0.024 * p.devotion.abs()
                - 0.024 * p.trust)
                .clamp(0., 1.);
            if self.reform >= 0.985 {
                let old = std::mem::take(&mut self.movement);
                let former = std::mem::replace(&mut p.creed, old);
                self.reform = 0.;
                p.regime = if p.creed.starts_with("Free") {
                    "Republic"
                } else {
                    "Temple state"
                }
                .into();
                c.culture = (c.culture * 0.6 + 0.4 * rand(r)).clamp(0., 1.);
                p.leader.term = y + 1;
                p.grievance += 0.18;
                let msg = format!(
                    "{} displaced the {} under {} and established a {}",
                    p.creed, former, p.leader.name, p.regime
                );
                p.leader.memories.push(format!("Year {y} · {msg}"));
                record(log, y, c, "Cultural revolution", msg)
            } else if self.reform <= 0. {
                record(
                    log,
                    y,
                    c,
                    "Movement",
                    format!("The {} lost public support", self.movement),
                );
                self.movement.clear()
            }
        }
        if self.plot == 0
            && y + 3 < p.leader.term
            && (p.graft > 0.24 || p.grievance > 0.3)
            && rand(r) < 0.002 + 0.008 * p.strain
        {
            self.conspire(y, c, p, log)
        }
        if self.plot != 0 && y >= self.plot {
            self.plot = 0;
            if rand(r)
                < (0.25 + p.graft * 0.5 + p.grievance * 0.55 + p.strain * 0.28 - p.intel * 0.4)
                    .clamp(0.08, 0.95)
            {
                return true;
            }
            let msg = format!(
                "{} defeated a challenge from {} {}",
                p.leader.name, self.challenger, self.rival
            );
            p.leader.memories.push(format!("Year {y} · {msg}"));
            record(log, y, c, "Trial", msg);
            p.graft *= 0.65;
        }
        false
    }
}
impl Politics {
    pub fn succeed(
        &mut self,
        i: usize,
        y: u64,
        r: &mut u64,
        c: &City,
        p: &mut Society,
        heir: bool,
        event: &str,
    ) {
        let court = &mut self.courts[i];
        if court.plot != 0 {
            record_marker(
                p,
                y,
                &format!("The succession ended the challenge from {}", court.rival),
            )
        }
        elect(y, r, c, p, heir);
        let l = &mut p.leader;
        court.serial += 1;
        if heir {
            l.name = format!("{} {} · {} / {}", court.heir, l.house, y, court.serial);
        } else if matches!(event, "Assassination" | "Corruption scandal") || p.regime == "Crown" {
            l.house = court.rival.clone();
            l.name = format!(
                "{} {} · {} / {}",
                court.challenger, l.house, y, court.serial
            );
        }
        self.retired.push((i,json!({"person":p.former[0],"generation":court.generation,"accession":court.accession,"end":y,"exit":event,"next":l.name})));
        court.generation = if heir { court.generation + 1 } else { 1 };
        court.accession = event.to_string();
        court.candidates(i, p, c)
    }
}
fn record_marker(p: &mut Society, y: u64, msg: &str) {
    p.leader.memories.push(format!("Year {y} · {msg}"))
}
impl Sim {
    pub fn prepare_courts(&mut self) {
        while self.politics.courts.len() < self.cities.len() {
            let i = self.politics.courts.len();
            let c = &self.cities[i];
            let p = &self.living.places[i];
            let mut court = Court {
                generation: 1,
                identity: format!(
                    "{} {}",
                    c.name,
                    match self.tiles[c.tile].habitat() {
                        0 => "mariners",
                        2 => "highlanders",
                        _ if self.tiles[c.tile].river => "riverfolk",
                        _ => "plainsfolk",
                    }
                ),
                accession: if p.former.is_empty() {
                    "Foundation"
                } else {
                    "Existing reign"
                }
                .into(),
                ..Default::default()
            };
            court.candidates(i, p, c);
            self.politics.courts.push(court)
        }
    }
    pub fn court_detail(&self, i: usize) -> Value {
        let c = &self.politics.courts[i];
        let mut v = json!(c);
        v["city"] = json!(i);
        if let Some(j) = c.feud_with {
            v["feud"] = json!(c.feud(j, self.year));
            v["enemy_tile"] = json!(self.cities[j].tile);
        }
        v
    }
}
