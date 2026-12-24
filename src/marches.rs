//! Rural districts have a sponsoring town, a supply connection and a civil authority.
//! Rural workers remain in the town census until a village becomes independent.
use crate::{
    corridors::GOODS,
    diplomacy::{country_name, pair},
    sim::*,
    war::Campaign,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet, VecDeque};

#[derive(Default, Serialize, Deserialize)]
pub struct Marches {
    pub districts: BTreeMap<usize, District>,
    pub plans: BTreeMap<usize, Plan>,
    pub disputes: BTreeMap<usize, Dispute>,
    sponsored: BTreeSet<usize>,
    pub past: Vec<Note>,
    #[serde(skip)]
    pub harvest: Vec<f64>,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct District {
    pub home: usize,
    pub nation: usize,
    pub via: usize,
    pub strength: u8,
    pub kind: u8,
    pub road: bool,
    pub founded: u64,
    pub closed: u64,
    pub isolated: u8,
    pub hands: u32,
}
#[derive(Serialize, Deserialize)]
pub struct Plan {
    pub aim: String,
    pub reason: String,
    pub target: usize,
    pub since: u64,
    pub status: String,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Dispute {
    pub buyer: usize,
    pub seller: usize,
    pub ore: usize,
    pub since: u64,
    pub stage: u8,
}
#[derive(Serialize, Deserialize)]
pub struct Note {
    pub year: u64,
    pub town: usize,
    pub tile: usize,
    pub subject: String,
    pub text: String,
}
impl Sim {
    pub(crate) fn land_note(&mut self, i: usize, v: usize, kind: &str, text: String) {
        record(
            &mut self.events,
            self.year,
            &self.cities[i],
            kind,
            text.clone(),
        );
        let list = &mut self.marches.past;
        list.push(Note {
            year: self.year,
            town: i,
            tile: v,
            subject: kind.into(),
            text,
        });
        if list.len() > 240 {
            list.remove(0);
        }
    }
    pub(crate) fn can_settle(&self, i: usize, v: usize) -> bool {
        let n = self.cities[i].nation;
        self.marches
            .districts
            .get(&v)
            .is_none_or(|d| d.nation == n && d.closed <= self.year)
            && self.transit_owner(v).is_none_or(|k| k == n)
    }
    pub(crate) fn site_value(&self, i: usize, v: usize, dist: u16) -> i32 {
        let t = &self.tiles[v];
        let c = &self.cities[i];
        let ore = self.survey(v);
        let mine = if ore.is_some() && self.shortage(i) == ore {
            6.
        } else if ore.is_some() {
            0.8
        } else {
            0.
        };
        let port = if t.near.iter().any(|&k| self.tiles[k].h <= 0.) && !self.has_port(i) {
            1.1
        } else {
            0.
        };
        let food = t.resources()[0] * (if c.food < 1.1 { 4. } else { 1.4 });
        let value = self.network.appeal(v) * 1.3
            + mine
            + port
            + food
            + t.rain
            + t.forest * 0.6
            + if t.river { 1.1 } else { 0. }
            - (t.h / 2600.).min(2.)
            - 0.095 * f64::from(dist);
        (value * 100.) as i32
    }
    pub fn land_totals(&self) -> [usize; 4] {
        let claims = self.corridor_claims();
        let viable = |v: usize| self.tiles[v].h > 0. && self.tiles[v].temp(self.year) > -8.;
        [
            self.tiles
                .iter()
                .enumerate()
                .filter(|&(v, _)| viable(v))
                .count(),
            claims.iter().filter(|[v, _]| viable(*v)).count(),
            claims
                .iter()
                .filter(|[v, _]| {
                    viable(*v)
                        && self.marches.districts.get(v).is_none_or(|d| {
                            d.strength >= 50 && d.isolated == 0 && d.closed <= self.year
                        })
                })
                .count(),
            self.marches.disputes.len(),
        ]
    }
    pub fn land_report(&self) -> Value {
        let m = &self.marches;
        let sites: Vec<_> = m
            .districts
            .iter()
            .map(|(&v, d)| {
                json!([
                    v, d.home, d.via, d.kind, d.strength, d.road, d.founded, d.closed, d.isolated,
                    d.hands, d.nation
                ])
            })
            .collect();
        json!({"sites":sites,"plans":m.plans,"disputes":m.disputes,"past":m.past,"totals":self.land_totals(),"sponsored":m.sponsored})
    }
    pub fn land_order(&mut self, i: usize, cmd: &str) -> Result<(), String> {
        let n = self.cities[i].nation;
        match cmd {
            "Sponsor" => {
                if self.marches.sponsored.contains(&i) {
                    return Err("Already funded".into());
                }
                if !self.realms.spend(n, 1.) {
                    return Err("Needs one treasury unit".into());
                }
                self.marches.sponsored.insert(i);
                self.land_note(
                    i,
                    self.cities[i].tile,
                    "Frontier",
                    "Funded an extra expedition for the next suitable site".into(),
                );
            }
            "Mediate" => {
                let (&v, r) = self
                    .marches
                    .disputes
                    .iter()
                    .filter(|(_, r)| {
                        [r.seller, r.buyer]
                            .iter()
                            .any(|&k| self.cities[k].nation == n)
                    })
                    .min_by_key(|(_, r)| r.since)
                    .ok_or("No open resource dispute")?;
                let (a, b) = (self.cities[r.buyer].nation, self.cities[r.seller].nation);
                if self.opponents().contains(&pair(a, b)) {
                    return Err("Negotiate peace before mediating".into());
                }
                if !self.diplomacy.protected(a, b) {
                    self.establish(
                        a,
                        b,
                        "Non-aggression",
                        "Mediation resolved a resource claim",
                    );
                }
                self.marches.disputes.remove(&v);
                self.land_note(
                    i,
                    v,
                    "Mediation",
                    format!("Settled the claim on region {v}"),
                );
            }
            _ => return Err("Unknown land order".into()),
        }
        Ok(())
    }
    pub fn rebuild_harvest(&mut self) {
        let mut h = vec![0.; self.cities.len()];
        for (&tile, d) in &self.marches.districts {
            if !self.front.occupied(tile)
                && d.isolated == 0
                && d.kind == 0
                && d.closed <= self.year
                && self.tiles[tile].h > 0.
            {
                h[d.home] += self.network.share(tile, d.via) * 0.009 * f64::from(d.strength) / 100.;
            }
        }
        self.marches.harvest = h;
    }
    pub(crate) fn land_year(&mut self) {
        if self.year % 6 != 0 {
            return;
        }
        let y = self.year;
        // A ship may have founded a town earlier in this same turn.
        if self.living.places.len() != self.cities.len() {
            self.prepare();
        }
        let mut map = std::mem::take(&mut self.marches.districts);
        let mut owners = vec![None; self.tiles.len()];
        let mut distance = vec![u16::MAX; self.tiles.len()];
        let mut queue = VecDeque::new();
        let mut count = vec![0u64; self.cities.len()];
        let mut staff = count.clone();
        let mut active = 0;
        for (i, c) in self.cities.iter().enumerate().filter(|(_, c)| c.n > 0) {
            map.remove(&c.tile);
            owners[c.tile] = Some(i);
            distance[c.tile] = 0;
            queue.push_back((c.tile, i));
            active += 1;
        }
        let caps = self.capitals();
        map.retain(|&v, d| {
            if self.tiles[v].h <= 0. {
                return false;
            }
            if self.cities[d.home].n == 0 {
                if let Some(k) = caps[d.nation] {
                    d.home = k;
                } else {
                    return false;
                }
            }
            if self.cities[d.home].nation != d.nation {
                if let Some(k) = caps[d.nation] {
                    d.home = k;
                } else {
                    d.nation = self.cities[d.home].nation;
                    d.strength = d.strength.min(40);
                }
            }
            true
        });
        // Find actual connections to a town of the same country. A closed
        // district can isolate an entire branch until another route is built.
        while let Some((v, i)) = queue.pop_front() {
            let nation = self.cities[i].nation;
            for &u in &self.tiles[v].near {
                if distance[u] != u16::MAX {
                    continue;
                }
                let Some(d) = map.get_mut(&u) else { continue };
                if d.nation != nation || d.closed > y || self.front.occupied(u) {
                    continue;
                }
                d.home = i;
                d.via = v;
                d.isolated = 0;
                owners[u] = Some(i);
                distance[u] = distance[v] + 1;
                queue.push_back((u, i));
            }
        }
        let mut lost = vec![];
        for (&v, d) in &mut map {
            let i = d.home;
            count[i] += 1;
            d.hands = d
                .hands
                .min((self.cities[i].n / 3).saturating_sub(staff[i]).min(120) as u32);
            staff[i] += u64::from(d.hands);
            if distance[v] == u16::MAX {
                d.isolated = d.isolated.saturating_add(6);
                d.strength = d.strength.saturating_sub(17);
                if d.isolated >= 36 && d.closed <= y && !self.front.occupied(v) {
                    lost.push(v);
                }
                continue;
            }
            let p = &mut self.living.places[i];
            if !d.road && p.reserve[1] >= 0.35 && self.cities[i].wealth > 0.12 && y > d.founded {
                d.road = true;
                p.reserve[1] -= 0.35;
                self.cities[i].wealth -= 0.12;
            }
            let support = if d.road { 12 } else { 5 };
            d.strength = (d.strength.saturating_add(support)).min(100);
            if p.grievance > 0.8 && distance[v] > 6 {
                d.strength = d.strength.saturating_sub(14);
            }
        }
        for v in lost {
            let d = map.remove(&v).unwrap();
            let i = d.home;
            if self.cities[i].n > 2500
                && d.hands >= 16
                && d.founded + 48 < y
                && self.can_expand(active)
            {
                let n = u64::from(d.hands);
                self.cities[i].n -= n;
                self.found(v, n, Some(i));
                let k = self.cities.len() - 1;
                self.cities[k].nation = k;
                self.prepare_pioneers();
                self.record_parent(i, false);
                active += 1;
                self.land_note(
                    i,
                    v,
                    "Independence",
                    format!(
                        "{} proclaimed independence after 36 years without a supply road",
                        self.cities[k].name
                    ),
                );
            } else {
                self.land_note(
                    i,
                    v,
                    "Abandonment",
                    format!(
                        "Region {v} lost its last supply connection. Its workers returned home"
                    ),
                );
            }
        }
        self.marches.districts = map;
        self.expand_districts(owners, distance, count, staff, active);
        self.resolve_disputes();
        self.rebuild_harvest();
    }

