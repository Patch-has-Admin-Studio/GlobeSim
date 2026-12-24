use crate::{
    diplomacy::country_name,
    sim::*,
    travel::{can_invade, Journey},
    world::rand,
};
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
    // Routes can open or close during a war as transport and terrain change.
    // Keep this out of saved campaign data and use the same check for replays.
    pub(crate) fn approach(&self, s: &Sim) -> (Option<Journey>, bool) {
        let [a, b] = self.sides;
        let route = s.invasion(a, b);
        let blocked = route.as_ref().is_none_or(|j| !can_invade(&s.cities[a], j));
        (route, blocked)
    }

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
                format!(
                    "Mobilized against {} at {} over {cause}",
                    country_name(other.nation),
                    other.name
                ),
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
    fn standoff(&mut self, mut w: Campaign, route: Option<&Journey>) {
        let y = self.year;
        let [a, b] = w.sides;
        if w.history.len() == 1 || w.supply[0] > 0. {
            let reason = match route {
                Some(j) if j.sea => format!("cannot sustain the {} km sea crossing", j.km),
                Some(j) => format!("cannot supply troops over the {} km land route", j.km),
                None => "could find no supply route".into(),
            };
            let story = format!(
                "{} {reason} to {}. Troops held position",
                self.cities[a].name, self.cities[b].name
            );
            for i in w.sides {
                record(
                    &mut self.events,
                    y,
                    &self.cities[i],
                    "Command",
                    story.clone(),
                );
            }
        }
        w.supply[0] = 0.;
        w.reinforcements = [0; 2];
        w.history.push(w.fronts);
        if y - w.started < 5 {
            self.wars.push(w);
            return;
        }
        for i in w.sides {
            let c = &mut self.cities[i];
            let p = &mut self.living.places[i];
            c.peace = y + 15;
            p.lastwar = format!(
                "Year {y} · The campaign over {} ended without a supply route. Borders held",
                w.cause
            );
            p.leader.memories.push(p.lastwar.clone());
            record(&mut self.events, y, c, "Peace", p.lastwar.clone());
        }
        self.living.finished.push(w);
    }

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
            let (journey, blocked) = w.approach(self);
            let mut field = crate::theater::Theater::along(self, &w, journey.as_ref());
            if w.history.len() == 1 {
                for side in 0..2 {
                    let i = w.sides[side];
                    let commander = &field.commands[side];
                    let ruler = &mut self.living.places[i].leader;
                    let story = format!(
                        "{} gave {} command against {} over {}",
                        ruler.name,
                        commander.general,
                        country_name(nations[1 - side]),
                        w.cause
                    );
                    ruler.memories.push(format!("Year {y} · {story}"));
                    record(&mut self.events, y, &self.cities[i], "Command", story)
                }
            }
            let score = w.fronts.iter().sum::<f64>() / 3.;
            let agreement = self
                .settlement(&w, score, [false; 2])
                .filter(|r| r.negotiated);
            if agreement.is_none() && blocked {
                self.fields.push(field);
                self.standoff(w, journey.as_ref());
                continue;
            }
            let counterattack = journey
                .as_ref()
                .is_some_and(|route| self.can_counterattack(&w, route));
            if let Some(route) = journey.as_ref().filter(|_| agreement.is_none()) {
                if w.supply[0] == 0. {
                    let story = format!(
                        "{} opened a {} km supply route to {}. The standoff ended",
                        self.cities[a].name, route.km, self.cities[b].name
                    );
                    for i in w.sides {
                        record(
                            &mut self.events,
                            y,
                            &self.cities[i],
                            "Command",
                            story.clone(),
                        );
                    }
                }
                // An army can push a landing back to the departure line without
                // having ships of its own. It cannot then besiege the far port.
                let limit = if counterattack { 0. } else { 0.5 };
                let (contact, logistics) = self
                    .operations(&w)
                    .map_or(([true; 3], [1.; 2]), |f| (f.contact, f.supply));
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
                    // The expedition hauls supplies across the route. The defenders
                    // initially draw on their own town's stores and fortifications.
                    w.supply[side] = supply
                        * penalty
                        * logistics[side]
                        * if side == 0 { route.military } else { 1. };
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
                    tech[side] = w.supply[side] * factor * (1. - 0.18 * p.severity);
                    redistribute(&mut w.forces[side], &p.order);
                    // Damage and shortages disrupt civilian services behind the front.
                    let disruption = (1. - w.supply[side]).max(0.);
                    p.infrastructure *= 1. - disruption * 0.035;
                    p.grievance = (p.grievance + disruption * 0.012).min(1.);
                    if p.order == "Retreat" {
                        for lane in 0..3 {
                            if !contact[lane] {
                                continue;
                            }
                            w.fronts[lane] = (w.fronts[lane]
                                + if side == 0 { -0.075 } else { 0.075 })
                            .clamp(0., 1.);
                        }
                        tech[side] *= 0.84
                    }

                    if side == 1 && self.tiles[own.tile].habitat() == 2 {
                        tech[side] *= 1.25
                    }
                    let reinforcements = self.replacements(
                        &w,
                        side,
                        open && w.supply[side] > 0.5,
                        &allies,
                        &donors,
                        &mut command.supply_bases,
                    );
                    w.forces[side][(y as usize / 2) % 3] += reinforcements;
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
                self.frontier_combat(&mut w, &mut field, contact, tech, limit);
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
            }
            self.record_dead(&w, field.commands.each_ref().map(|cmd| cmd.casualties));
            self.fields.push(field);
            w.history.push(w.fronts);
            let score = w.fronts.iter().sum::<f64>() / 3.;
            let routed = [0, 1].map(|i| w.forces[i].iter().sum::<u64>() == 0);
            if let Some(result) = agreement.or_else(|| self.settlement(&w, score, routed)) {
                let winner = result.winner;
                let win = w.sides[winner];
                let lose = w.sides[1 - winner];
                let victory = result.victory;
                let annexed = victory
                    && (result.kind == "Cession"
                        || (result.kind == "Annex" && (winner == 0 || counterattack)));
                let title = country_name(nations[winner]);
                let opponent = country_name(nations[1 - winner]);
                let liberated = annexed && nations[winner] == lose;
                if annexed {
                    // Events take their country from the city's current allegiance.
                    // Record the loss before transferring the city to the victor.
                    record(
                        &mut self.events,
                        y,
                        &self.cities[lose],
                        "Conquest",
                        format!("{opponent} lost control of the city to {title}"),
                    );
                    let court = &mut self.politics.courts[lose];
                    self.cities[lose].nation = nations[winner];
                    let story = if liberated {
                        court.resistance = 0.;
                        self.living.places[lose].occupied = 0;
                        // Keep a grudge against the former occupier, never against
                        // a city now fighting for the restored country.
                        if court
                            .feud_with
                            .is_some_and(|i| self.cities[i].nation == nations[winner])
                        {
                            court.feud_with = None;
                            court.feud_year = 0;
                            court.enemy.clear();
                        }
                        format!("{title} liberated its founding capital from {opponent}")
                    } else {
                        court.feud_with = Some(win);
                        court.enemy = title.clone();
                        court.feud_year = y;
                        court.resistance = if result.negotiated { 0.36 } else { 0.72 };
                        if !result.negotiated {
                            let nuclear =
                                self.cities[win].tech.contains(&26) && rand(&mut self.rng) < 0.025;
                            strike(
                                &mut self.cities[lose],
                                &mut self.events,
                                y,
                                if nuclear { "Nuclear strike" } else { "Siege" },
                                if nuclear { 0.91 } else { 0.05 },
                            );
                        }
                        if result.negotiated {
                            format!("{opponent} ceded the city to {title} under the peace treaty")
                        } else {
                            format!("{title} annexed the city from {opponent}")
                        }
                    };
                    record(&mut self.events, y, &self.cities[lose], "Conquest", story);
                }
                let terms = self.peace_outcome(&w, nations, &result, annexed);
                self.campaign_memory(&w, nations, winner, annexed, &terms, result.negotiated);
                for k in 0..2 {
                    let c = &mut self.cities[w.sides[k]];
                    let p = &mut self.living.places[w.sides[k]];
                    p.scars += 1;
                    let command =
                        &self.fields.last().unwrap().commands[if liberated { winner } else { k }];
                    p.lastwar = format!(
                        "Year {y} · {} led the {} campaign over {} · {} fallen",
                        command.general,
                        if liberated {
                            "liberation"
                        } else if k == winner && victory {
                            "victorious"
                        } else if victory {
                            "defeated"
                        } else {
                            "inconclusive"
                        },
                        w.cause,
                        w.losses[k]
                    );
                    p.grievance += if k == winner || liberated { 0.1 } else { 0.58 };
                    p.veterans += w.forces[k].iter().sum::<u64>();
                    p.leader.memories.push(p.lastwar.clone());
                    if annexed && !liberated && k != winner {
                        p.occupied = y;
                        if !result.negotiated {
                            p.infrastructure *= 0.5
                        }
                    }
                    c.peace = c.peace.max(y + 15);
                    record(
                        &mut self.events,
                        y,
                        c,
                        "Peace",
                        format!(
                            "{} after {} years. {} troops lost",
                            terms,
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

#[cfg(test)]
mod campaigns {
    use super::*;

    // Two ports with only one available passage and no starting fleet.
    fn crossing() -> Sim {
        let mut s = Sim::new(721);
        let a = s.cities[0].tile;
        let sea = s.tiles[a].near[0];
        let b = *s.tiles[sea]
            .near
            .iter()
            .find(|&&i| i != a && !s.tiles[a].near.contains(&i))
            .unwrap();
        s.tiles[a].near = vec![sea];
        s.tiles[sea].near = vec![a, b];
        s.tiles[b].near = vec![sea];
        s.tiles[a].h = 100.;
        s.tiles[b].h = 100.;
        s.tiles[sea].h = -250.;
        s.cities[1].tile = b;
        s.wars.push(Campaign::new(
            0,
            1,
            &s.cities[0],
            &s.cities[1],
            "divine intervention",
            0,
            &mut s.events,
        ));
        s
    }

    #[test]
    fn a_blocked_army_cannot_take_even_an_undefended_city() {
        let mut s = crossing();
        s.wars[0].forces[1] = [0; 3];
        let original = s.population();
        for year in 1..=5 {
            s.year = year;
            if year == 2 {
                // A merchant can sail on the defender's ships. The invaders cannot.
                s.cities[1].tech.insert(3);
            }
            let report = s.report(&s.wars[0]);
            assert_eq!(report["journey"].is_null(), year == 1);
            assert_eq!(report["blocked"], true);
            assert_eq!(report["supply"][0], 0.);
            s.campaigns();
        }
        assert!(s.wars.is_empty());
        let w = &s.living.finished[0];
        assert_eq!(w.supply[0], 0.);
        assert!(w.history.iter().all(|f| *f == [0.5; 3]));
        assert_eq!(s.population(), original);
        assert_eq!(s.cities[1].nation, 1);
        assert!(s.cities[0].peace > s.year && s.cities[1].peace > s.year);
        assert!(!s.events.iter().any(|e| e.kind == "Conquest"));
    }

    #[test]
    fn a_fleet_opens_the_route_only_for_the_side_that_can_sail() {
        let mut s = crossing();
        s.year = 1;
        s.campaigns();
        assert_eq!(s.report(&s.wars[0])["blocked"], true);
        s.cities[0].tech.extend([3, 16, 21]);
        s.wars[0].forces[0] = [0; 3];
        s.year = 3;
        s.campaigns();
        let report = s.report(&s.living.finished[0]);
        assert_eq!(report["journey"]["sea"], true);
        assert_eq!(report["blocked"], false);
        assert_eq!(report["theater"]["terrain"][0], "Strait");
        assert!(report["supply"][0].as_f64().unwrap() > 0.);
        assert!(s.living.finished[0].fronts.iter().all(|&f| f >= 0.5));
        assert_eq!(s.cities[0].nation, 0);
        assert_eq!(s.living.places[0].occupied, 0);
    }

    #[test]
    fn conquest_and_recovery_appear_in_both_national_histories() {
        let mut s = Sim::new(721);
        let capital = s.cities[1].tile;
        let invading = s.tiles[capital].near[0];
        let surviving = s.tiles[capital].near[1];
        for tile in [capital, invading, surviving] {
            s.tiles[tile].h = 150.;
        }
        s.cities[0].tile = invading;
        s.cities[0].nation = 3;
        s.cities[2].tile = surviving;
        s.cities[2].nation = 1;
        let invade = |s: &mut Sim, attacker: usize, year: u64| {
            s.year = year;
            let mut w = Campaign::new(
                attacker,
                1,
                &s.cities[attacker],
                &s.cities[1],
                "a border dispute",
                year - 1,
                &mut s.events,
            );
            w.forces[1] = [0; 3];
            s.wars.push(w);
            s.campaigns();
        };

        invade(&mut s, 0, 1);
        let mobilization = s
            .events
            .iter()
            .find(|e| e.kind == "War" && e.nation == 1)
            .unwrap();
        assert!(mobilization.text.contains(&country_name(3)));
        assert!(mobilization.text.contains(&s.cities[0].name));
        assert_eq!(s.cities[1].nation, 3);
        assert_eq!(s.capital_of(1), Some(2));
        assert_eq!(s.politics.courts[1].enemy, country_name(3));
        assert!(s.politics.courts[1].resistance > 0.);
        assert_eq!(s.living.places[1].occupied, 1);

        // The surviving province recovers its country's original seat.
        invade(&mut s, 2, 19);
        let changes: Vec<_> = s.events.iter().filter(|e| e.kind == "Conquest").collect();
        assert_eq!(
            changes.iter().map(|e| e.nation).collect::<Vec<_>>(),
            [1, 3, 3, 1]
        );
        assert!(changes.iter().all(|e| e.tile == capital));
        assert!(changes[3].text.contains("liberated"));
        assert_eq!(s.cities[1].nation, 1);
        assert_eq!(s.capital_of(1), Some(1));
        assert_eq!(s.living.places[1].occupied, 0);
        assert_eq!(s.politics.courts[1].resistance, 0.);
        assert_eq!(s.politics.courts[1].feud_with, Some(0));
        assert_eq!(s.politics.courts[1].feud(2, 19), 0.);
    }

    #[test]
    fn inland_passes_affect_fronts_and_expedition_supply() {
        let mut s = crossing();
        let pass = s.tiles[s.cities[0].tile].near[0];
        s.tiles[pass].h = 2200.;
        s.tiles[pass].river = true;
        s.year = 1;
        s.wars[0].forces[1] = [0; 3];
        let route = s.journey(0, 1).unwrap();
        let field = crate::theater::Theater::plan(&s, &s.wars[0]);
        assert_eq!(field.terrain[1], "River crossing");
        assert_eq!(field.terrain[2], "Mountain pass");
        let home = (0.28 + 0.32 * s.cities[0].food)
            * field.disruption(0)
            * (0.52 + 0.48 * s.living.places[0].infrastructure);
        s.campaigns();
        let supply = s.living.finished[0].supply[0];
        assert!(supply < home);
        assert!((supply - home * route.military).abs() < 1e-9);
        assert_eq!(s.cities[1].nation, 0);
    }
}
