use crate::{sim::*, world::rand};
use serde::{Deserialize, Serialize};

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct Campaign {
    pub sides: [usize; 2],
    pub cause: String,
    pub started: u64,
    pub forces: [[u64; 3]; 2],
    pub fronts: [f64; 3],
    pub losses: [u64; 2],
    pub supply: [f64; 2],
    pub reinforcements: [u64; 2],
    pub history: Vec<[f64; 3]>,
}
impl Campaign {
    pub fn new(
        i: usize,
        j: usize,
        a: &City,
        b: &City,
        cause: &str,
        y: u64,
        log: &mut Vec<Event>,
    ) -> Self {
        for (c, other) in [(a, b), (b, a)] {
            record(
                log,
                y,
                c,
                "War",
                format!("Mobilized against {} over {}", other.name, cause),
            )
        }
        let forces = [a, b].map(|c| {
            let n = (c.n / 20).max(3);
            [n / 4, n - n / 4 * 2, n / 4]
        });
        Self {
            sides: [i, j],
            cause: cause.into(),
            started: y,
            forces,
            fronts: [0.5; 3],
            losses: [0; 2],
            supply: [1.; 2],
            reinforcements: [0; 2],
            history: vec![[0.5; 3]],
        }
    }
}
impl Sim {
    pub fn campaigns(&mut self) {
        let y = self.year;
        self.fields.clear();
        for mut w in std::mem::take(&mut self.wars) {
            let [a, b] = w.sides;
            let nations = [a, b].map(|i| self.cities[i].nation);
            if [a, b]
                .iter()
                .any(|&i| self.cities[i].n == 0 || self.cities[i].peace >= y)
                || nations[0] == nations[1]
            {
                for i in [a, b] {
                    record(
                        &mut self.events,
                        y,
                        &self.cities[i],
                        "Peace",
                        "Fighting ended and troops withdrew".into(),
                    )
                }
                self.living.finished.push(w);
                continue;
            }
            let mut field = crate::theater::Theater::plan(self, &w);
            if w.history.len() == 1 {
                for side in 0..2 {
                    let i = w.sides[side];
                    let commander = &field.commands[side];
                    let ruler = &mut self.living.places[i].leader;
                    let story = format!(
                        "{} gave {} command against {} over {}",
                        ruler.name,
                        commander.general,
                        self.cities[w.sides[1 - side]].name,
                        w.cause
                    );
                    ruler.memories.push(format!("Year {y} · {story}"));
                    record(&mut self.events, y, &self.cities[i], "Command", story)
                }
            }
            let mut tech = [1.; 2];
            for side in 0..2 {
                let id = w.sides[side];
                let open = self.cities[id].embargo <= y
                    && !field.commands[side].isolated
                    && !field.commands[side].besieged;
                let (allies, aid) = self.support_war(w.sides, side, open);
                let own = &self.cities[id];
                let routes = self
                    .routes
                    .iter()
                    .filter(|r| {
                        (r.a == id || r.b == id)
                            && matches!(r.status.as_str(), "Trade" | "Alliance" | "Free trade")
                    })
                    .count();
                let donors = self
                    .cities
                    .iter()
                    .enumerate()
                    .filter(|(i, c)| {
                        *i != id && c.nation == nations[side] && c.n > 200 && c.embargo <= y
                    })
                    .map(|(i, _)| i)
                    .take(3)
                    .collect::<Vec<_>>();
                let penalty = field.disruption(side);
                let command = &mut field.commands[side];
                if command.isolated || command.besieged {
                    let prev = w.history.iter().rev().nth(1).copied().unwrap_or([0.5; 3]);
                    let pos = prev.map(|v| if side == 0 { v } else { 1. - v });
                    if command.isolated && !(pos[0] + 0.13 < pos[1] && pos[2] + 0.13 < pos[1]) {
                        record(
                            &mut self.events,
                            y,
                            own,
                            "Encirclement",
                            format!(
                                "{} lost both flanks against {}. Deliveries to the center fell",
                                command.general,
                                self.cities[w.sides[1 - side]].name
                            ),
                        );
                    }
                    if command.besieged && pos.iter().filter(|&&v| v < 0.24).count() < 2 {
                        record(
                            &mut self.events,
                            y,
                            own,
                            "Siege",
                            format!(
                                "{} was besieged by {}. Supply roads were cut",
                                own.name,
                                self.cities[w.sides[1 - side]].name
                            ),
                        );
                    }
                }
                let supply = if own.embargo > y {
                    0.28
                } else {
                    (0.28
                        + own.food * 0.32
                        + routes as f64 * 0.085
                        + donors.len() as f64 * 0.06
                        + aid
                        + allies.len() as f64 * 0.035)
                        .min(1.2)
                };
                w.supply[side] = supply * penalty;
                if command.besieged {
                    let city = &mut self.cities[id];
                    let breach = 1. - self.living.places[id].fort * 0.75;
                    city.damage = (city.damage + 0.055 * breach).min(1.);
                    city.food *= 0.9;
                    self.living.places[id].fort *= 0.87;
                }
                let own = &self.cities[id];
                let p = &mut self.living.places[id];
                let equipment = (p.reserve[5] / (own.n as f64).sqrt()).min(1.);
                let leadership = p.leader.traits[8] * 0.18 + p.leader.traits[1] * 0.07;
                let maritime = self.tiles[own.tile].habitat() == 0 && p.work[5] > 0;
                let factor = 0.54
                    + leadership
                    + 0.13 * p.trust
                    + equipment * 0.15
                    + p.drill * 0.19
                    + p.intel * 0.12
                    + if maritime { 0.12 } else { 0. }
                    + if side == 1 || command.besieged || command.order == "Fortify" {
                        p.fort * 0.2
                    } else {
                        0.
                    };
                w.supply[side] *= 0.52 + 0.48 * p.infrastructure;
                tech[side] = (1. + own.era().min(26) as f64 * 0.055)
                    * w.supply[side]
                    * factor
                    * (1. - 0.18 * p.severity);
                redistribute(&mut w.forces[side], &p.order);
                // Damage and shortages disrupt civilian services behind the front.
                let disruption = (1. - w.supply[side]).max(0.);
                p.infrastructure *= 1. - disruption * 0.035;
                p.grievance = (p.grievance + disruption * 0.012).min(1.);
                if p.order == "Retreat" {
                    for lane in 0..3 {
                        w.fronts[lane] =
                            (w.fronts[lane] + if side == 0 { -0.075 } else { 0.075 }).clamp(0., 1.);
                    }
                    tech[side] *= 0.84
                }

                if side == 1 && self.tiles[own.tile].habitat() == 2 {
                    tech[side] *= 1.25
                }
                let mut reinforcements = 0;
                if y % 2 == 0 && w.supply[side] > 0.5 && !command.isolated && !command.besieged {
                    let limit = own.n / 400;
                    for &i in &allies {
                        let c = &mut self.cities[i];
                        let levy = (c.n / 550).max(1).min((limit * 2).max(1));
                        c.n -= levy;
                        command.supply_bases.push(i);
                        reinforcements += levy;
                    }
                    if let Some(f) = self.diplomacy.forces.get_mut(&w.sides) {
                        f.troops[side] += reinforcements;
                    }
                    for i in donors {
                        let c = &mut self.cities[i];
                        let levy = (c.n / 900).min(limit);
                        if levy > 0 {
                            command.supply_bases.push(i)
                        }
                        c.n -= levy;
                        c.wealth *= 0.99;
                        reinforcements += levy
                    }
                    self.cities[id].n += reinforcements;
                    w.forces[side][(y as usize / 2) % 3] += reinforcements;
                }
                w.reinforcements[side] = reinforcements;
                let c = &mut self.cities[id];
                c.wealth *= 0.965;
                c.trade *= 0.88;
                c.damage = (c.damage + 0.018).min(1.);
                let troops = w.forces[side].iter().sum::<u64>();
                if troops > c.n / 3 {
                    for u in &mut w.forces[side] {
                        *u = *u * (c.n / 3) / troops
                    }
                }
            }
            for lane in 0..3 {
                let power = [0, 1].map(|i| {
                    w.forces[i][lane] as f64
                        * tech[i]
                        * field.commands[i].efficiency[lane]
                        * if lane == 1
                            && w.forces[i][0] > w.forces[1 - i][0]
                            && w.forces[i][2] > w.forces[1 - i][2]
                        {
                            1.24
                        } else {
                            1.
                        }
                        * (0.7 + rand(&mut self.rng) * 0.6)
                });
                let balance = (power[0] - power[1]) / (power[0] + power[1] + 1.);
                w.fronts[lane] =
                    (w.fronts[lane] + balance * 0.115 + (rand(&mut self.rng) - 0.5) * 0.044)
                        .clamp(0., 1.);
                for side in 0..2 {
                    let c = &mut self.cities[w.sides[side]];
                    let u = &mut w.forces[side][lane];
                    let lost = ((power[1 - side]
                        * if self.living.places[w.sides[side]].order == "Retreat" {
                            0.035
                        } else {
                            0.072
                        }
                        / tech[side]
                        + rand(&mut self.rng)) as u64)
                        .min(*u)
                        .min(c.n);
                    field.commands[side].casualties[lane] = lost;
                    *u -= lost;
                    c.n -= lost;
                    c.losses += lost;
                    w.losses[side] += lost;
                }
            }
            for lane in 0..3 {
                let old = w.history.last().unwrap()[lane];
                let now = w.fronts[lane];
                if (old < 0.75 && now >= 0.75) || (old > 0.25 && now <= 0.25) {
                    let side = if now >= 0.75 { 0 } else { 1 };
                    let target = &self.cities[w.sides[1 - side]];
                    let source = &self.cities[w.sides[side]];
                    let front = ["left flank", "center", "right flank"][lane];
                    let message=format!("{} broke through the {front} toward {} with {} troops. Defending supply at {:.0}%",source.name,target.name,w.forces[side][lane],w.supply[1-side]*100.);
                    for city in [source, target] {
                        record(&mut self.events, y, city, "Breakthrough", message.clone());
                    }
                }
            }
            self.fields.push(field);
            w.history.push(w.fronts);
            let score = w.fronts.iter().sum::<f64>() / 3.;
            let routed = [0, 1].map(|i| w.forces[i].iter().sum::<u64>() == 0);
            if y - w.started >= 18 || routed.contains(&true) || !(0.14..=0.86).contains(&score) {
                let winner = if routed[0] {
                    1
                } else if routed[1] || score >= 0.5 {
                    0
                } else {
                    1
                };
                let win = w.sides[winner];
                let lose = w.sides[1 - winner];
                let victory = (score - 0.5).abs() > 0.18 || routed[1 - winner];
                let title = self.cities[win].name.clone();
                if victory {
                    let n = self.cities[win].nation;
                    let nuclear =
                        self.cities[win].tech.contains(&26) && rand(&mut self.rng) < 0.025;
                    let c = &mut self.cities[lose];
                    let court = &mut self.politics.courts[lose];
                    court.feud_with = Some(win);
                    court.enemy = title.clone();
                    court.feud_year = y;
                    court.resistance = 0.72;
                    c.nation = n;
                    strike(
                        c,
                        &mut self.events,
                        y,
                        if nuclear { "Nuclear strike" } else { "Siege" },
                        if nuclear { 0.91 } else { 0.05 },
                    );
                    record(
                        &mut self.events,
                        y,
                        c,
                        "Conquest",
                        format!("Annexed by {}", title),
                    );
                }
                for k in 0..2 {
                    let c = &mut self.cities[w.sides[k]];
                    let p = &mut self.living.places[w.sides[k]];
                    p.scars += 1;
                    let command = &self.fields.last().unwrap().commands[k];
                    p.lastwar = format!(
                        "Year {y} · {} led the {} campaign over {} · {} fallen",
                        command.general,
                        if k == winner && victory {
                            "victorious"
                        } else if victory {
                            "defeated"
                        } else {
                            "inconclusive"
                        },
                        w.cause,
                        w.losses[k]
                    );
                    p.grievance += if k == winner { 0.1 } else { 0.58 };
                    p.veterans += w.forces[k].iter().sum::<u64>();
                    p.leader.memories.push(p.lastwar.clone());
                    if victory && k != winner {
                        p.occupied = y;
                        p.infrastructure *= 0.5
                    }
                    c.peace = y + 15;
                    record(
                        &mut self.events,
                        y,
                        c,
                        "Peace",
                        format!(
                            "{} after {} years. {} troops lost",
                            if victory {
                                format!("{title} prevailed")
                            } else {
                                "Stalemate".into()
                            },
                            y - w.started,
                            w.losses[k]
                        ),
                    );
                }
                self.living.finished.push(w);
            } else {
                self.wars.push(w)
            }
        }
    }
}

fn redistribute(units: &mut [u64; 3], order: &str) {
    match order {
        "Flank" | "Right flank" => {
            let transfer = units[1] / 8;
            units[1] -= transfer;
            units[if order == "Flank" { 0 } else { 2 }] += transfer;
        }
        "Reinforce center" => {
            for flank in [0, 2] {
                let transfer = units[flank] / 6;
                units[flank] -= transfer;
                units[1] += transfer;
            }
        }
        _ => {}
    }
}

#[test]
fn orders_move_existing_troops() {
    for (order, expected) in [
        ("Flank", [36, 84, 24]),
        ("Right flank", [24, 84, 36]),
        ("Reinforce center", [20, 104, 20]),
        ("Balanced", [24, 96, 24]),
    ] {
        let mut units = [24, 96, 24];
        redistribute(&mut units, order);
        assert_eq!(units, expected);
    }
}
