//! Country records are indexed by permanent founder ID, provinces by town ID.
//! The office, public funds and charter survive a change of capital.
use crate::{
    diplomacy::{country_name, pair},
    world::rand,
    *,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Default, Serialize, Deserialize)]
pub struct Realms {
    houses: Vec<House>,
    provinces: Vec<Province>,
    bonds: BTreeMap<[usize; 2], Bond>,
    relics: Vec<Relic>,
}
#[derive(Default, Serialize, Deserialize)]
struct House {
    funds: f64,
    income: f64,
    outlay: f64,
    rate: u8,
    law: u8,
    charter: u8,
    since: u64,
    legitimacy: f64,
    incumbent: String,
    dynasty: String,
    party: String,
    term: u64,
    seat: Option<usize>,
    crisis: u64,
    claimant: Option<usize>,
    votes: [u32; 4],
}
#[derive(Serialize, Deserialize)]
struct Province {
    loyalty: f64,
    paid: f64,
    governor: String,
    home: usize,
    autonomy: bool,
    grant: f64,
    movement: u8,
}
#[derive(Default, Serialize, Deserialize)]
struct Bond {
    met: u64,
    wedding: u64,
    dispute: u64,
    site: Option<usize>,
    grievance: f64,
    families: String,
}
#[derive(Serialize, Deserialize)]
struct Relic {
    origin: usize,
    keeper: usize,
    year: u64,
    unearthed: bool,
}
impl Province {
    fn align(&mut self, id: usize, nation: usize) {
        if self.home != nation {
            self.home = nation;
            self.loyalty = if id == nation { 0.86 } else { 0.38 };
            self.autonomy = false;
            self.movement = 0;
            self.paid = 0.;
            self.grant = 0.;
        }
    }
}
const PARTIES: [&str; 4] = [
    "Civic league",
    "Merchant guild",
    "Temple council",
    "Frontier guard",
];
const LAWS: [&str; 4] = ["Relief", "Public works", "Schools", "Defense"];
const CHARTERS: [&str; 4] = ["Customary", "Crown", "Republic", "Federation"];
const FLAGS: [[&str; 3]; 8] = [
    ["#204367", "#eedca3", "#c3534f"],
    ["#246559", "#f1c76e", "#f8f4ea"],
    ["#743642", "#f4bc68", "#f2ece1"],
    ["#3e5183", "#88cebf", "#f5e7c7"],
    ["#31424d", "#db8c45", "#f8f1da"],
    ["#664579", "#f3cd88", "#def1ec"],
    ["#1c636e", "#c3ddde", "#f99d46"],
    ["#a14c3b", "#153e4d", "#ffda98"],
];
impl Realms {
    pub fn research_support(&self, i: usize) -> f64 {
        let province = &self.provinces[i];
        if self.houses[province.home].law == 2 {
            1. + province.grant.min(0.25)
        } else {
            1.
        }
    }
    pub fn balance(&self, n: usize) -> f64 {
        self.houses.get(n).map_or(0., |h| h.funds)
    }
    pub fn tax(&mut self, n: usize, amount: f64) {
        if let Some(h) = self
            .houses
            .get_mut(n)
            .filter(|_| amount > 0. && amount.is_finite())
        {
            h.funds += amount;
            h.income += amount;
        }
    }
    pub fn spend(&mut self, n: usize, amount: f64) -> bool {
        if let Some(h) = self
            .houses
            .get_mut(n)
            .filter(|h| amount >= 0. && h.funds >= amount)
        {
            h.funds -= amount;
            h.outlay += amount;
            true
        } else {
            false
        }
    }
    pub fn affinity(&self, a: usize, b: usize, y: u64) -> f64 {
        let accord =
            if self.houses[a].charter == self.houses[b].charter && self.houses[a].charter != 0 {
                0.05
            } else {
                0.
            };
        accord
            + self.bonds.get(&pair(a, b)).map_or(0., |r| {
                (if r.wedding > y { 0.29 } else { 0. })
                    - (if r.dispute > y { 0.46 } else { 0. })
                    - r.grievance
            })
    }
}
impl Sim {
    pub(crate) fn reconcile_provinces(&mut self) {
        for (i, (p, c)) in self
            .realms
            .provinces
            .iter_mut()
            .zip(&self.cities)
            .enumerate()
        {
            if c.n > 0 {
                p.align(i, c.nation);
            }
        }
    }
    pub fn prepare_realms(&mut self) {
        let r = &mut self.realms;
        while r.houses.len() < self.cities.len() {
            let i = r.houses.len();
            let c = &self.cities[i];
            let p = &self.living.places[i];
            r.provinces.push(Province {
                loyalty: 0.8,
                paid: 0.,
                home: c.nation,
                governor: p.leader.name.clone(),
                movement: 0,
                autonomy: false,
                grant: 0.,
            });
            r.houses.push(House {
                rate: 8,
                legitimacy: 0.72,
                since: c.founded,
                incumbent: p.leader.name.clone(),
                dynasty: p.leader.house.clone(),
                party: p.leader.party.clone(),
                term: self.year + 12,
                seat: (i == c.nation && c.n > 0).then_some(i),
                ..House::default()
            });
            r.relics.push(Relic {
                origin: i,
                keeper: i,
                year: c.founded,
                unearthed: false,
            });
        }
    }
    fn form(&self, n: usize, count: usize, pop: u64) -> &'static str {
        match self.realms.houses[n].charter {
            3 => "Federation",
            2 => "Republic",
            1 if count >= 8 => "Empire",
            1 => "Kingdom",
            _ if count >= 8 => "Empire",
            _ if count >= 3 => "Kingdom",
            _ if pop >= 50000 => "City-state",
            _ if pop >= 500 => "Chiefdom",
            _ => "Clan",
        }
    }
    // Only confirmed neighbours seed border disputes. Long-range bonds can
    // also originate with trade, expeditions and diplomatic interventions.
    pub fn boundary_council(&mut self, borders: impl Iterator<Item = ([usize; 2], [usize; 2])>) {
        for ([a, b], [i, j]) in borders {
            let y = self.year;
            let trust = self.diplomacy.trust(a, b);
            let r = self.realms.bonds.entry([a, b]).or_insert_with(|| Bond {
                met: y,
                ..Default::default()
            });
            if r.dispute <= y && (trust < -35 || self.cities[i].claim.max(self.cities[j].claim) > y)
            {
                r.dispute = y + 30;
                r.site = Some(j);
                r.grievance = (r.grievance + 0.06).min(0.4);
                self.cities[i].claim = y + 30;
                record(
                    &mut self.events,
                    y,
                    &self.cities[i],
                    "Border dispute",
                    format!(
                        "{} disputed the frontier at {} with {} after talks stalled",
                        country_name(a),
                        self.cities[j].name,
                        country_name(b)
                    ),
                );
            } else if r.wedding <= y
                && trust >= 55
                && self.diplomacy.allied(a, b)
                && (y / 10 + a as u64 + b as u64) % 11 == 0
            {
                self.marriage(i, j);
            }
        }
    }
    fn marriage(&mut self, i: usize, j: usize) {
        let (a, b) = (self.cities[i].nation, self.cities[j].nation);
        let r = self.realms.bonds.entry(pair(a, b)).or_insert_with(|| Bond {
            met: self.year,
            ..Default::default()
        });
        r.wedding = self.year + 60;
        r.families = format!(
            "{} and {}",
            self.living.places[i].leader.house, self.living.places[j].leader.house
        );
        r.grievance *= 0.5;
        for k in [i, j] {
            record(
                &mut self.events,
                self.year,
                &self.cities[k],
                "Royal marriage",
                format!(
                    "The houses of {} joined by marriage. Their pact lasts until {}",
                    r.families, r.wedding
                ),
            );
        }
    }
    fn unite(&mut self, a: usize, b: usize) -> Result<(), String> {
        let Some(i) = self.capital_of(a) else {
            return Err("Missing capital".into());
        };
        let Some(j) = self.capital_of(b) else {
            return Err("Missing partner".into());
        };
        if a == b
            || !self.diplomacy.allied(a, b)
            || self.diplomacy.trust(a, b) < 45
            || self.wars.iter().any(|w| {
                w.sides
                    .iter()
                    .any(|&k| [a, b].contains(&self.cities[k].nation))
            })
        {
            return Err("Union requires two allies at peace with at least 45 trust".into());
        }
        let msg = format!(
            "{} and {} united under a federal charter with the capital at {}",
            country_name(a),
            country_name(b),
            self.cities[i].name
        );
        for k in [i, j] {
            record(
                &mut self.events,
                self.year,
                &self.cities[k],
                "Union",
                msg.clone(),
            )
        }
        let funds = self.realms.balance(b);
        self.realms.spend(b, funds);
        self.realms.tax(a, funds);
        self.realms.houses[a].charter = 3;
        for (k, c) in self
            .cities
            .iter_mut()
            .enumerate()
            .filter(|(_, c)| c.nation == b && c.n > 0)
        {
            c.nation = a;
            let p = &mut self.realms.provinces[k];
            p.home = a;
            p.autonomy = true;
            p.loyalty = 0.8;
        }
        Ok(())
    }
    pub fn realm_year(&mut self) {
        let year = self.year;
        let seats = self.capitals();
        let mut members = vec![Vec::new(); self.cities.len()];
        for (i, c) in self.cities.iter().enumerate().filter(|(_, c)| c.n > 0) {
            members[c.nation].push(i)
        }
        for h in &mut self.realms.houses {
            h.income = 0.;
            h.outlay = 0.;
        }
        let mut uprisings = Vec::new();
        for (a, seat) in seats.iter().enumerate() {
            let Some(i) = *seat else {
                self.realms.houses[a].seat = None;
                continue;
            };
            let list = &members[a];
            let h = &mut self.realms.houses[a];
            if h.seat != Some(i) {
                let lost = h.seat.is_some();
                h.seat = Some(i);
                if lost {
                    h.legitimacy *= 0.72;
                    h.term = year;
                } else {
                    h.since = year;
                    h.legitimacy = 0.66;
                    h.term = year;
                }
                record(
                    &mut self.events,
                    year,
                    &self.cities[i],
                    "Capital",
                    format!(
                        "{} seated its government at {}{}",
                        country_name(a),
                        self.cities[i].name,
                        if lost {
                            " after losing its former seat"
                        } else {
                            ""
                        }
                    ),
                );
            }
            let mut votes = [0u32; 4];
            let mut least = i;
            for &k in list {
                let c = &mut self.cities[k];
                let p = &mut self.realms.provinces[k];
                let l = &mut self.living.places[k];
                let ambition = l.leader.traits[2];
                p.align(k, a);
                if p.governor != l.leader.name {
                    p.governor.clone_from(&l.leader.name)
                }
                let rate = h.rate as f64 * 0.01 * if p.autonomy { 0.5 } else { 1. };
                p.paid = (c.wealth * 0.025).min(0.55 + c.trade + c.district.output) * rate;
                p.grant = 0.;
                c.wealth -= p.paid;
                h.funds += p.paid;
                h.income += p.paid;
                let target =
                    0.37 + 0.31 * l.trust + 0.3 * h.legitimacy + if p.autonomy { 0.22 } else { 0. }
                        - 0.27 * l.grievance
                        - 0.16 * l.strain
                        - rate
                        - 0.14 * ambition
                        - 0.24 * c.damage
                        - 0.20 * self.politics.courts[k].resistance;
                p.loyalty = if k == i {
                    1.
                } else {
                    (p.loyalty * 0.925 + target * 0.075).clamp(0., 1.)
                };
                if k != i && p.loyalty < 0.3 {
                    p.movement = p.movement.saturating_add(1)
                } else {
                    p.movement = p.movement.saturating_sub(1)
                }
                if p.movement >= 10 && k != i {
                    uprisings.push((k, i));
                    p.movement = 0;
                }
                let party = PARTIES
                    .iter()
                    .position(|&v| v == l.leader.party)
                    .unwrap_or(0);
                votes[party] += 1 + (c.n as f64).log10() as u32;
                if p.loyalty < self.realms.provinces[least].loyalty {
                    least = k
                }
            }
            h.votes = votes;
            let ruler = &self.living.places[i].leader;
            let election = h.charter == 2 || h.charter == 3;
            if year >= h.term || (!election && h.incumbent != ruler.name) {
                let majority = (0..4).max_by_key(|&k| votes[k]).unwrap();
                let choice = if election {
                    *list
                        .iter()
                        .filter(|&&k| self.living.places[k].leader.party == PARTIES[majority])
                        .max_by_key(|&&k| self.cities[k].n)
                        .unwrap_or(&i)
                } else {
                    i
                };
                let leader = &self.living.places[choice].leader;
                if leader.name != h.incumbent {
                    if !election
                        && least != i
                        && h.dynasty != leader.house
                        && (h.legitimacy < 0.48 || self.realms.provinces[least].loyalty < 0.46)
                        && h.crisis <= year
                    {
                        h.crisis = year + 6;
                        h.claimant = Some(least);
                        record(
                            &mut self.events,
                            year,
                            &self.cities[i],
                            "Succession crisis",
                            format!(
                                "{} contested the accession of {}. {} may secede in six years",
                                self.realms.provinces[least].governor,
                                leader.name,
                                self.cities[least].name
                            ),
                        );
                    }
                    if (list.len() > 1 || election) && h.seat.is_some() {
                        record(
                            &mut self.events,
                            year,
                            &self.cities[i],
                            "National succession",
                            format!(
                                "{} succeeded {} as head of {} for the {}",
                                leader.name,
                                h.incumbent,
                                country_name(a),
                                leader.party
                            ),
                        );
                    }
                    h.incumbent.clone_from(&leader.name);
                    h.dynasty.clone_from(&leader.house);
                    h.party.clone_from(&leader.party);
                }
                if election {
                    h.law = [2, 1, 0, 3][majority]
                }
                h.term = year + if election { 8 } else { 24 };
            }
            if h.crisis > 0 && h.crisis <= year {
                if let Some(k) = h
                    .claimant
                    .take()
                    .filter(|&k| k != i && self.cities[k].nation == a && self.cities[k].n > 0)
                {
                    if self.realms.provinces[k].loyalty < 0.48 {
                        uprisings.push((k, i));
                    } else {
                        record(
                            &mut self.events,
                            year,
                            &self.cities[i],
                            "Succession",
                            format!(
                                "{} accepted the new government and renounced its claim",
                                self.cities[k].name
                            ),
                        );
                    }
                }
                h.crisis = 0;
            }
            // A national budget redistributes actual revenue across provinces.
            let budget = (h.income * 0.68 + h.funds * 0.01).min(h.funds) / list.len() as f64;
            for &k in list {
                let l = &mut self.living.places[k];
                let p = &mut self.realms.provinces[k];
                let c = &mut self.cities[k];
                let grant = budget.min(h.funds);
                h.funds -= grant;
                h.outlay += grant;
                p.grant = grant;
                match h.law {
                    1 => l.infrastructure = (l.infrastructure + grant * 0.028).min(1.),
                    2 => {
                        l.treasury += grant * 0.5;
                        c.secrecy = (c.secrecy - grant * 0.007).max(0.);
                    }
                    3 => l.fort = (l.fort + grant * 0.03).min(1.),
                    _ => {
                        l.treasury += grant;
                        l.grievance = (l.grievance - grant * 0.04).max(0.);
                    }
                }
            }
            let consent = list
                .iter()
                .map(|&k| self.realms.provinces[k].loyalty)
                .sum::<f64>()
                / list.len() as f64;
            h.legitimacy = (0.965 * h.legitimacy
                + 0.035 * (consent * 0.5 + self.living.places[i].trust * 0.5))
                .clamp(0., 1.);
        }
        for (k, i) in uprisings {
            if self.cities[k].nation != self.cities[i].nation
                || k == self.cities[k].nation
                || self.cities[k].n == 0
            {
                continue;
            }
            self.cities[k].reclaim_rule(k, &seats, &mut self.events, year);
            self.realms.provinces[k].movement = 0;
            self.politics.courts[k].resistance = 0.;
            self.living.places[k].occupied = 0;
            if !self
                .wars
                .iter()
                .any(|w| w.sides.contains(&i) || w.sides.contains(&k))
                && !self.demilitarized(i, k)
            {
                self.cities[i].peace = 0;
                self.cities[k].peace = 0;
                self.wars.push(crate::war::Campaign::new(
                    k,
                    i,
                    &self.cities[k],
                    &self.cities[i],
                    "a contested succession and provincial independence",
                    year,
                    &mut self.events,
                ));
            }
        }
        if year % 25 == 0 {
            for b in self.realms.bonds.values_mut() {
                b.grievance *= 0.82
            }
            let candidates: Vec<_> = self
                .realms
                .bonds
                .iter()
                .filter_map(|(&[left, right], r)| {
                    let [a, b] = if members[left].len() >= members[right].len() {
                        [left, right]
                    } else {
                        [right, left]
                    };
                    (r.wedding > year
                        && self.diplomacy.trust(a, b) > 75
                        && members[a].len() > members[b].len()
                        && !members[b].is_empty())
                    .then_some([a, b])
                })
                .collect();
            for [a, b] in candidates {
                if rand(&mut self.rng) < 0.08 {
                    let _ = self.unite(a, b);
                }
            }
        }
    }
}

