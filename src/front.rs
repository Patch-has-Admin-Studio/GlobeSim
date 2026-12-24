//! Annual mobilization supplies four shorter engagements across all real border edges.
//! Battalion identities are (campaign, town, wing, serial). A compact allocation
//! records their posting without storing millions of individual soldiers.
use crate::{
    diplomacy::{country_name, pair},
    theater::Theater,
    war::Campaign,
    *,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
type Pair = [usize; 2];
const KIT: [&str; 8] = [
    "Hunting bands",
    "Shield & bow",
    "Steel & horse",
    "Black powder",
    "Rifles & field guns",
    "Motor infantry",
    "Combined arms",
    "Autonomous support",
];
#[derive(Default, Serialize, Deserialize)]
pub struct FrontOffice {
    arms: Vec<Armory>,
    charts: BTreeMap<Pair, Chart>,
    pub held: BTreeMap<usize, Hold>,
    pub memory: BTreeMap<Pair, Memory>,
    #[serde(skip)]
    edges: BTreeMap<Pair, Vec<Pair>>,
}
#[derive(Default, Serialize, Deserialize, Clone)]
struct Armory {
    tier: usize,
    old: usize,
    issue: f64,
    training: f64,
    ready: f64,
    ammunition: f64,
}
#[derive(Serialize, Deserialize)]
pub struct Hold {
    pub sides: Pair,
    pub started: u64,
    pub home: usize,
    pub former: usize,
    pub since: u64,
}
#[derive(Serialize, Deserialize)]
pub struct Memory {
    pub end: u64,
    pub losses: u64,
    pub terms: String,
    pub resentment: f64,
    pub names: [String; 2],
}
#[derive(Default, Serialize, Deserialize)]
struct Chart {
    start: u64,
    year: u64,
    nations: Pair,
    lines: Vec<Sector>,
    prior: Vec<Pair>,
    goals: [usize; 2],
    assignments: [BTreeMap<usize, Pair>; 2],
    posted: [BTreeMap<usize, Pair>; 2],
    applied: Pair,
    strength: [[u64; 3]; 2],
    gear: [Armory; 2],
}
#[derive(Default, Serialize, Deserialize)]
struct Sector {
    edge: Pair,
    via: Pair,
    ground: String,
    position: f64,
    steps: Vec<Step>,
    deployed: [[u64; 3]; 2],
    tactic: [String; 2],
    supply: [f64; 2],
    active: bool,
}
#[derive(Serialize, Deserialize)]
struct Step {
    position: f64,
    remaining: [u64; 2],
    wings: [[u64; 3]; 2],
    loss: [u64; 2],
}
fn potential(c: &City) -> usize {
    let has = |v| c.tech.contains(&v);
    if has(28) && has(24) {
        7
    } else if has(23) && has(22) && has(21) {
        6
    } else if has(21) {
        5
    } else if has(18) && has(14) {
        4
    } else if has(17) && has(5) {
        3
    } else if has(14) {
        2
    } else if has(5) {
        1
    } else {
        0
    }
}
impl Armory {
    fn factor(&self) -> f64 {
        let tier = self.old as f64 * (1. - self.issue) + self.tier as f64 * self.issue;
        1. + tier * 0.22 * self.training * self.ready
    }
}
impl FrontOffice {
    pub fn shared_border(&self, w: &Campaign) -> bool {
        self.charts.get(&w.sides).is_some_and(|c| {
            c.start == w.started && c.lines.first().is_some_and(|l| l.ground != "Approach")
        })
    }
    pub fn occupied(&self, v: usize) -> bool {
        self.held.contains_key(&v)
    }
    pub fn memory_effect(&self, a: usize, b: usize, y: u64) -> f64 {
        self.memory.get(&pair(a, b)).map_or(0., |m| {
            m.resentment * (1. - y.saturating_sub(m.end) as f64 / 120.).max(0.)
        })
    }
    pub fn equipped(&self, i: usize) -> bool {
        self.arms
            .get(i)
            .is_some_and(|p| p.tier >= 5 && p.issue > 0.15 && p.ready >= 0.40)
    }
}
impl Sim {
    pub fn rearm(&mut self) {
        self.front
            .arms
            .resize_with(self.cities.len(), Default::default);
        for (i, c) in self.cities.iter_mut().enumerate() {
            if c.n == 0 {
                continue;
            }
            let best = potential(c);
            let depot = &mut self.front.arms[i];
            let p = &mut self.living.places[i];
            if best > depot.tier && (depot.issue >= 0.8 || depot.tier == 0) {
                depot.old = depot.tier;
                depot.tier = best;
                depot.issue = 0.;
                depot.training *= 0.75;
            }
            let production =
                (c.district.employed[2] as f64 / c.district.jobs[2].max(1) as f64).clamp(0., 1.);
            let scale = (c.n as f64).sqrt() * 0.001;
            let raw = if depot.tier < 3 { 1 } else { 5 };
            let cost = scale * (0.02 + depot.tier as f64 * 0.005);
            let at_war = self.wars.iter().any(|w| w.sides.contains(&i));
            if p.reserve[raw] >= cost
                && c.wealth >= cost
                && (depot.issue < 1. || depot.ammunition < 0.95)
            {
                c.wealth -= cost;
                p.reserve[raw] -= cost;
                let rate = (0.04 + 0.16 * production)
                    * (1. - c.damage).max(0.)
                    * p.infrastructure.max(0.18);
                depot.issue = (depot.issue + rate).min(1.);
                depot.ammunition = (depot.ammunition + rate * 1.7).min(1.);
            }
            depot.training = (depot.training + 0.06 + p.drill * 0.09).min(1.);
            let fuel = if depot.tier >= 5 && at_war {
                self.corridors.draw_fuel(i, scale * 0.10)
            } else {
                1.
            };
            depot.ready = (0.25 + 0.45 * depot.ammunition + 0.30 * fuel).min(1.);
            if at_war {
                depot.ammunition = (depot.ammunition - 0.14).max(0.);
                depot.issue = (depot.issue - 0.012).max(0.);
            }
        }
    }
    pub fn map_fronts(&mut self) {
        self.front.edges.clear();
        self.front.charts.retain(|key, chart| {
            self.wars
                .iter()
                .any(|w| w.sides == *key && w.started == chart.start)
        });
        self.release_lines();
        if self.wars.is_empty() {
            return;
        }
        let map = self.control();
        let mut owners = vec![usize::MAX; self.tiles.len()];
        for [tile, i] in map.claims {
            owners[tile] = i;
        }
        for [v, u, x, z] in map.cuts {
            if x != z || owners[u] == usize::MAX || owners[v] == usize::MAX {
                continue;
            }
            let a = self.cities[owners[v]].nation;
            let b = self.cities[owners[u]].nation;
            if a != b {
                self.front
                    .edges
                    .entry(pair(a, b))
                    .or_default()
                    .push(if a < b { [v, u] } else { [u, v] });
            }
        }
    }
    pub(crate) fn release_lines(&mut self) {
        self.recall_columns();
        self.front.held.retain(|&v, h| {
            self.tiles[v].h > 0.
                && self.cities[h.home].n > 0
                && self
                    .wars
                    .iter()
                    .any(|w| w.sides == h.sides && w.started == h.started)
        });
    }
    pub(crate) fn frontier_combat(
        &mut self,
        w: &mut Campaign,
        field: &mut Theater,
        contact: [bool; 3],
        tech: [f64; 2],
        limit: f64,
    ) {
        let sides = w.sides;
        let nations = sides.map(|i| self.cities[i].nation);
        let mut chart = self
            .front
            .charts
            .remove(&sides)
            .filter(|c| c.start == w.started)
            .unwrap_or_default();
        let mut register = self.service.rolls.remove(&sides).unwrap_or_default();
        register.prepare(w, self.year);
        chart.start = w.started;
        chart.year = self.year;
        chart.nations = nations;
        chart.strength = w.forces;
        chart.gear = sides.map(|i| self.front.arms.get(i).cloned().unwrap_or_default());
        let mut edges = self
            .front
            .edges
            .get(&pair(nations[0], nations[1]))
            .cloned()
            .unwrap_or_default();
        if nations[0] > nations[1] {
            for v in &mut edges {
                v.reverse();
            }
        }
        let route_only = edges.is_empty();
        if route_only {
            edges.push(sides.map(|i| self.cities[i].tile));
        }
        if chart.prior.is_empty() {
            chart.prior = edges.clone();
        }
        // A posted objective follows the edge, even if another sector opens ahead of it.
        for k in 0..2 {
            let goal = chart.goals[k];
            if goal > 0 {
                chart.goals[k] = chart
                    .lines
                    .get(goal - 1)
                    .and_then(|l| edges.iter().position(|e| *e == l.edge))
                    .map_or(0, |j| j + 1);
            }
            chart.assignments[k].retain(|&unit, e| edges.contains(e) && register.active(k, unit));
        }
        chart.applied = chart.goals;
        chart.posted = chart.assignments.clone();
        let mut previous = std::mem::take(&mut chart.lines)
            .into_iter()
            .map(|s| (s.edge, s.position))
            .collect::<BTreeMap<_, _>>();
        let n = edges.len();
        let mut by_edge = BTreeMap::new();
        for (k, edge) in edges.into_iter().enumerate() {
            let t = edge.map(|v| &self.tiles[v]);
            let ground = if route_only {
                "Approach"
            } else if t.iter().any(|t| t.h > 1550.) {
                "Mountain pass"
            } else if t[0].river != t[1].river {
                "River"
            } else if t.iter().any(|t| t.forest > 0.52) {
                "Woods"
            } else {
                "Open"
            };
            let via = [0, 1].map(|side| {
                let v = edge[side];
                self.marches
                    .districts
                    .get(&v)
                    .map(|d| d.home)
                    .filter(|&i| self.cities[i].nation == nations[side] && self.cities[i].n > 0)
                    .unwrap_or(sides[side])
            });
            let supply = [0, 1].map(|side| {
                let d = self.marches.districts.get(&edge[side]);
                let route = if d.is_some_and(|d| d.closed > self.year || d.isolated > 0) {
                    0.32
                } else if d.is_some_and(|d| d.road) {
                    1.
                } else {
                    0.86
                };
                (w.supply[side]
                    * route
                    * (0.7 + 0.30 * self.living.places[via[side]].infrastructure))
                    .clamp(0., 1.25)
            });
            let tactic = [0, 1].map(|side| {
                let cmd = &field.commands[side];
                if supply[side] < 0.25 {
                    "Regroup"
                } else if cmd.order == "Retreat" {
                    "Withdraw"
                } else if cmd.order == "Fortify" || ground == "Mountain pass" {
                    "Hold"
                } else if cmd.armor && ground == "Open" {
                    "Mobile advance"
                } else if ground == "Woods" {
                    "Screen"
                } else if ground == "River" {
                    "Guard crossing"
                } else if k % 3 == 0 {
                    "Reserve"
                } else {
                    "Advance"
                }
                .to_string()
            });
            let position = previous.remove(&edge).unwrap_or(0.5);
            by_edge.insert(edge, k);
            chart.lines.push(Sector {
                edge,
                via,
                ground: ground.into(),
                supply,
                tactic,
                position,
                ..Default::default()
            });
        }
        // Each register entry contributes once. Rotate the default starting
        // sector between wings to avoid assigning an entire wing to one edge.
        let mut postings = vec![[Vec::new(), Vec::new()]; n];
        for side in 0..2 {
            let primary = chart.goals[side];
            let gear = &chart.gear[side];
            for (index, b) in register.armies[side].iter_mut().enumerate() {
                if b.opening == 0 {
                    continue;
                }
                let ordinal = b.id / 3;
                let dest = if primary != 0 && ordinal % 3 == 0 {
                    primary - 1
                } else {
                    (ordinal + b.wing) % n
                };
                let k = chart.assignments[side]
                    .get(&b.id)
                    .and_then(|e| by_edge.get(e))
                    .copied()
                    .unwrap_or(dest);
                b.sector = k;
                b.edge = chart.lines[k].edge;
                b.assign_role(if (((b.id * 37 + 13) % 100) as f64) < gear.issue * 100. {
                    gear.tier
                } else {
                    gear.old
                });
                postings[k][side].push(index);
                chart.lines[k].deployed[side][b.wing] += b.opening as u64;
            }
        }
        let previous_reports = std::mem::take(&mut register.reports);
        let mut net = [0.; 3];
        let mut weights = [0.; 3];
        let mut advances = Vec::new();
        for (sector, line) in chart.lines.iter_mut().enumerate() {
            let mut groups = line.deployed;
            let deployed = groups.map(|g| g.into_iter().sum::<u64>());
            line.active = deployed.iter().any(|&v| v > 0)
                && (0..3).any(|j| contact[j] && (groups[0][j] + groups[1][j] > 0));
            if line.ground == "Mountain pass"
                && line.edge.iter().any(|&v| self.tiles[v].h > 3400.)
                && !sides.iter().any(|&i| self.cities[i].tech.contains(&8))
            {
                line.active = false;
            }
            let before = line.position;
            let gear = chart.gear.each_ref().map(|g| g.factor());
            let briefs = [0, 1].map(|k| {
                let own = deployed[k] as f64;
                let enemy = deployed[1 - k];
                let mut specialty = 0.;
                let mut scouts = 0;
                let mut veterans = 0.;
                let mut field_care = 0.;
                for &idx in &postings[sector][k] {
                    let b = &register.armies[k][idx];
                    let share = b.opening as f64 / own.max(1.);
                    if b.role == 1 {
                        scouts += b.opening as u64;
                    }
                    if b.role == 3 {
                        field_care += share;
                    }
                    specialty += b.specialty(&line.ground) * share;
                    veterans += b.experience.min(8) as f64 / 8. * share;
                }
                let p = &self.living.places[sides[k]];
                let fog = match line.ground.as_str() {
                    "Woods" | "Mountain pass" => 0.18,
                    "River" => 0.08,
                    _ => 0.,
                };
                let confidence = (0.43
                    + p.intel * 0.30
                    + (scouts as f64 / own.max(1.)).min(0.25)
                    + if field.commands[k].air { 0.12 } else { 0. }
                    - fog
                    - p.severity * 0.25)
                    .clamp(0.12, 0.97);
                let last = previous_reports.get(&line.edge).map(|r| &r[k]);
                let bias = (((line.edge[k] as u64 * 73 + self.year * 17 + sides[k] as u64 * 11)
                    % 101) as f64
                    / 50.
                    - 1.)
                    * (1. - confidence);
                let recent = last.map_or(0., |r| r.estimate as f64);
                let age = last.map_or(0, |r| r.last_seen);
                let seen = own > 0. && line.active;
                let estimate = if seen {
                    let carry = if age + 1 == self.year {
                        (1. - confidence) * 0.55
                    } else {
                        0.
                    };
                    ((1. + bias) * enemy as f64 * (1. - carry) + recent * carry).round() as u64
                } else {
                    recent as u64
                };
                let tactic = &mut line.tactic[k];
                let reason = if !seen {
                    "Awaiting contact"
                } else if line.supply[k] < 0.25 {
                    "Waiting for supplies"
                } else if field.commands[k].order == "Retreat" {
                    "Ordered withdrawal"
                } else if field.commands[k].order == "Fortify" {
                    "Ordered to fortify"
                } else if estimate as f64 > own * 1.35 {
                    *tactic = "Hold".into();
                    "Reports suggest the enemy outnumbers us"
                } else if confidence < 0.41 {
                    *tactic = "Scout".into();
                    "Poor visibility makes enemy strength uncertain"
                } else if line.ground == "Mountain pass" {
                    "The pass limits movement"
                } else if (estimate as f64) < own * 0.68 && line.supply[k] > 0.6 {
                    *tactic = "Maneuver".into();
                    "Reports indicate a lightly held sector"
                } else if line.ground == "River" {
                    "Protecting the crossing"
                } else if line.ground == "Woods" {
                    "Using tree cover"
                } else if tactic == "Reserve" {
                    "Holding troops for the second half"
                } else {
                    "Advancing with the available equipment"
                };
                let skill = 1. + 0.12 * veterans + specialty;
                (
                    crate::service::Brief {
                        estimate,
                        confidence: if seen { confidence } else { 0. },
                        reason: reason.into(),
                        experience: veterans,
                        scouts,
                        actual: enemy,
                        last_seen: if seen { self.year } else { age },
                        combat: skill,
                        equipment: gear[k],
                        weather: 1. - 0.18 * p.severity,
                    },
                    field_care,
                )
            });
            for quarter in 0..4 {
                let mut losses = [0; 2];
                if line.active {
                    let initial = groups;
                    let power = [0, 1].map(|k| {
                        let mut strength = 0.;
                        for j in 0..3 {
                            if contact[j] {
                                strength += groups[k][j] as f64 * field.commands[k].efficiency[j];
                            }
                        }
                        let posture = match line.tactic[k].as_str() {
                            "Regroup" => 0.68,
                            "Withdraw" => 0.55,
                            "Hold" => 1.08,
                            "Scout" => {
                                if quarter == 0 {
                                    0.82
                                } else {
                                    1.08
                                }
                            }
                            "Maneuver" => {
                                if deployed[1 - k] > deployed[k] {
                                    0.79
                                } else {
                                    1.15
                                }
                            }
                            "Screen" => 1.06,
                            "Mobile advance" => 1.12,
                            "Reserve" if quarter < 2 => 0.80,
                            "Reserve" => 1.2,
                            _ => 1.,
                        };
                        strength
                            * tech[k]
                            * gear[k]
                            * briefs[k].0.combat
                            * posture
                            * (0.65 + 0.35 * line.supply[k])
                            * (0.91 + world::rand(&mut self.rng) * 0.18)
                    });
                    let balance = (power[0] - power[1]) / (power[0] + power[1] + 1.);
                    let drag = match line.ground.as_str() {
                        "River" => 0.7,
                        "Mountain pass" => 0.48,
                        "Woods" => 0.84,
                        _ => 1.,
                    };
                    line.position = (line.position + balance * 0.086 * drag).clamp(limit, 1.);
                    for k in 0..2 {
                        let total = (0..3)
                            .filter(|&j| contact[j])
                            .map(|j| groups[k][j])
                            .sum::<u64>();
                        if total == 0 {
                            continue;
                        }
                        let rate = if line.tactic[k] == "Withdraw" {
                            0.008
                        } else {
                            0.017
                        };
                        let dead = ((power[1 - k] * rate * (1. - briefs[k].1.min(0.25) * 0.48)
                            / (tech[k] * gear[k]).max(0.15)
                            + world::rand(&mut self.rng))
                            as u64)
                            .min(total)
                            .min(self.cities[sides[k]].n);
                        let mut seen = 0u64;
                        for j in 0..3 {
                            if !contact[j] {
                                continue;
                            }
                            let next = seen + groups[k][j];
                            let casualties = (next as u128 * dead as u128 / total as u128
                                - seen as u128 * dead as u128 / total as u128)
                                as u64;
                            groups[k][j] -= casualties;
                            w.forces[k][j] -= casualties;
                            field.commands[k].casualties[j] += casualties;
                            seen = next;
                        }
                        losses[k] = dead;
                        w.losses[k] += dead;
                        let city = &mut self.cities[sides[k]];
                        city.n -= dead;
                        city.losses += dead;
                    }
                    for k in 0..2 {
                        register.apply_losses(
                            k,
                            &postings[sector][k],
                            quarter,
                            initial[k],
                            groups[k],
                            contact,
                        );
                    }
                }
                line.steps.push(Step {
                    position: line.position,
                    remaining: groups.map(|g| g.into_iter().sum()),
                    wings: groups,
                    loss: losses,
                });
            }
            register.reports.insert(line.edge, briefs.map(|b| b.0));
            for j in 0..3 {
                let weight = (line.deployed[0][j] + line.deployed[1][j]) as f64;
                net[j] += (line.position - before) * weight;
                weights[j] += weight;
            }
            if !route_only && line.active && (line.position >= 0.83 || line.position <= 0.17) {
                let k = usize::from(line.position < 0.5);
                if line.supply[k] > 0.15 && deployed[k] > 0 {
                    let v = line.edge[1 - k];
                    if !self.cities.iter().any(|c| c.n > 0 && c.tile == v) {
                        advances.push((v, k, line.via[1 - k]));
                        // Keep the final quarter on the recorded edge until the next survey.
                    }
                }
            }
        }
        for j in 0..3 {
            if weights[j] > 0. && contact[j] {
                w.fronts[j] = (w.fronts[j] + 0.52 * net[j] / weights[j]).clamp(limit, 1.);
            }
        }
        let mut taken = BTreeSet::new();
        for (v, k, former) in advances {
            if !taken.insert(v) {
                continue;
            }
            if self.front.held.get(&v).is_some_and(|h| h.sides != sides) {
                continue;
            }
            let liberated = self.front.held.remove(&v).is_some();
            if !liberated {
                self.front.held.insert(
                    v,
                    Hold {
                        sides,
                        home: sides[k],
                        former,
                        started: w.started,
                        since: self.year,
                    },
                );
            }
            self.land_note(
                sides[k],
                v,
                "Occupation",
                format!(
                    "{} {} region {v}. Its industry changed hands",
                    country_name(nations[k]),
                    if liberated { "recovered" } else { "occupied" }
                ),
            );
        }
        self.service.rolls.insert(sides, register);
        self.front.charts.insert(sides, chart);
    }

    pub(crate) fn campaign_memory(
        &mut self,
        w: &Campaign,
        nations: Pair,
        winner: usize,
        annexed: bool,
        terms: &str,
        negotiated: bool,
    ) {
        let key = pair(nations[0], nations[1]);
        self.front.memory.insert(
            key,
            Memory {
                end: self.year,
                losses: w.losses.iter().sum(),
                terms: terms.into(),
                resentment: if negotiated {
                    0.02
                } else if annexed {
                    0.28
                } else {
                    0.13
                },
                names: w.sides.map(|i| self.cities[i].name.clone()),
            },
        );
        let mut taken = vec![];
        self.front.held.retain(|&v, h| {
            if h.sides != w.sides {
                return true;
            }
            if annexed && h.home == w.sides[winner] {
                taken.push(v);
            }
            false
        });
        for v in taken {
            if let Some(d) = self.marches.districts.get_mut(&v) {
                d.home = w.sides[winner];
                d.nation = nations[winner];
                d.strength = 60;
                d.isolated = 0;
            }
        }
    }
    pub fn chart(&self, w: &Campaign, detail: bool) -> Value {
        let Some(c) = self
            .front
            .charts
            .get(&w.sides)
            .filter(|c| c.start == w.started && c.year == self.year)
        else {
            return Value::Null;
        };
        let lines: Vec<_> = c
            .lines
            .iter()
            .map(|line| {
                if detail {
                    let mut data = json!(line);
                    if let Some(book) = self
                        .service
                        .rolls
                        .get(&w.sides)
                        .filter(|r| r.start == w.started && r.year == c.year)
                    {
                        data["brief"] = json!(book.reports.get(&line.edge));
                    }
                    data
                } else {
                    json!([line.edge, line.position, line.active])
                }
            })
            .collect();
        // Adjacent edge crossings belong to the same triangle. Connect
        // them on the viewer instead of drawing independent tangent bars.
        let connect = |edges: &[Pair]| {
            let ids = edges
                .iter()
                .enumerate()
                .map(|(i, &e)| (e, i))
                .collect::<BTreeMap<_, _>>();
            edges
                .iter()
                .map(|&[a, b]| {
                    let mut neighbors = Vec::new();
                    for &t in &self.tiles[a].near {
                        if self.tiles[b].near.contains(&t) {
                            if let Some(&j) = ids.get(&[a, t]).or_else(|| ids.get(&[t, b])) {
                                neighbors.push(j);
                            }
                        }
                    }
                    neighbors
                })
                .collect::<Vec<_>>()
        };
        let current = c.lines.iter().map(|l| l.edge).collect::<Vec<_>>();
        json!({"register":self.service.rolls.get(&w.sides).is_some_and(|r|r.start==w.started&&r.year==c.year),"trains":self.service.trains.report(w,self.year),"neighbors":connect(&current),"original":connect(&c.prior),"lines":lines,"year":c.year,"goals":c.applied,"gear":c.gear,"assignments":c.posted,"pending":c.assignments,"orders":c.goals,"shared":self.front.shared_border(w),"strength":c.strength,"prior":c.prior,"weapons":c.gear.each_ref().map(|g|KIT[g.tier])})
    }
    pub fn front_report(&self) -> Value {
        let past: Vec<_> = self
            .front
            .memory
            .iter()
            .rev()
            .filter(|(_, m)| self.year.saturating_sub(m.end) <= 120)
            .map(|(k, v)| json!([k, v]))
            .collect();
        let labor = self.wartime_labor();
        let towns=self.living.places.iter().enumerate().filter(|(i,p)|labor[*i]<1.||p.displaced>0||p.veterans>0).map(|(i,p)| (i,json!({"veterans":p.veterans,"displaced":p.displaced,"last":p.lastwar,"labor":labor[i],"damage":self.cities[i].damage}))).collect::<BTreeMap<_,_>>();
        json!({"held":self.front.held,"memory":past,"kits":KIT,"towns":towns})
    }
    pub(crate) fn unit_order(&mut self, i: usize, cmd: &str) -> Result<(), String> {
        let mut order = cmd.split('/');
        let purpose = order.next().unwrap_or("");
        let mut read = || {
            order
                .next()
                .and_then(|s| s.parse::<usize>().ok())
                .ok_or("Invalid order")
        };
        let (started, rival, index, unit) = (read()? as u64, read()?, read()?, read()?);
        let key = if self.front.charts.contains_key(&[i, rival]) {
            [i, rival]
        } else {
            [rival, i]
        };
        if i == rival
            || !self
                .wars
                .iter()
                .any(|w| w.sides == key && w.started == started)
        {
            return Err("Campaign ended".into());
        }
        let c = self
            .front
            .charts
            .get_mut(&key)
            .ok_or("Awaiting the first report")?;
        let side = usize::from(i == key[1]);
        if c.year != self.year
            || c.start != started
            || index > c.lines.len()
            || order.next().is_some()
        {
            return Err("The front has changed".into());
        }
        match purpose {
            "Goal" => c.goals[side] = index,
            "Post"
                if self
                    .service
                    .rolls
                    .get(&key)
                    .filter(|b| b.start == started)
                    .map_or(
                        (unit / 3) < c.strength[side][unit % 3].div_ceil(600) as usize,
                        |b| b.active(side, unit),
                    ) =>
            {
                if index == 0 {
                    c.assignments[side].remove(&unit);
                } else {
                    c.assignments[side].insert(unit, c.lines[index - 1].edge);
                }
            }
            "Auto" => {
                c.assignments[side].clear();
                c.goals[side] = 0;
            }
            _ => return Err("Select a standing battalion".into()),
        }
        let action = if purpose == "Auto" {
            "Restored autonomous command".into()
        } else if purpose == "Goal" {
            format!("Main effort assigned to sector {index}")
        } else {
            format!("Battalion {} ordered to sector {index}", unit + 1)
        };
        self.land_note(i, self.cities[i].tile, "Command", action);
        Ok(())
    }
    pub(crate) fn wartime_labor(&self) -> Vec<f64> {
        let mut labor = vec![1.; self.cities.len()];
        for w in &self.wars {
            for (k, &i) in w.sides.iter().enumerate() {
                let absent = w.forces[k].iter().sum::<u64>() as f64
                    / (self.cities[i].n.max(1) as f64 * 0.55);
                labor[i] *= 1. - absent.min(0.7);
            }
        }
        for col in &self.service.trains.columns {
            if col.ended.is_none() {
                labor[col.from] *= 1.
                    - (col.count as f64 / (self.cities[col.from].n.max(1) as f64 * 0.55)).min(0.6);
            }
        }
        for h in self.front.held.values() {
            labor[h.former] = (labor[h.former] * 0.98).max(0.25);
        }
        labor
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn battlefield_preserves_wings_across_orders_replay_and_reload() {
        let mut s = Sim::new(721);
        let v = s.cities[0].tile;
        let u = s.tiles[v].near[0];
        s.cities[1].tile = u;
        for x in std::iter::once(v).chain(s.tiles[v].near.clone()) {
            s.tiles[x].h = 60.;
        }
        s.act("Conflict", v).unwrap();
        let [a, b] = s.wars[0].sides;
        for i in [a, b] {
            s.cities[i].n = 70000;
        }
        s.year = 1;
        s.map_fronts();
        let mut w = s.wars[0].clone();
        let key = pair(s.cities[a].nation, s.cities[b].nation);
        assert!(s.front.edges.contains_key(&key));
        let mut field = Theater::plan(&s, &w);
        let extra = s.tiles[v]
            .near
            .iter()
            .copied()
            .find(|&i| i != u && s.tiles[u].near.contains(&i))
            .unwrap();
        let mut edges = vec![[v, u], [v, extra]];
        if s.cities[a].nation > s.cities[b].nation {
            for e in &mut edges {
                e.reverse();
            }
        }
        s.front.edges.insert(key, edges);
        let before = [[1251, 733, 237], [510, 311, 1240]];
        w.forces = before;
        w.supply = [1.; 2];
        s.frontier_combat(&mut w, &mut field, [true; 3], [1.; 2], 0.);
        let snap = s.chart(&w, true);
        assert_eq!(snap["neighbors"][0][0], 1);
        for side in 0..2 {
            for j in 0..3 {
                let lines = snap["lines"].as_array().unwrap();
                let sum = |last: bool| {
                    lines
                        .iter()
                        .map(|l| {
                            if last {
                                l["steps"][3]["wings"][side][j].as_u64().unwrap()
                            } else {
                                l["deployed"][side][j].as_u64().unwrap()
                            }
                        })
                        .sum::<u64>()
                };
                assert_eq!(sum(false), before[side][j]);
                assert_eq!(sum(true), w.forces[side][j]);
                assert_eq!(sum(true) + field.commands[side].casualties[j], sum(false));
            }
        }
        s.wars[0] = w.clone();
        assert!(s.wartime_labor()[a] < 1.);
        assert!(s.unit_order(a, &format!("Post/0/{b}/3/0")).is_err());
        s.unit_order(a, &format!("Post/0/{b}/2/0")).unwrap();
        assert_eq!(s.chart(&w, true)["assignments"], snap["assignments"]);
        let mut db = crate::db::Db::open(":memory:");
        db.save(&mut s);
        let mut restored = db.load(721);
        assert_eq!(restored.chart(&w, true), s.chart(&w, true));
        restored.front.edges = s.front.edges.clone();
        restored.year += 1;
        restored.frontier_combat(&mut w, &mut field, [true; 3], [1.; 2], 0.);
        let next = restored.chart(&w, true);
        assert_eq!(next["assignments"][0]["0"], next["lines"][1]["edge"]);
        let posted = &restored.service.rolls[&w.sides].armies[0][0];
        assert_eq!(posted.sector, 1);
        assert_eq!(
            posted.opening,
            s.service.rolls[&w.sides].armies[0][0].standing()
        );
        assert!(next["lines"][1]["deployed"][0][0].as_u64().unwrap() >= u64::from(posted.opening));
    }
    #[test]
    fn issued_equipment_beats_a_paper_upgrade() {
        let old = Armory::default();
        let mut new = Armory {
            tier: 6,
            training: 1.,
            ready: 1.,
            ..Default::default()
        };
        assert_eq!(old.factor(), new.factor());
        new.issue = 1.;
        assert!(new.factor() > old.factor());
        new.ready = 0.;
        assert_eq!(old.factor(), new.factor());
    }
}