    fn expand_districts(
        &mut self,
        owners: Vec<Option<usize>>,
        distance: Vec<u16>,
        count: Vec<u64>,
        staff: Vec<u64>,
        mut active: usize,
    ) {
        let y = self.year;
        let len = self.living.places.len().min(count.len());
        let mut bids = BTreeMap::<usize, Vec<(i32, usize, usize)>>::new();
        let mut sites = vec![vec![]; len];
        for (u, &i) in owners.iter().enumerate() {
            if let Some(i) = i.filter(|&i| i < len) {
                sites[i].push(u);
            }
        }
        let mut planned = BTreeSet::new();
        let mut pending: BTreeSet<_> = self
            .marches
            .disputes
            .values()
            .map(|r| self.cities[r.buyer].nation)
            .collect();
        for i in 0..len {
            let c = &self.cities[i];
            let a = c.nation;

            let sponsor = self.marches.sponsored.contains(&i);
            if c.n < 300
                || c.wealth < 0.1
                || c.damage > 0.75
                || staff[i] + 16 > c.n / 3
                || c.food < 0.35
            {
                continue;
            }
            let demand = self.shortage(i);
            let mut choices = Vec::new();
            let mut rival = None;
            let mut capacity = 0;
            let mut village = None;
            for &u in &sites[i] {
                let d = distance[u];
                if let Some(post) = self.marches.districts.get(&u) {
                    if post.strength >= 75
                        && post.road
                        && post.founded + (if self.network.appeal(u) > 1.4 { 36 } else { 60 }) <= y
                        && (d >= 3 || self.network.appeal(u) > 1.4)
                        && self.tiles[u].temp(y) > -8.
                        && village.is_none_or(|(old, tile)| {
                            d as f64 + self.network.appeal(u) * 3.
                                > old as f64 + self.network.appeal(tile) * 3.
                        })
                    {
                        village = Some((d, u));
                    }
                    if post.strength < 42 || (d > 5 && !post.road) {
                        continue;
                    }
                }
                for &v in &self.tiles[u].near {
                    let t = &self.tiles[v];
                    if t.h <= 0. || t.temp(y) < -12. || t.h > 3900. && !c.tech.contains(&8) {
                        continue;
                    }
                    if let Some(k) =
                        owners[v].or_else(|| self.marches.districts.get(&v).map(|site| site.home))
                    {
                        if k < len
                            && self.cities[k].nation != a
                            && !self.diplomacy.free_trade(a, self.cities[k].nation)
                            && !pending.contains(&a)
                            && demand.is_some()
                            && self.survey(v) == demand
                            && self.marches.districts.contains_key(&v)
                            && !self.marches.disputes.contains_key(&v)
                        {
                            rival = Some((v, k));
                        }
                        continue;
                    }
                    if !self.can_settle(i, v) {
                        continue;
                    }
                    capacity += 1;
                    let score = self.site_value(i, v, d)
                        + if sponsor { 250 } else { 0 }
                        + if t
                            .near
                            .iter()
                            .any(|&t| owners[t].is_some_and(|k| self.cities[k].nation != a))
                        {
                            40
                        } else {
                            0
                        };
                    choices.push((score, v, u));
                }
            }
            if let (Some(ore), Some((v, k))) = (demand, rival) {
                if self.cities[k].n > 0
                    && !self.opponents().contains(&pair(a, self.cities[k].nation))
                {
                    self.marches.disputes.insert(
                        v,
                        Dispute {
                            buyer: i,
                            seller: k,
                            ore,
                            since: y,
                            stage: 0,
                        },
                    );
                    pending.insert(a);
                    record(
                        &mut self.events,
                        y,
                        c,
                        "Negotiation",
                        format!(
                            "Sought a {} supply contract from {} for region {v}",
                            GOODS[ore], self.cities[k].name
                        ),
                    );
                }
            }
            let budget = (c.n as f64).sqrt() as u64;
            let allowance = (budget / 2 + 3).min(95 + 5 * c.era() as u64);
            let ready = staff[i] + 32 <= c.n / 3 && count[i] < allowance && capacity > 0;
            if ready {
                choices.sort_unstable_by(|a, b| b.cmp(a));
                let (score, v, u) = choices[0];
                bids.entry(v).or_default().push((score, i, u));
            }
            if c.n > 9000
                && (count[i] >= 16 || !ready)
                && village.is_some()
                && (i as u64 * 13 + y / 6) % 83 == 0
                && self.can_expand(active)
            {
                let v = village.unwrap().1;
                let n = (self.cities[i].n / 11).clamp(550, 3500);
                self.cities[i].n -= n;
                self.marches.districts.remove(&v);
                self.found(v, n, Some(i));
                self.prepare_pioneers();
                self.record_parent(i, false);
                active += 1;
                self.land_note(
                    i,
                    v,
                    "Charter",
                    format!(
                        "{} became a town with {n} settlers from {}",
                        self.cities.last().unwrap().name,
                        self.cities[i].name
                    ),
                );
            }
        }
        for (v, mut offers) in bids {
            offers.sort_unstable_by(|a, b| b.cmp(a));
            let (_, i, via) = offers[0];
            let c = &self.cities[i];
            let a = c.nation;
            let sponsor = self.marches.sponsored.remove(&i);
            let ore = self.survey(v);
            let rival = offers
                .iter()
                .skip(1)
                .find(|(_, k, _)| self.cities[*k].nation != a);
            let gate = rival.is_some()
                || self.tiles[v]
                    .near
                    .iter()
                    .any(|&k| owners[k].is_some_and(|j| self.cities[j].nation != a));
            let kind = if gate {
                2
            } else if ore.is_some() {
                1
            } else if self.tiles[v].forest > 0.7 {
                3
            } else {
                0
            };
            let purpose = match kind {
                1 => format!("Survey {} deposits", GOODS[ore.unwrap()]),
                2 => "Secure the frontier".into(),
                3 => "Open a timber camp".into(),
                _ => "Expand farmland".into(),
            };
            let reason = if gate {
                "A rival is approaching this border"
            } else if ore.is_some() && ore == self.shortage(i) {
                "Local industry needs a reliable supplier"
            } else if c.food < 1.1 {
                "Harvests are under pressure"
            } else {
                "New work for growing communities"
            };
            if planned.insert(a) && !pending.contains(&a) {
                self.marches.plans.insert(
                    a,
                    Plan {
                        aim: purpose.clone(),
                        reason: reason.into(),
                        target: v,
                        since: y,
                        status: format!("Survey party from {}", c.name),
                    },
                );
            }
            let hands = (c.n / 90)
                .clamp(12, 80)
                .min((c.n / 3).saturating_sub(staff[i])) as u32;
            let p = &mut self.living.places[i];
            let tools = p.reserve[4].min(0.08);
            p.reserve[4] -= tools;
            p.reserve[0] -= p.reserve[0].min(0.16);
            let road = p.reserve[1] >= 0.22;
            if road {
                p.reserve[1] -= 0.22;
            }
            self.cities[i].wealth -= 0.1;
            let district = District {
                home: i,
                via,
                nation: a,
                kind,
                strength: if sponsor {
                    80
                } else if tools >= 0.06 {
                    46
                } else {
                    34
                },
                road,
                founded: y,
                closed: 0,
                isolated: 0,
                hands,
            };
            self.marches.districts.insert(v, district);
            if let Some(&(_, k, _)) = rival {
                if let Some(ore) = ore {
                    if !pending.contains(&self.cities[k].nation) && k < self.living.places.len() {
                        self.marches.disputes.insert(
                            v,
                            Dispute {
                                buyer: k,
                                seller: i,
                                ore,
                                since: y,
                                stage: 0,
                            },
                        );
                        pending.insert(self.cities[k].nation);
                    }
                }
            }
            self.land_note(
                i,
                v,
                "Frontier",
                format!("{purpose} · {hands} workers assigned to region {v} via {via}"),
            );
        }
    }
    fn resolve_disputes(&mut self) {
        let y = self.year;
        let wars = self.opponents();
        for (v, mut r) in std::mem::take(&mut self.marches.disputes) {
            let (i, j, k) = (r.buyer, r.seller, r.ore);
            let (c, d) = (&self.cities[i], &self.cities[j]);
            let (a, b) = (c.nation, d.nation);
            if a == b
                || c.n == 0
                || d.n == 0
                || self.survey(v) != Some(k)
                || self.marches.districts.get(&v).is_none_or(|p| p.nation != b)
                || wars.contains(&pair(a, b))
            {
                continue;
            }
            let good = GOODS[k];
            let partner = country_name(b);
            let leader = &self.living.places[i].leader;
            let patience = leader.traits[3];
            let force = leader.traits[2];
            let good_terms = self.diplomacy.protected(a, b) || self.diplomacy.free_trade(a, b);
            let anger = self.diplomacy.hostile(a, b) || self.diplomacy.trust(a, b) < -20;
            let blocked = c.embargo > y || d.embargo > y || self.diplomacy.sanctioned(a, b);
            let can_fight = c.peace < y
                && d.peace < y
                && !self.demilitarized(i, j)
                && !good_terms
                && force > 0.43
                && c.n * 4 > d.n
                && self.living.places[i].grievance < 0.72;
            let mut keep = true;
            let mut headline = "Negotiation";
            let text = if r.since == y {
                format!("Requested {} access from {partner}", good)
            } else if !blocked
                && (!anger || good_terms)
                && self.journey(i, j).is_some()
                && (good_terms || patience + 0.3 > force)
            {
                let amount = self.barter(i, j, k);
                if !good_terms {
                    self.establish(
                        a,
                        b,
                        "Trade bloc",
                        "A shared mining contract eased border pressure",
                    );
                }
                keep = false;
                if amount > 0. {
                    format!("Negotiated {good} access with {partner} at region {v}. Ordered {amount:.2} units for delivery")
                } else {
                    format!("Negotiated {good} access with {partner} at region {v}. Waiting for available stock")
                }
            } else if r.stage == 0 {
                r.stage = 1;
                format!("{partner} has not granted access. Pressed a claim for {good}")
            } else if !can_fight {
                keep = false;
                format!(
                    "Withdrew the {} claim against {partner} to avoid escalation",
                    good
                )
            } else if r.stage == 1 {
                r.stage = 2;
                headline = "Raid";
                self.marches.districts.get_mut(&v).unwrap().closed = y + 8;
                self.living.places[j].grievance = (self.living.places[j].grievance + 0.1).min(1.);
                self.establish(
                    a,
                    b,
                    "Rivalry",
                    "An unresolved mining concession prompted a raid",
                );
                format!("A frontier raid halted {} extraction for eight years", good)
            } else {
                keep = false;
                if force > 0.62
                    && !self
                        .wars
                        .iter()
                        .any(|w| w.sides.contains(&i) || w.sides.contains(&j))
                    && self.invasion(i, j).is_some()
                {
                    let cause = format!("{good} access in region {v} after failed negotiations");
                    self.wars.push(Campaign::new(
                        i,
                        j,
                        &self.cities[i],
                        &self.cities[j],
                        &cause,
                        y,
                        &mut self.events,
                    ));
                    format!("Mobilized against {partner} over {good}")
                } else {
                    format!("Withdrew after a costly confrontation with {partner}")
                }
            };
            self.marches.plans.insert(
                a,
                Plan {
                    aim: format!("Secure {good}"),
                    reason: format!("Competing with {partner} for a surveyed deposit"),
                    target: v,
                    since: r.since,
                    status: text.clone(),
                },
            );
            if y != r.since {
                self.land_note(i, v, headline, format!("{text} · Region {v}"));
            }
            if keep {
                self.marches.disputes.insert(v, r);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stranded_workers_become_a_new_town_without_creating_people() {
        let mut s = Sim::new(721);
        s.year = 120;
        s.cities[0].n = 9000;
        let v = (0..s.tiles.len())
            .find(|&v| {
                s.tiles[v].h > 0.
                    && s.cities
                        .iter()
                        .all(|c| c.tile != v && !s.tiles[v].near.contains(&c.tile))
            })
            .unwrap();
        let n = s.population();
        s.marches.districts.insert(
            v,
            District {
                home: 0,
                nation: s.cities[0].nation,
                via: v,
                strength: 30,
                kind: 0,
                road: false,
                founded: 1,
                closed: 0,
                isolated: 30,
                hands: 32,
            },
        );
        s.land_year();
        assert_eq!(s.population(), n);
        let c = s.cities.iter().find(|c| c.tile == v).unwrap();
        assert_eq!(c.n, 32);
        assert_ne!(c.nation, s.cities[0].nation);
        assert!(!s.marches.districts.contains_key(&v));
    }
    #[test]
    fn loading_a_pre_survey_world_does_not_backfill_land() {
        let mut s = Sim::new(721);
        s.year = 2651;
        let mut db = crate::db::Db::open(":memory:");
        db.save(&mut s);
        db.0.execute("DELETE FROM world WHERE id IN (8,9)", [])
            .unwrap();
        let mut copy = db.load(23);
        assert_eq!(s.population(), copy.population());
        assert!(copy.marches.districts.is_empty());
        copy.land_year();
        assert!(copy.marches.districts.is_empty());
    }
}