impl Sim {
    pub fn remember_year(&mut self) {
        let y = self.year;
        let seats = self.capitals();
        // Trophies follow people rather than vanishing when control changes.
        let captured: BTreeSet<_> = self
            .events
            .iter()
            .rev()
            .take_while(|e| e.year == y)
            .filter_map(|e| (e.kind == "Conquest").then_some(e.tile))
            .collect();
        // Retain the people behind significant events, including after
        // population grouping. Professionals belong to a house for a career.
        if self.events.last().is_some_and(|e| e.year == y) {
            let towns: BTreeMap<_, _> = self
                .cities
                .iter()
                .enumerate()
                .map(|(i, c)| (c.tile, i))
                .collect();
            for e in self.events.iter_mut().rev().take_while(|e| e.year == y) {
                let Some(&i) = towns.get(&e.tile) else {
                    continue;
                };
                let c = &self.cities[i];
                let p = &self.living.places[i];
                let role = match e.kind.as_str() {
                    "Command" if e.text.contains(" gave ") => e
                        .text
                        .split_once(" gave ")
                        .and_then(|(_, s)| s.split_once(" command against "))
                        .map(|v| format!("General {}", v.0)),
                    "Expedition" if e.text.contains("Captain ") => e
                        .text
                        .split_once("Captain ")
                        .and_then(|(_, s)| s.split_once(" sailed"))
                        .map(|v| format!("Captain {}", v.0)),
                    "Landfall" => e
                        .text
                        .split_once(" · ")
                        .and_then(|(_, s)| s.split_once(" settled"))
                        .map(|v| format!("Captain {}", v.0)),
                    "Revolt" | "Civil war" | "National succession" | "Succession crisis" => {
                        Some(p.leader.name.clone())
                    }
                    "Discovery" | "Breakthrough" | "First contact" | "World wonder" => {
                        let scientist = e.kind != "First contact";
                        let given = ["Mira", "Avo", "Liv", "Kael", "May", "Sera", "Miho", "San"]
                            [(i + y as usize / 35) % 8];
                        Some(format!(
                            "{} {given} {} · {}",
                            if scientist { "Scholar" } else { "Merchant" },
                            p.leader.house,
                            y / 35 * 35
                        ))
                    }
                    _ => None,
                };
                if let Some(name) = role {
                    e.figure = Some((name, c.lineage, c.relic.clone()));
                }
            }
        }
        if captured.is_empty() {
            return;
        }
        for r in &mut self.realms.relics {
            let c = &self.cities[r.keeper];
            if !captured.contains(&c.tile) {
                continue;
            }
            if let Some(k) = seats[c.nation].filter(|&k| k != r.keeper) {
                let title = &self.cities[r.origin].relic;
                record(
                    &mut self.events,
                    y,
                    c,
                    "Artifact",
                    format!(
                        "{} was taken to {} after the siege",
                        title, self.cities[k].name
                    ),
                );
                r.keeper = k;
                r.year = y;
            }
        }
    }
    pub(crate) fn realm_command(&mut self, i: usize, j: usize, cmd: &str) -> Result<(), String> {
        let a = self.cities[i].nation;
        let b = self.cities[j].nation;
        let seat = self.capital_of(a).ok_or("No capital")?;
        let h = &mut self.realms.houses[a];
        if let Some(c) = CHARTERS.iter().position(|&s| s == cmd) {
            h.charter = c as u8;
            h.term = self.year + 1;
            self.living.places[seat].regime = match c {
                1 => "Crown",
                2 | 3 => "Republic",
                _ => "Council",
            }
            .into();
        } else if let Some(k) = LAWS.iter().position(|&s| s == cmd) {
            h.law = k as u8;
        } else {
            match cmd {
                "Cut tax" if h.rate > 4 => h.rate -= 4,
                "Raise tax" if h.rate < 28 => h.rate += 4,
                "Local rule" if i != seat => {
                    let p = &mut self.realms.provinces[i];
                    p.align(i, a);
                    p.autonomy = !p.autonomy;
                }
                "Settle crisis"
                    if h.claimant.is_some_and(|k| {
                        k != seat && self.cities[k].n > 0 && self.cities[k].nation == a
                    }) && h.crisis > self.year
                        && h.funds >= 1. =>
                {
                    let k = h.claimant.take().unwrap();
                    h.funds -= 1.;
                    h.outlay += 1.;
                    h.crisis = 0;
                    self.realms.provinces[k].loyalty = 0.78;
                    self.living.places[k].treasury += 1.;
                }
                "Royal marriage" if a != b && !self.opponents().contains(&pair(a, b)) => {
                    self.marriage(i, j)
                }
                "Unite" => self.unite(a, b)?,
                "Press claim" | "Renounce claim" if a != b => {
                    let pressing = cmd == "Press claim";
                    let border = self.control();
                    let choices = border.borders.get(&pair(a, b));
                    let edge = choices.and_then(|edges| {
                        edges
                            .iter()
                            .copied()
                            .map(|[u, v]| if a < b { [u, v] } else { [v, u] })
                            .min_by_key(|&[u, v]| (u != i, v != j, u, v))
                    });
                    if pressing && edge.is_none() {
                        return Err("Only a shared land frontier may be disputed".into());
                    }
                    let bond = self.realms.bonds.entry(pair(a, b)).or_insert_with(|| Bond {
                        met: self.year,
                        ..Default::default()
                    });
                    if let Some([ours, theirs]) = edge.filter(|_| pressing) {
                        bond.site = Some(theirs);
                        bond.dispute = self.year + 50;
                        self.cities[ours].claim = bond.dispute;
                        record(
                            &mut self.events,
                            self.year,
                            &self.cities[ours],
                            "Border dispute",
                            format!(
                                "{} pressed a claim on the frontier with {}",
                                country_name(a),
                                self.cities[theirs].name
                            ),
                        );
                    } else {
                        if let Some(edges) = choices {
                            for [u, v] in edges {
                                for k in [*u, *v] {
                                    if self.cities[k].claim == bond.dispute {
                                        self.cities[k].claim = 0
                                    }
                                }
                            }
                        }
                        bond.site = None;
                        bond.grievance = 0.;
                        bond.dispute = 0;
                    }
                }
                "Repatriate" => {
                    let r = self
                        .realms
                        .relics
                        .iter_mut()
                        .find(|r| r.keeper == i && r.origin != i && self.cities[r.origin].n > 0)
                        .ok_or("No displaced artifact with a living home")?;
                    r.keeper = r.origin;
                    r.year = self.year;
                    record(
                        &mut self.events,
                        self.year,
                        &self.cities[r.origin],
                        "Artifact",
                        format!(
                            "{} returned from {}",
                            self.cities[r.origin].relic, self.cities[i].name
                        ),
                    );
                }
                "Excavate" => {
                    let r = self
                        .realms
                        .relics
                        .iter_mut()
                        .find(|r| {
                            r.keeper == r.origin
                                && self.cities[r.origin].n == 0
                                && !r.unearthed
                                && (self.cities[r.origin].tile == self.cities[i].tile
                                    || self.tiles[self.cities[i].tile]
                                        .near
                                        .contains(&self.cities[r.origin].tile))
                        })
                        .ok_or("No unexcavated ruins in this or an adjacent region")?;
                    r.keeper = i;
                    r.year = self.year;
                    r.unearthed = true;
                    record(
                        &mut self.events,
                        self.year,
                        &self.cities[i],
                        "Archaeology",
                        format!(
                            "Recovered {} at the ruins of {}",
                            self.cities[r.origin].relic, self.cities[r.origin].name
                        ),
                    );
                }
                _ => {
                    return Err(
                        "This order needs a compatible government, treasury or partner".into(),
                    )
                }
            }
        }
        Ok(())
    }
    pub fn realm_report(&self) -> Value {
        let seats = self.capitals();
        let mut totals = vec![(0usize, 0u64); seats.len()];
        for c in self.cities.iter().filter(|c| c.n > 0) {
            totals[c.nation].0 += 1;
            totals[c.nation].1 += c.n
        }
        let countries:Vec<_>=seats.iter().enumerate().filter_map(|(a,&k)|{
            let i=k?;
            let h=&self.realms.houses[a];
            let name=country_name(a);
            let (count,pop)=totals[a];
            let form=self.form(a,count,pop);
            let motto=["By the tide we rise","Many hearths, one fire","From stone, endurance","Our bond is our strength","Fields before crowns","The stars guide us"][(a/3+self.tiles[self.cities[a].tile].habitat())%6];
            Some(json!({"id":a,"capital":i,"name":name,"form":form,"title":format!("{form} of {name}"),"colors":FLAGS[a%8],"symbol":(a/8+a)%6,"motto":motto,
                "law":LAWS[h.law as usize],"charter":CHARTERS[h.charter as usize],"since":h.since,"legitimacy":h.legitimacy,"rate":h.rate,"income":h.income,"outlay":h.outlay,"funds":h.funds,"leader":h.incumbent,"party":h.party,"term":h.term,"votes":h.votes,"crisis":h.crisis,"claimant":h.claimant,"house":h.dynasty}))
        }).collect();
        let bonds:Vec<_>=self.realms.bonds.iter().filter(|&(&[a,b],_)|seats[a].is_some()&&seats[b].is_some()).map(|(&[a,b],r)|json!({"a":a,"b":b,"met":r.met,"wedding":r.wedding,"dispute":r.dispute,"site":r.site,"families":r.families})).collect();
        let artifacts:Vec<_>=self.realms.relics.iter().map(|r|json!({"origin":r.origin,"keeper":r.keeper,"year":r.year,"title":self.cities[r.origin].relic,"unearthed":r.unearthed})).collect();
        json!({"countries":countries,"provinces":self.realms.provinces,"bonds":bonds,"artifacts":artifacts})
    }
}
#[derive(Deserialize)]
pub struct Order {
    tab: String,
    i: usize,
    to: Option<usize>,
    cmd: String,
    year: u64,
    revision: u64,
}

pub async fn order(
    State(g): State<Shared>,
    Json(req): Json<Order>,
) -> Result<Json<Value>, (StatusCode, String)> {
    let mut g = g.lock().unwrap();
    let s = &mut g.s;
    let i = req.i;
    let j = req.to.unwrap_or(i);
    if (req.year, req.revision) != (s.year, s.revision)
        || [i, j]
            .iter()
            .any(|&k| s.cities.get(k).is_none_or(|c| c.n == 0))
    {
        return Err((
            StatusCode::CONFLICT,
            "The world changed. Review the current town before issuing orders.".into(),
        ));
    }
    let cmd = &req.cmd;
    match req.tab.as_str() {
        "nation" | "heritage" => s.realm_command(i, j, cmd),
        "forces" => s.force_command(i, j, cmd),
        "corridors" => s.corridor_command(i, j, cmd),
        "frontiers" => s.frontier_command(i, cmd),
        "lands" => s.land_order(i, cmd),
        "line" => s.unit_order(i, cmd),
        _ => Err("Unknown office".into()),
    }
    .map_err(|e| (StatusCode::BAD_REQUEST, e))?;
    s.revision += 1;
    let target = if i != j {
        format!(" with {}", s.cities[j].name)
    } else {
        String::new()
    };
    if !matches!(req.tab.as_str(), "lands" | "line") {
        record(
            &mut s.events,
            s.year,
            &s.cities[i],
            "Divine Event",
            format!(
                "Council order for {} · {cmd}{target}",
                country_name(s.cities[i].nation)
            ),
        );
    }
    s.prepare_corridors();
    s.refresh_geography();
    s.align_armies();
    s.reconcile(false);
    s.milestones();
    g.save();
    Ok(Json(g.snapshot()))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn provincial_tax_and_redistribution_balance_the_books() {
        let mut s = Sim::new(721);
        s.cities[2].nation = 0;
        s.cities[2].wealth = 110.;
        s.realm_command(0, 0, "Raise tax").unwrap();
        s.realm_command(2, 2, "Local rule").unwrap();
        s.realm_command(0, 0, "Republic").unwrap();
        let before = s.cities[0].wealth + s.cities[2].wealth;
        s.year = 1;
        s.realm_year();
        let h = &s.realms.houses[0];
        let l = &s.realms.provinces[2];
        assert!(l.autonomy && l.paid > 0. && l.grant > 0.);
        assert_eq!((h.rate, h.charter, h.term), (12, 2, 9));
        assert!((h.income - h.outlay - h.funds).abs() < 1e-8);
        assert!((s.cities[0].wealth + s.cities[2].wealth + h.income - before).abs() < 1e-8);
        assert!(!s.realms.spend(0, 1000.));
    }
    #[test]
    fn seceded_claimants_cannot_take_an_office_settlement() {
        let mut s = Sim::new(721);
        let h = &mut s.realms.houses[0];
        h.funds = 4.;
        h.crisis = 9;
        h.claimant = Some(3);
        assert!(s.realm_command(0, 0, "Settle crisis").is_err());
        assert_eq!(s.realms.balance(0), 4.);
        s.cities[3].nation = 0;
        s.realm_command(0, 0, "Settle crisis").unwrap();
        assert_eq!(s.realms.balance(0), 3.);
    }
    #[test]
    fn a_claim_targets_the_frontier_from_either_capital() {
        let mut s = Sim::new(721);
        let a = s.cities[2].tile;
        let b = s.tiles[a].near[0];
        s.tiles[a].h = 100.;
        s.tiles[b].h = 100.;
        s.cities[2].nation = 0;
        s.cities[3].tile = b;
        s.cities[3].nation = 1;
        for c in &mut s.cities[..4] {
            c.n = 100000;
        }
        assert!(s.realm_command(0, 7, "Press claim").is_err());
        for (x, y, u, v) in [(0, 1, 2, 3), (1, 0, 3, 2)] {
            s.realm_command(x, y, "Press claim").unwrap();
            assert_eq!(s.realms.bonds[&[0, 1]].site, Some(v));
            assert_eq!(s.cities[u].claim, 50);
            assert_eq!(s.cities[x].claim, 0);
            s.realm_command(x, y, "Renounce claim").unwrap();
            assert_eq!(s.cities[u].claim, 0);
        }
    }
    #[test]
    fn union_preserves_the_public_purse_and_the_receiving_seat() {
        let mut s = Sim::new(721);
        s.realms.tax(3, 12.5);
        s.realms.tax(0, 3.);
        assert!(s.realm_command(3, 0, "Unite").is_err());
        s.establish(3, 0, "Alliance", "Ambassadors met");
        s.realm_command(3, 0, "Royal marriage").unwrap();
        assert!(s.realms.affinity(0, 3, s.year) > 0.);
        s.realm_command(3, 0, "Unite").unwrap();
        assert_eq!(s.capital_of(3), Some(3));
        assert_eq!(s.capital_of(0), None);
        assert_eq!(s.realms.balance(3), 15.5);
        assert_eq!(s.realms.balance(0), 0.);
        assert!(s.realms.provinces[0].autonomy);
    }
}
