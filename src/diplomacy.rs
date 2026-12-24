use crate::*;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
type Pair = [usize; 2];
pub(crate) fn pair(a: usize, b: usize) -> Pair {
    [a.min(b), a.max(b)]
}

use crate::{
    geography::{air_km, Control},
    travel::{can_invade, Journey},
};
#[cfg(test)]
const EARTH_KM: f64 = 6371.;

// Derived from inhabited sites, never stored in a save or mistaken for a signed treaty.
#[derive(Serialize)]
struct Neighbor {
    a: usize,
    b: usize,
    towns: Pair,
    km: u32,
    border: bool,
    trust: i16,
    #[serde(skip_serializing_if = "Option::is_none")]
    journey: Option<Journey>,
    #[serde(skip)]
    influence: f64,
}

#[derive(Default, Serialize, Deserialize)]
pub struct Diplomacy {
    ties: BTreeMap<Pair, Tie>,
    groups: Vec<League>,
    offers: Vec<Offer>,
    pub forces: BTreeMap<Pair, Coalition>,
}
#[derive(Serialize, Deserialize, Clone)]
struct Tie {
    a: usize,
    b: usize,
    kind: String,
    trust: i16,
    since: u64,
    until: u64,
    tribute: f64,
}
impl Tie {
    fn subject(&self) -> bool {
        matches!(self.kind.as_str(), "Vassal" | "Puppet" | "Protectorate")
    }
    fn defense(&self) -> bool {
        self.subject() || self.kind == "Alliance"
    }
    fn friendly(&self) -> bool {
        self.defense()
            || matches!(
                self.kind.as_str(),
                "Non-aggression" | "Secret pact" | "Trade bloc" | "Truce"
            )
    }
}
#[derive(Serialize, Deserialize)]
struct League {
    name: String,
    kind: String,
    members: Vec<usize>,
    since: u64,
    resolution: String,
}
#[derive(Serialize, Deserialize)]
struct Offer {
    a: usize,
    b: usize,
    terms: String,
    due: u64,
    cession: Option<usize>,
}
#[derive(Default, Serialize, Deserialize, Clone)]
pub struct Coalition {
    a: usize,
    b: usize,
    started: u64,
    sides: Pair,
    allies: [Vec<usize>; 2],
    proxies: [Vec<usize>; 2],
    pub troops: [u64; 2],
    aid: [f64; 2],
}
#[derive(Serialize, Default)]
struct Nation {
    id: usize,
    capital: usize,
    pop: u64,
    economy: f64,
    military: u64,
    cities: usize,
    name: String,
}
impl Diplomacy {
    fn get(&self, a: usize, b: usize) -> Option<&Tie> {
        self.ties.get(&pair(a, b))
    }
    pub fn allied(&self, a: usize, b: usize) -> bool {
        self.get(a, b).is_some_and(Tie::defense)
    }
    pub fn sanctioned(&self, a: usize, b: usize) -> bool {
        self.get(a, b).is_some_and(|t| t.kind == "Sanctions")
    }
    pub fn hostile(&self, a: usize, b: usize) -> bool {
        self.get(a, b)
            .is_some_and(|t| matches!(t.kind.as_str(), "Cold war" | "Sanctions" | "Rivalry"))
    }
    pub fn protected(&self, a: usize, b: usize) -> bool {
        self.get(a, b).is_some_and(Tie::friendly)
    }
    pub fn free_trade(&self, a: usize, b: usize) -> bool {
        self.get(a, b).is_some_and(|t| t.kind == "Trade bloc")
            || a != b
                && self.groups.iter().any(|g| {
                    g.kind == "Customs union" && g.members.contains(&a) && g.members.contains(&b)
                })
    }
    pub(crate) fn trust(&self, a: usize, b: usize) -> i16 {
        self.get(a, b).map_or(0, |t| t.trust)
    }
    fn sovereign(&self, n: usize) -> bool {
        !self.ties.values().any(|r| r.b == n && r.subject())
    }
    fn can_rule(&self, a: usize, b: usize) -> bool {
        self.sovereign(a)
            && !self
                .ties
                .values()
                .any(|r| r.subject() && (r.a == b || (r.b == b && r.a != a)))
    }
}

// A nation ID is the permanent index of its founding settlement. Derive
// country names from that ID alone so old saves, revolts and lost capitals
// agree without storing new fields or advancing the simulation RNG.
pub(crate) fn country_name(id: usize) -> String {
    const ROOTS: [&str; 32] = [
        "Ald", "Byn", "Cal", "Dov", "Eld", "Fir", "Gar", "Hav", "Ith", "Jor", "Kas", "Lys", "Mir",
        "Nad", "Ost", "Pav", "Ren", "Sar", "Tal", "Var", "Auz", "Riv", "Zor", "Sov", "Dav", "Myr",
        "Sav", "Kor", "Dor", "Erd", "Nar", "Fen",
    ];
    const ENDS: [&str; 32] = [
        "eria", "ara", "enna", "adia", "enor", "ovia", "akar", "ion", "essa", "aros", "alas",
        "avir", "una", "idia", "amor", "istan", "edor", "ora", "eth", "avia", "arae", "une",
        "assa", "eron", "ia", "ana", "ovar", "uria", "aina", "amir", "emar", "anor",
    ];
    // Fixed-length stems and a different ending on each pass give 1,024
    // unique names. A new cycle is possible with manually founded towns.
    let root = id % ROOTS.len();
    let row = id / ROOTS.len();
    let end = (row + 13 * root) % ENDS.len();
    let mut name = format!("{}{}", ROOTS[root], ENDS[end]);
    if row >= ENDS.len() {
        name.push_str(&format!(" {}", 1 + row / ENDS.len()));
    }
    name
}

impl Sim {
    // The main town keeps the seat. If lost, use the most populous
    // surviving town, breaking ties in founding order.
    fn seat_rank(&self, i: usize) -> (bool, u64, std::cmp::Reverse<usize>) {
        let c = &self.cities[i];
        (i == c.nation, c.n, std::cmp::Reverse(i))
    }
    pub(crate) fn capital_of(&self, nation: usize) -> Option<usize> {
        let founder = self.cities.get(nation)?;
        if founder.nation == nation && founder.n > 0 {
            return Some(nation);
        }
        (0..self.cities.len())
            .filter(|&i| self.cities[i].nation == nation && self.cities[i].n > 0)
            .max_by_key(|&i| self.seat_rank(i))
    }
    pub(crate) fn capitals(&self) -> Vec<Option<usize>> {
        let mut caps = vec![None; self.cities.len()];
        for (i, c) in self.cities.iter().enumerate() {
            if c.n > 0 && caps[c.nation].is_none_or(|k| self.seat_rank(i) > self.seat_rank(k)) {
                caps[c.nation] = Some(i)
            }
        }
        caps
    }
    fn nation_id(&self, sides: Pair) -> Pair {
        sides.map(|i| self.cities[i].nation)
    }
    // A campaign has two city endpoints, but shuts every route between its nations.
    pub(crate) fn opponents(&self) -> BTreeSet<Pair> {
        self.wars
            .iter()
            .filter_map(|w| {
                let [a, b] = self.nation_id(w.sides);
                (a != b).then(|| pair(a, b))
            })
            .collect()
    }
    fn fighting(&self, a: usize, b: usize) -> bool {
        self.wars.iter().any(|w| {
            let [x, y] = self.nation_id(w.sides);
            pair(x, y) == pair(a, b)
        })
    }
    #[cfg(test)]
    fn neighbors(&self) -> BTreeMap<Pair, Neighbor> {
        self.contacts(&self.control())
    }

    fn contacts(&self, control: &Control) -> BTreeMap<Pair, Neighbor> {
        self.rank_contacts(control, true)
    }
    fn rank_contacts(&self, control: &Control, prune: bool) -> BTreeMap<Pair, Neighbor> {
        let mut closest = BTreeMap::<Pair, Neighbor>::new();
        let cost = |n: &Neighbor| n.journey.as_ref().map_or(u32::MAX, |j| j.cost);
        // Border pairs come directly from the cut edges drawn on the globe.
        // Use the easiest actual crossing even if another pair of their towns
        // is closer as the crow flies, e.g. across a strait.
        let mut leaders = vec![Vec::<(u32, usize)>::new(); self.cities.len()];
        let mut consider = |[a, b]: Pair, towns: Pair, border: bool, range: f64, lower: f64| {
            if prune && !border {
                // All traversable edges cost at least 0.60 per km. A new
                // route cannot affect the result if BOTH governments already
                // have three cheaper peers, or this pair has a better path.
                // Keep ties for the normal distance and town-ID tie breaks.
                if [a, b]
                    .iter()
                    .all(|&k| leaders[k].len() == 3 && lower > leaders[k][2].0 as f64)
                    || closest.get(&[a, b]).is_some_and(|n| lower > cost(n) as f64)
                {
                    return;
                }
            }
            let [i, j] = towns;
            let journey = self.journey(i, j);
            if !border && journey.as_ref().is_none_or(|r| r.cost as f64 > range) {
                return;
            }
            let km = air_km(
                &self.tiles[self.cities[i].tile],
                &self.tiles[self.cities[j].tile],
            )
            .round() as u32;
            let n = Neighbor {
                a,
                b,
                towns,
                km,
                border,
                journey,
                trust: 0,
                influence: 0.,
            };
            if closest
                .get(&[a, b])
                .is_none_or(|e| (cost(&n), km, towns) < (cost(e), e.km, e.towns))
            {
                if prune && !border {
                    for (id, peer) in [(a, b), (b, a)] {
                        let list = &mut leaders[id];
                        list.retain(|&(_, other)| other != peer);
                        list.push((cost(&n), peer));
                        list.sort_unstable();
                        list.truncate(3);
                    }
                }
                closest.insert([a, b], n);
            }
        };
        for (&nations, towns) in &control.borders {
            for &pair in towns {
                consider(nations, pair, true, 0., 0.);
            }
        }

        // Beyond the border, only a messenger with a real traversable path
        // can establish local contact. The Cartesian sweep is just a prefilter.
        let mut sites: Vec<_> = self
            .cities
            .iter()
            .enumerate()
            .filter(|(_, c)| c.n > 0)
            .map(|(i, c)| {
                let travel = if c.tech.contains(&22) {
                    210.
                } else if c.tech.contains(&16) {
                    165.
                } else if c.tech.contains(&3) {
                    130.
                } else {
                    100.
                };
                (i, self.tiles[c.tile].p, c.reach_km(), travel)
            })
            .collect();
        sites.sort_unstable_by(|a, b| a.1[0].total_cmp(&b.1[0]).then(a.0.cmp(&b.0)));
        let scale = 1. / (6371. * 0.60);
        let span = (2. * sites.iter().map(|s| s.2).fold(0., f64::max) + 210.) * scale;
        let mut candidates = Vec::new();
        for (k, &(i, p, r, travel)) in sites.iter().enumerate() {
            let x = self.cities[i].nation;
            for &(j, q, t, reach) in &sites[k + 1..] {
                if q[0] - p[0] > span {
                    break;
                }
                let z = self.cities[j].nation;
                if x == z {
                    continue;
                }
                let range = r + t + f64::max(travel, reach);
                let squared = (2. * (1. - crate::world::dot(p, q))).max(0.);
                if squared > (range * scale).powi(2) {
                    continue;
                }
                let nations = pair(x, z);
                if !control.borders.contains_key(&nations) {
                    let lower = squared.sqrt() / scale;
                    candidates.push((lower, nations, if x < z { [i, j] } else { [j, i] }, range));
                }
            }
        }
        candidates.sort_unstable_by(|x, y| x.0.total_cmp(&y.0));
        for (lower, nations, towns, range) in candidates {
            consider(nations, towns, false, range, lower);
        }
        // Each government seeks three accessible contacts beyond its borders.
        // Either side may initiate contact, and every actual border is retained.
        let mut nearby: Vec<_> = closest
            .values()
            .filter(|n| !n.border)
            .map(|n| (cost(n), [n.a, n.b]))
            .collect();
        nearby.sort_unstable();
        let mut calls = vec![0; self.cities.len()];
        for (_, [a, b]) in nearby {
            if calls[a] >= 3 && calls[b] >= 3 {
                closest.remove(&[a, b]);
            }
            calls[a] += 1;
            calls[b] += 1;
        }
        for n in closest.values_mut() {
            let [i, j] = n.towns;
            let (x, z) = (&self.cities[i], &self.cities[j]);
            let (p, q) = (&self.living.places[i], &self.living.places[j]);
            let shortage = (1. - x.food.min(z.food)).clamp(0., 1.);
            let dispute = x.claim.max(z.claim) > self.year;
            let feud = self.politics.courts[i]
                .feud(j, self.year)
                .max(self.politics.courts[j].feud(i, self.year));
            let local = 0.22 + if p.creed == q.creed { 0.12 } else { 0. }
                - (x.culture - z.culture).abs() * 0.52
                - shortage * 0.65
                - feud * 0.48
                - if dispute { 0.92 } else { 0. }
                - if x.embargo.max(z.embargo) > self.year {
                    0.42
                } else {
                    0.
                };
            n.influence = local * if n.border { 1. } else { 0.4 };
            n.trust = self.diplomacy.get(n.a, n.b).map_or(
                (n.influence * n.journey.as_ref().map_or(0.2, |j| j.contact) * 34.)
                    .clamp(-100., 100.) as i16,
                |t| t.trust,
            );
        }
        closest
    }
    pub fn diplomacy_report(&self) -> Value {
        let caps = self.capitals();
        let mut nations: BTreeMap<usize, Nation> = BTreeMap::new();
        for (c, p) in self.cities.iter().zip(&self.living.places) {
            if c.n == 0 {
                continue;
            }
            let n = nations.entry(c.nation).or_insert_with(|| Nation {
                id: c.nation,
                name: country_name(c.nation),
                capital: caps[c.nation].unwrap(),
                ..Default::default()
            });
            n.cities += 1;
            n.pop += c.n;
            n.economy += c.wealth + p.treasury + c.trade * 10.;
            n.military += ((c.n as f64 * 0.05)
                * (0.6 + p.drill * 0.6 + p.fort * 0.15)
                * (1. + c.era().min(26) as f64 * 0.055)
                * (1. - c.damage * 0.6))
                .round() as u64;
        }
        let d = &self.diplomacy;
        let control = self.control();
        json!({"nations":nations.into_values().collect::<Vec<_>>(),"ties":d.ties.values().filter(|r|caps[r.a].is_some()&&caps[r.b].is_some()).collect::<Vec<_>>(),
        "neighbors":self.contacts(&control).into_values().collect::<Vec<_>>(), "control":control,
        "groups":d.groups,"offers":d.offers,"wars":self.wars.iter().filter_map(|w|d.forces.get(&w.sides)).collect::<Vec<_>>()})
    }
    fn dispatch(&mut self, a: usize, b: usize, kind: &str, msg: String) {
        for n in [a, b] {
            let Some(seat) = self.capital_of(n) else {
                continue;
            };
            record(
                &mut self.events,
                self.year,
                &self.cities[seat],
                kind,
                msg.clone(),
            );
            if a == b {
                break;
            }
        }
    }
    pub(crate) fn establish(&mut self, a: usize, b: usize, kind: &str, reason: &str) {
        let dispute = kind == "Rivalry" && !self.diplomacy.protected(a, b);
        let (trust, duration) = match kind {
            "Alliance" => (75, 100),
            "Non-aggression" => (42, 50),
            "Secret pact" => (50, 60),
            "Trade bloc" => (57, 80),
            "Protectorate" => (48, 90),
            "Vassal" => (19, 80),
            "Puppet" => (-15, 55),
            "Cold war" => (-65, 60),
            "Sanctions" => (-46, 30),
            "Truce" => (5, 25),
            _ => (-78, 45),
        };
        self.diplomacy.ties.insert(
            pair(a, b),
            Tie {
                a,
                b,
                kind: kind.into(),
                trust,
                since: self.year,
                until: self.year + duration,
                tribute: 0.,
            },
        );
        let (x, y) = (country_name(a), country_name(b));
        let msg = match kind {
            "Vassal" | "Protectorate" | "Puppet" => {
                format!("{y} became a {} of {x}", kind.to_lowercase())
            }
            "Sanctions" => format!("{x} closed its markets to {y}"),
            "Cold war" => format!("{x} and {y} began an arms race"),
            "Rivalry" if dispute => format!("{x} and {y} entered a rivalry"),
            "Rivalry" => format!("{x} broke with {y}"),
            _ => format!(
                "{x} and {y} agreed to a {} pact",
                match kind {
                    "Secret pact" => "secret",
                    "Alliance" => "defensive",
                    "Trade bloc" => "free trade",
                    "Truce" => "peace",
                    _ => "non-aggression",
                }
            ),
        };
        let label = match kind {
            "Sanctions" | "Cold war" => kind,
            "Rivalry" if dispute => "Negotiation",
            "Rivalry" => "Betrayal",
            _ => "Treaty",
        };
        self.dispatch(a, b, label, format!("{msg} for {duration} years. {reason}"));
    }
    fn refresh_routes(&mut self) {
        let opponents = self.opponents();
        let blocked = |i: usize, j: usize| {
            let (a, b) = (self.cities[i].nation, self.cities[j].nation);
            if opponents.contains(&pair(a, b)) {
                Some("War")
            } else if self.diplomacy.sanctioned(a, b) {
                Some("Sanctions")
            } else {
                None
            }
        };
        self.systems
            .recall(&mut self.living.places, |i, j| blocked(i, j).is_some());
        for r in &mut self.routes {
            let (i, j) = (r.a, r.b);
            let (a, b) = (self.cities[i].nation, self.cities[j].nation);
            let status = if let Some(closed) = blocked(i, j) {
                closed
            } else if self.cities[i].embargo > self.year || self.cities[j].embargo > self.year {
                "Blockade"
            } else if self.diplomacy.allied(a, b) {
                "Alliance"
            } else if self.diplomacy.free_trade(a, b)
                || self.systems.towns[i].pact_until > self.year
                || self.systems.towns[j].pact_until > self.year
            {
                "Free trade"
            } else {
                "Trade"
            };
            if status == "Sanctions" || status == "War" {
                r.flows = [0.; 5]
            }
            if r.status != status {
                r.status = status.into()
            }
        }
    }
    fn offer(&mut self, a: usize, b: usize, terms: &str, cession: Option<usize>) {
        self.diplomacy.offers.push(Offer {
            a,
            b,
            terms: terms.into(),
            due: self.year + 2,
            cession,
        });
        let note = cession.map_or(String::new(), |i| {
            format!(" including the transfer of {}", self.cities[i].name)
        });
        self.dispatch(
            a,
            b,
            "Negotiation",
            format!(
                "{} offered {} to {}{note}. A reply is due in year {}",
                country_name(a),
                terms,
                country_name(b),
                self.year + 2
            ),
        );
    }
    fn settle(&mut self, a: usize, b: usize, cession: Option<usize>, terms: &str) {
        let mut terms = terms.to_string();
        for w in std::mem::take(&mut self.wars) {
            let [x, y] = self.nation_id(w.sides);
            if pair(x, y) == pair(a, b) {
                for i in w.sides {
                    self.cities[i].peace = self.cities[i].peace.max(self.year + 10)
                }
                self.living.finished.push(w);
            } else {
                self.wars.push(w)
            }
        }
        // An offer can predate the loss of the original capital.
        if let Some(i) = cession.filter(|&i| {
            self.cities[i].nation == a && self.cities[i].n > 0 && self.capital_of(a) != Some(i)
        }) {
            self.cities[i].nation = b;
            if i == b {
                self.politics.courts[i].resistance = 0.;
                self.living.places[i].occupied = 0;
            } else {
                self.politics.courts[i].resistance = 0.48;
                self.living.places[i].occupied = self.year;
                self.politics.courts[i].enemy = country_name(b);
            }
            terms.push_str(&format!(
                " {} ceded {} to {}.",
                country_name(a),
                self.cities[i].name,
                country_name(b)
            ));
        }
        self.dispatch(
            a,
            b,
            "Settlement",
            format!(
                "{} and {} ended hostilities. {}",
                country_name(a),
                country_name(b),
                terms
            ),
        );
        self.establish(a, b, "Truce", "The delegations signed a ceasefire.");
        self.diplomacy
            .offers
            .retain(|o| pair(o.a, o.b) != pair(a, b));
    }
    // Two-year deliberations. Public trust and leadership affect the answer.
    fn negotiations(&mut self, caps: &[Option<usize>]) {
        let y = self.year;
        for o in std::mem::take(&mut self.diplomacy.offers) {
            let (a, b) = (o.a, o.b);
            let (Some(i), Some(j)) = (caps[a], caps[b]) else {
                continue;
            };
            if o.due > y {
                self.diplomacy.offers.push(o);
                continue;
            }
            let peace = o.terms == "Peace";
            if peace != self.fighting(a, b) {
                continue;
            }
            let p = &self.living.places[j];
            let m = if peace {
                0.25 + self.cities[j].damage
                    + p.strain * 0.4
                    + if o.cession.is_some() { 0.42 } else { 0. }
            } else {
                0.33 + self.diplomacy.trust(a, b) as f64 / 150. + self.cities[i].trade.min(0.2)
            };
            if rand01(&mut self.rng)
                < (m + p.leader.traits[3] * 0.24 - p.leader.traits[2] * 0.18).clamp(0.08, 0.98)
            {
                if peace {
                    self.settle(a, b, o.cession, "Peace talks succeeded.")
                } else {
                    self.establish(
                        a,
                        b,
                        &o.terms,
                        "The second delegation accepted the proposal.",
                    )
                }
            } else {
                self.dispatch(
                    a,
                    b,
                    "Negotiation",
                    format!(
                        "{} declined the {} offer from {}",
                        country_name(b),
                        o.terms,
                        country_name(a)
                    ),
                );
            }
        }
        let mut offers = vec![];
        for w in &self.wars {
            let age = y - w.started;
            if age != 6 && age != 12 {
                continue;
            }
            let [i, j] = w.sides;
            let (a, b) = (self.cities[i].nation, self.cities[j].nation);
            if a == b
                || self
                    .diplomacy
                    .offers
                    .iter()
                    .any(|o| pair(o.a, o.b) == pair(a, b))
            {
                continue;
            }
            let council =
                self.diplomacy.groups.iter().any(|g| {
                    g.kind == "Assembly" && g.members.contains(&a) && g.members.contains(&b)
                });
            let score = w.fronts.iter().sum::<f64>() / 3.;
            let (loser, other, city) = if score > 0.5 { (b, a, j) } else { (a, b, i) };
            let hurt = self.cities[city].damage;
            if council || hurt > 0.4 || rand01(&mut self.rng) < 0.16 {
                let cede =
                    ((score - 0.5).abs() > 0.14 && caps[loser] != Some(city)).then_some(city);
                offers.push((loser, other, cede));
            }
        }
        for (a, b, cession) in offers {
            if !self
                .diplomacy
                .offers
                .iter()
                .any(|o| pair(o.a, o.b) == pair(a, b))
            {
                self.offer(a, b, "Peace", cession)
            }
        }
    }

    pub fn foreign_year(&mut self) {
        let caps = self.capitals();
        let y = self.year;
        let mut expired = vec![];
        let mut breakaways = vec![];
        self.diplomacy.ties.retain(|_, t| {
            let (Some(i), Some(j)) = (caps[t.a], caps[t.b]) else {
                return false;
            };
            if t.until <= y {
                if !matches!(t.kind.as_str(), "Rivalry" | "Neutral") {
                    expired.push((t.a, t.b, t.kind.clone()))
                }
                return false;
            }
            if t.kind == "Cold war" {
                for k in [i, j] {
                    let c = &mut self.cities[k];
                    let p = &mut self.living.places[k];
                    let cost = c.wealth.min(0.03 + (c.n as f64).sqrt() * 0.002);
                    c.wealth -= cost;
                    p.drill = (p.drill + 0.026 * cost.min(1.)).min(1.);
                    p.fort = (p.fort + 0.012 * cost.min(1.)).min(1.);
                    p.grievance = (p.grievance + 0.004).min(1.);
                }
            }
            if t.subject() {
                let rate = match t.kind.as_str() {
                    "Vassal" => 0.009,
                    "Puppet" => 0.015,
                    _ => 0.002,
                };
                let tribute = self.cities[j].wealth * rate;
                self.cities[j].wealth -= tribute;
                self.cities[i].wealth += tribute;
                t.tribute += tribute;
                let (p, q) = if i < j {
                    let (l, r) = self.living.places.split_at_mut(j);
                    (&mut l[i], &mut r[0])
                } else {
                    let (l, r) = self.living.places.split_at_mut(i);
                    (&mut r[0], &mut l[j])
                };
                q.grievance = (q.grievance + rate * 0.7).min(1.);
                if t.kind == "Puppet" {
                    q.regime.clone_from(&p.regime);
                    q.toll = p.toll
                }
                if t.kind == "Protectorate" {
                    q.fort = (q.fort + 0.012).min(1.)
                }
                if q.grievance > 0.55 && rand01(&mut self.rng) < 0.04 {
                    breakaways.push((t.b, t.a));
                }
            }
            if t.kind == "Secret pact" && y > t.since + 5 && rand01(&mut self.rng) < 0.014 {
                t.kind = "Alliance".into();
                expired.push((t.a, t.b, "Exposed".to_string()));
            }
            true
        });
        for (a, b, kind) in expired {
            let reason = if kind == "Exposed" {
                "Spies exposed the secret pact. The alliance became public".to_string()
            } else {
                format!("{kind} expired")
            };
            self.dispatch(
                a,
                b,
                "Treaty",
                format!("{} and {} · {reason}", country_name(a), country_name(b)),
            );
        }
        for (a, b) in breakaways {
            self.establish(
                a,
                b,
                "Rivalry",
                "Tribute provoked a revolt against foreign control.",
            );
        }
        for g in &mut self.diplomacy.groups {
            g.members.retain(|&n| caps[n].is_some())
        }
        self.diplomacy.groups.retain(|g| g.members.len() >= 2);
        self.negotiations(&caps);
        // Expiry, secession or a peace settlement can change who may supply this year's battles.
        self.align_armies();
    }
    fn organize(&mut self, members: Vec<usize>, kind: &str) {
        let a = members[0];
        let name = format!("{} {kind}", country_name(a));
        let list = members
            .iter()
            .copied()
            .map(country_name)
            .collect::<Vec<_>>()
            .join(", ");
        for &n in &members {
            self.dispatch(n, n, "League", format!("{list} established the {name}"));
        }
        self.diplomacy.groups.push(League {
            name,
            members,
            kind: kind.into(),
            since: self.year,
            resolution: if kind == "Assembly" {
                "Mediate wars between members"
            } else {
                "Waive tariffs on member routes"
            }
            .into(),
        });
    }
    // A shared frontier can produce a campaign even without a trade route.
    // Routed pairs already had their chance in relations(), before congress.
    fn frontier_conflict(&mut self, n: &Neighbor) -> bool {
        let [i, j] = n.towns;
        let y = self.year;
        if !n.border
            || self.demilitarized(i, j)
            || !self.diplomacy.hostile(n.a, n.b)
            || self.cities[i].peace.max(self.cities[j].peace) >= y
            || self
                .wars
                .iter()
                .any(|w| w.sides.contains(&i) || w.sides.contains(&j))
            || self
                .diplomacy
                .offers
                .iter()
                .any(|o| pair(o.a, o.b) == [n.a, n.b])
        {
            return false;
        }
        let claim = self.cities[i].claim.max(self.cities[j].claim) > y;
        let risk = if claim {
            0.36
        } else {
            0.04 + (-n.influence).clamp(0., 1.) * 0.12
        };
        let Some(path) = &n.journey else {
            return false;
        };
        let pinch = self.network.contested(&path.path);
        let risk = risk + pinch.map_or(0., |(_, _, q)| 0.16 * q);
        let [i, j] = if self.cities[j].claim > self.cities[i].claim {
            [j, i]
        } else {
            [i, j]
        };
        if !can_invade(&self.cities[i], path) || rand01(&mut self.rng) >= risk * path.military {
            return false;
        }
        let crossing = pinch.map(|(v, kind, _)| format!("control of the {kind} at region {v}"));
        self.wars.push(crate::war::Campaign::new(
            i,
            j,
            &self.cities[i],
            &self.cities[j],
            if let Some(name) = crossing.as_deref() {
                name
            } else if claim {
                "rival territorial claims"
            } else {
                "a disputed frontier"
            },
            y,
            &mut self.events,
        ));
        true
    }

    // Adjacent clans can meet before either establishes trade or develops radio.
    #[cfg(test)]
    fn congress(&mut self) {
        self.meet(&self.control());
    }
    pub(crate) fn meet(&mut self, control: &Control) {
        let y = self.year;
        let caps = self.capitals();
        let mut contacts = BTreeSet::new();
        for r in &self.routes {
            let [a, b] = self.nation_id([r.a, r.b]);
            if a != b {
                contacts.insert(pair(a, b));
            }
        }
        let routes = contacts.clone();
        let mut exchange = BTreeMap::new();
        for r in &self.routes {
            let [a, b] = self.nation_id([r.a, r.b]);
            if a != b {
                if let Some(path) = self.journey(r.a, r.b) {
                    let m = exchange.entry(pair(a, b)).or_insert(0_f64);
                    *m = m.max(path.contact);
                }
            }
        }
        let neighbors = self.contacts(control);
        self.boundary_council(
            neighbors
                .iter()
                .filter_map(|(&pair, n)| n.border.then_some((pair, n.towns))),
        );
        contacts.extend(neighbors.keys().copied());
        let foreign: Vec<_> = caps
            .iter()
            .enumerate()
            .filter_map(|(a, &i)| i.filter(|&i| self.cities[i].tech.contains(&22)).map(|_| a))
            .collect();
        if foreign.len() > 2 {
            for &a in &foreign {
                let b = foreign[(rand01(&mut self.rng) * foreign.len() as f64) as usize];
                if a != b && rand01(&mut self.rng) < 0.18 {
                    contacts.insert(pair(a, b));
                }
            }
        }
        let opponents = self.opponents();
        let mut friends: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
        for [a, b] in contacts {
            let (Some(i), Some(j)) = (caps[a], caps[b]) else {
                continue;
            };
            if opponents.contains(&[a, b]) {
                continue;
            }
            let neighbor = neighbors.get(&[a, b]);
            let routed = routes.contains(&[a, b]);
            if !routed && neighbor.is_some_and(|n| self.frontier_conflict(n)) {
                continue;
            }
            let (x, z) = (&self.cities[i], &self.cities[j]);
            let (p, q) = (&self.living.places[i], &self.living.places[j]);
            let gap = (x.culture - z.culture).abs();
            let old = self.diplomacy.trust(a, b);
            let feud = self.politics.courts[i]
                .feud(j, y)
                .max(self.politics.courts[j].feud(i, y));
            let affinity = 0.50 - gap + self.realms.affinity(a, b, y)
                - self.front.memory_effect(a, b, y)
                + if p.creed == q.creed { 0.23 } else { 0. }
                + 0.25 * (p.leader.traits[3] + q.leader.traits[3] - 1.)
                + (x.trade + z.trade).min(0.18)
                - 0.75 * feud
                - 0.17 * (p.grievance + q.grievance).min(1.)
                - if x.embargo > y || z.embargo > y {
                    0.46
                } else {
                    0.
                };
            let border = neighbor.is_some_and(|n| n.border);
            let affinity = match neighbor {
                Some(n) if !routed && !n.border => affinity * 0.35 + n.influence,
                Some(n) => affinity + n.influence,
                None => affinity,
            };
            let access = neighbor
                .map_or(0., |n| n.journey.as_ref().map_or(0.2, |j| j.contact))
                .max(exchange.get(&[a, b]).copied().unwrap_or(0.));
            // Radio can carry messages past an obstacle, never ships or soldiers.
            let radio = x.tech.contains(&22) && z.tech.contains(&22);
            let access = if radio {
                access.max(0.9)
            } else {
                access.max(0.15)
            };
            let affinity = affinity * access;
            let trust = (old + (affinity * 34.) as i16).clamp(-100, 100);
            if let Some(t) = self.diplomacy.ties.get_mut(&[a, b]) {
                t.trust = trust;
                if t.friendly()
                    && t.kind != "Truce"
                    && !t.subject()
                    && (trust < -20 || (affinity < -0.25 && rand01(&mut self.rng) < 0.12))
                {
                    self.establish(
                        a,
                        b,
                        "Rivalry",
                        "The leaders withdrew their guarantees after relations deteriorated.",
                    );
                    continue;
                }
                if t.kind != "Neutral" {
                    if t.friendly() && trust >= 30 {
                        friends.entry(a).or_default().push(b);
                        friends.entry(b).or_default().push(a);
                    }
                    continue;
                }
            }
            if self
                .diplomacy
                .offers
                .iter()
                .any(|o| pair(o.a, o.b) == [a, b])
            {
                continue;
            }
            let roll = rand01(&mut self.rng);
            let (senior, junior) = if x.n >= z.n { (a, b) } else { (b, a) };
            let unequal = x.n.max(z.n) > x.n.min(z.n) * 5;
            let pressure = if border {
                0.15
            } else if !routed && neighbor.is_some() {
                0.045
            } else {
                0.10
            };
            if unequal && roll < pressure * access && self.diplomacy.can_rule(senior, junior) {
                let style = if trust < -15 {
                    "Puppet"
                } else if trust > 12 {
                    "Protectorate"
                } else {
                    "Vassal"
                };
                self.establish(
                    senior,
                    junior,
                    style,
                    if border {
                        "Pressure across the shared frontier forced concessions."
                    } else {
                        "A much smaller nation accepted terms under pressure."
                    },
                );
            } else if let Some(n) =
                neighbor.filter(|n| n.border && n.influence < -0.2 && trust < -14)
            {
                let [u, v] = n.towns;
                self.establish(
                    a,
                    b,
                    "Rivalry",
                    &format!(
                        "Frontier talks between {} and {} broke down.",
                        self.cities[u].name, self.cities[v].name
                    ),
                );
            } else if trust < -31 || feud > 0.75 {
                let style = if x.era().max(z.era()) >= 4 && roll < 0.62 {
                    "Cold war"
                } else {
                    "Sanctions"
                };
                self.establish(
                    a,
                    b,
                    style,
                    "Feuds and incompatible interests divided the two governments.",
                );
            } else if trust > 26 || gap < 0.09 && trust > 6 {
                let style = if roll < 0.13 {
                    "Secret pact"
                } else if roll < 0.55 {
                    "Alliance"
                } else if roll < 0.75 {
                    "Trade bloc"
                } else {
                    "Non-aggression"
                };
                if roll > 0.75 {
                    self.offer(a, b, style, None)
                } else {
                    self.establish(
                        a,
                        b,
                        style,
                        if border {
                            "The leaders negotiated across their shared frontier."
                        } else if !routed {
                            "The two delegations found common interests."
                        } else {
                            "Trade and shared interests brought the leaders together."
                        },
                    )
                }
            } else {
                let since = self.diplomacy.get(a, b).map_or(y, |t| t.since);
                self.diplomacy.ties.insert(
                    [a, b],
                    Tie {
                        a,
                        b,
                        kind: "Neutral".into(),
                        trust,
                        since,
                        until: y + 25,
                        tribute: 0.,
                    },
                );
            }
        }
        let mut members: BTreeSet<usize> = self
            .diplomacy
            .groups
            .iter()
            .flat_map(|g| g.members.iter().copied())
            .collect();
        for (a, peers) in friends {
            if members.contains(&a) || caps[a].is_none_or(|i| !self.cities[i].tech.contains(&12)) {
                continue;
            }
            let group: Vec<_> = std::iter::once(a)
                .chain(peers.into_iter().filter(|n| !members.contains(n)))
                .take(6)
                .collect();
            if group.len() < 3 {
                continue;
            }
            members.extend(group.iter().copied());
            let kind = if rand01(&mut self.rng) < 0.5 {
                "Assembly"
            } else {
                "Customs union"
            };
            self.organize(group, kind);
        }
        for k in 0..self.diplomacy.groups.len() {
            let g = &self.diplomacy.groups[k];
            if g.kind != "Assembly" || g.members.len() < 3 {
                continue;
            }
            let mut votes: BTreeMap<usize, usize> = BTreeMap::new();
            for w in &self.wars {
                let [x, z] = self.nation_id(w.sides);
                if g.members.contains(&z) && !g.members.contains(&x) {
                    votes.insert(x, 1);
                }
            }
            for &target in votes.keys() {
                let count = g
                    .members
                    .iter()
                    .filter(|&&m| {
                        self.diplomacy.hostile(m, target)
                            || self.fighting(m, target)
                            || self.diplomacy.trust(m, target) <= 0
                    })
                    .count();
                if count * 2 > g.members.len() {
                    let members = g.members.clone();
                    let message = format!(
                        "Year {y} · {count}/{} voted to sanction {} for attacking a member",
                        members.len(),
                        country_name(target)
                    );
                    self.diplomacy.groups[k].resolution = message.clone();
                    for m in members {
                        if !self.diplomacy.protected(m, target)
                            && !self.diplomacy.sanctioned(m, target)
                        {
                            self.establish(m, target, "Sanctions", &message)
                        }
                    }
                    break;
                }
            }
        }
    }

    pub fn align_armies(&mut self) {
        // A town can switch allegiance mid-campaign. Its new country does
        // not inherit a war, even if the opposing side is still foreign.
        for w in self.wars.extract_if(.., |w| {
            let nations = w.sides.map(|i| self.cities[i].nation);
            nations[0] == nations[1]
                || self
                    .diplomacy
                    .forces
                    .get(&w.sides)
                    .is_some_and(|f| f.started == w.started && [f.a, f.b] != nations)
        }) {
            for i in w.sides {
                record(
                    &mut self.events,
                    self.year,
                    &self.cities[i],
                    "Peace",
                    "Forces withdrew after a change of allegiance".into(),
                );
            }
            self.living.finished.push(w);
        }
        self.refresh_routes();
        let pairs: Vec<_> = self
            .wars
            .iter()
            .map(|w| (w.sides, self.nation_id(w.sides), w.started))
            .collect();
        self.diplomacy.forces.retain(|s, _| {
            pairs.iter().any(|(sides, _, _)| s == sides)
                || self.living.finished.iter().any(|w| w.sides == *s)
        });
        if pairs.is_empty() {
            return;
        }
        let mut friends: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
        let mut rivals: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
        let mut secret: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
        for t in self.diplomacy.ties.values() {
            let bucket = if t.defense() {
                &mut friends
            } else if t.kind == "Cold war" {
                &mut rivals
            } else if t.kind == "Secret pact" {
                &mut secret
            } else {
                continue;
            };
            bucket.entry(t.a).or_default().push(t.b);
            bucket.entry(t.b).or_default().push(t.a);
        }
        let mut belligerents = BTreeSet::new();
        for &(_, [a, b], _) in &pairs {
            belligerents.insert(pair(a, b));
        }
        for (sides, [a, b], started) in pairs {
            if a == b {
                continue;
            }
            if self.diplomacy.protected(a, b) {
                self.establish(a, b, "Rivalry", "Mobilization violated the existing pact.");
            }
            let old = self
                .diplomacy
                .forces
                .get(&sides)
                .filter(|f| f.a == a && f.b == b && f.started == started);
            let mut next = Coalition {
                a,
                b,
                started,
                sides,
                ..Default::default()
            };
            if let Some(c) = old {
                next.troops = c.troops;
                next.aid = c.aid
            }
            for side in [1, 0] {
                let own = [a, b][side];
                let enemy = [b, a][side];
                let available = |n: usize| {
                    n != enemy
                        && n != own
                        && !belligerents.contains(&pair(own, n))
                        && !self.diplomacy.protected(enemy, n)
                };
                for &n in friends.get(&own).into_iter().flatten() {
                    if !available(n) {
                        continue;
                    }
                    // Defensive treaties answer an attack. Dependent states also join their patron's offensives.
                    if side == 0
                        && !self.diplomacy.get(own, n).is_some_and(|t| {
                            t.a == own && matches!(t.kind.as_str(), "Vassal" | "Puppet")
                        })
                    {
                        continue;
                    }
                    next.allies[side].push(n);
                    if next.allies[side].len() >= 3 {
                        break;
                    }
                }
                for &n in secret
                    .get(&own)
                    .into_iter()
                    .flatten()
                    .chain(rivals.get(&enemy).into_iter().flatten())
                {
                    if !available(n)
                        || self.diplomacy.sanctioned(n, own)
                        || next.allies[side].contains(&n)
                        || next.proxies[1 - side].contains(&n)
                        || next.proxies[side].contains(&n)
                    {
                        continue;
                    }
                    next.proxies[side].push(n);
                    if next.proxies[side].len() >= 2 {
                        break;
                    }
                }
            }
            for side in 0..2 {
                for (proxy, ids) in [(false, &next.allies[side]), (true, &next.proxies[side])] {
                    for &n in ids {
                        let prior = self
                            .diplomacy
                            .forces
                            .get(&sides)
                            .filter(|f| f.started == started);
                        if prior.is_some_and(|f| {
                            if proxy {
                                f.proxies[side].contains(&n)
                            } else {
                                f.allies[side].contains(&n)
                            }
                        }) {
                            continue;
                        }
                        let own = [a, b][side];
                        self.dispatch(
                            n,
                            own,
                            if proxy { "Proxy war" } else { "Coalition" },
                            format!(
                                "{} {} {} against {}",
                                country_name(n),
                                if proxy {
                                    "secretly backed"
                                } else {
                                    "joined the coalition of"
                                },
                                country_name(own),
                                country_name([b, a][side])
                            ),
                        );
                    }
                }
            }
            self.diplomacy.forces.insert(sides, next);
        }
    }
    pub fn support_war(&mut self, sides: Pair, side: usize, open: bool) -> (Vec<usize>, f64) {
        let Some(f) = self.diplomacy.forces.get_mut(&sides) else {
            return (vec![], 0.);
        };
        if !open || (f.allies[side].is_empty() && f.proxies[side].is_empty()) {
            return (vec![], 0.);
        }
        let mut donors = vec![];
        let mut funding = 0.;
        for &n in f.allies[side].iter().chain(&f.proxies[side]) {
            let Some((i, c)) = self
                .cities
                .iter_mut()
                .enumerate()
                .filter(|(_, c)| c.nation == n && c.n > 0 && c.embargo <= self.year)
                .max_by_key(|(_, c)| c.n)
            else {
                continue;
            };
            let amount = c.wealth.min(0.06 + (c.n as f64).sqrt() * 0.00075);
            c.wealth -= amount;
            funding += amount;
            if f.allies[side].contains(&n) && c.n > 30 {
                donors.push(i)
            }
        }
        self.cities[sides[side]].wealth += funding;
        f.aid[side] += funding;
        (donors, (funding * 0.9).min(0.18))
    }

    fn diplomatic_command(&mut self, cmd: &str, a: usize, b: usize) -> Result<(), String> {
        let caps = self.capitals();
        let (Some(&Some(i)), Some(&Some(j))) = (caps.get(a), caps.get(b)) else {
            return Err("Choose two existing nations".into());
        };
        if a == b {
            return Err("Select two different nations".into());
        }
        let war = self.fighting(a, b);
        let pending = self
            .diplomacy
            .offers
            .iter()
            .any(|o| pair(o.a, o.b) == pair(a, b));
        let reason = "Divine intervention changed the negotiations.";
        match cmd {
            "Mediate" if war => self.settle(a, b, None, "A mediator ended the war."),
            "Offer peace" | "Offer territory" if war && !pending => {
                let cession = if cmd == "Offer territory" {
                    Some(
                        self.cities
                            .iter()
                            .enumerate()
                            .filter(|(k, c)| c.n > 0 && c.nation == a && *k != i)
                            .min_by_key(|(_, c)| c.n)
                            .map(|(k, _)| k)
                            .ok_or("No non-capital settlement to offer")?,
                    )
                } else {
                    None
                };
                self.offer(a, b, "Peace", cession)
            }
            "Offer alliance" if !war && !pending => self.offer(a, b, "Alliance", None),
            "Declare war" if !war => {
                if self.demilitarized(i, j) {
                    return Err("A demilitarized zone protects this frontier".into());
                }
                if self
                    .wars
                    .iter()
                    .any(|w| w.sides.contains(&i) || w.sides.contains(&j))
                {
                    return Err("A capital is already fighting".into());
                }
                self.cities[i].peace = 0;
                self.cities[j].peace = 0;
                self.wars.push(crate::war::Campaign::new(
                    i,
                    j,
                    &self.cities[i],
                    &self.cities[j],
                    "a divine ultimatum",
                    self.year,
                    &mut self.events,
                ));
                self.diplomacy
                    .offers
                    .retain(|o| pair(o.a, o.b) != pair(a, b));
            }
            "Assembly" | "Customs union" if !war => {
                if self.diplomacy.groups.iter().any(|g| g.members.contains(&b)) {
                    return Err("The target already belongs to an organization".into());
                }
                if let Some(g) = self
                    .diplomacy
                    .groups
                    .iter_mut()
                    .find(|g| g.members.contains(&a))
                {
                    if g.kind != cmd || g.members.len() >= 12 {
                        return Err(
                            "Select the existing organization type and a group with room".into(),
                        );
                    }
                    g.members.push(b);
                    let name = g.name.clone();
                    self.dispatch(
                        a,
                        b,
                        "League",
                        format!("{} entered the {name}", country_name(b)),
                    );
                } else {
                    self.organize(vec![a, b], cmd)
                }
            }
            "Betray" if !war && self.diplomacy.protected(a, b) => {
                self.establish(a, b, "Rivalry", reason)
            }
            "Release" if !war && self.diplomacy.get(a, b).is_some_and(Tie::subject) => self
                .establish(
                    a,
                    b,
                    "Non-aggression",
                    "The dependent state regained sovereignty.",
                ),
            "Alliance" | "Trade bloc" | "Secret pact" | "Non-aggression" | "Truce" | "Cold war"
            | "Sanctions" | "Protectorate" | "Vassal" | "Puppet"
                if !war =>
            {
                if matches!(cmd, "Protectorate" | "Vassal" | "Puppet")
                    && !self.diplomacy.can_rule(a, b)
                {
                    return Err("Release the existing dependency first".into());
                }
                self.establish(a, b, cmd, reason)
            }
            _ => {
                return Err(
                    "This action needs a compatible treaty or campaign with no pending proposal"
                        .into(),
                )
            }
        }
        if !cmd.starts_with("Offer ") {
            self.diplomacy
                .offers
                .retain(|o| pair(o.a, o.b) != pair(a, b))
        }
        self.dispatch(
            a,
            b,
            "Divine Event",
            format!("{} → {} · {cmd}", country_name(a), country_name(b)),
        );
        self.align_armies();
        Ok(())
    }
}
use crate::world::rand as rand01;
#[derive(Deserialize)]
pub struct Request {
    cmd: String,
    a: usize,
    b: Option<usize>,
    colonial: bool,
    year: u64,
    revision: u64,
}
pub async fn direct(
    State(g): State<Shared>,
    Json(req): Json<Request>,
) -> Result<Json<Value>, (StatusCode, String)> {
    let mut g = g.lock().unwrap();
    let s = &mut g.s;
    if (req.year, req.revision) != (s.year, s.revision) {
        return Err((
            StatusCode::CONFLICT,
            "The situation changed. Review current relations first.".into(),
        ));
    }
    let b = req.b.unwrap_or(usize::MAX);
    if req.colonial {
        s.colonial_command(&req.cmd, req.a, b)
    } else {
        s.diplomatic_command(&req.cmd, req.a, b)
    }
    .map_err(|e| (StatusCode::BAD_REQUEST, e))?;
    s.revision += 1;
    s.prepare_corridors();
    s.refresh_geography();
    s.milestones();
    g.save();
    Ok(Json(json!({"ok":true})))
}
pub async fn treaties(
    State(g): State<Shared>,
    Query(q): Query<HashMap<String, i64>>,
) -> Json<Value> {
    let g = g.lock().unwrap();
    let val = |k: &str, d| q.get(k).copied().unwrap_or(d);
    let mut stmt=g.db.0.prepare("SELECT id,year,kind,story FROM chronicle WHERE nation=?1 AND id<?2 AND year<=?3 AND kind IN ('Treaty','Coalition','Betrayal','League','Cold war','Sanctions','Negotiation','Settlement','Proxy war','War','Peace','Independence','Space war','Federation','Colonial revolt','Orbital peace','Colonial alliance','Space trade','Piracy','Orbital blockade') ORDER BY id DESC LIMIT 40").unwrap();
    let records:Vec<_>=stmt.query_map(rusqlite::params![val("nation",-1),val("before",i64::MAX),val("year",i64::MAX)],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"year":r.get::<_,i64>(1)?,"kind":r.get::<_,String>(2)?,"text":r.get::<_,String>(3)?}))).unwrap().map(Result::unwrap).collect();
    Json(json!(records))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn start() -> Sim {
        let mut s = Sim::new(721);
        for c in &mut s.cities {
            c.n = 3000;
            c.wealth = 100.
        }
        s.reconcile(false);
        s
    }
    #[test]
    fn country_names_are_stable_unique_and_distinct_from_towns() {
        let names: BTreeSet<_> = (0..2048).map(country_name).collect();
        assert_eq!(names.len(), 2048);
        let s = start();
        for c in &s.cities {
            assert!(!names.contains(&c.name));
        }
        assert_eq!(country_name(0), "Alderia");
        assert_eq!(country_name(6), "Garamor");
    }

    #[test]
    fn the_founder_keeps_the_seat_until_lost_and_can_return() {
        let mut s = start();
        s.cities[2].nation = 0;
        s.cities[3].nation = 0;
        s.cities[3].n = 10000;
        let nation = |s: &Sim| s.diplomacy_report()["nations"][0].clone();
        let first = nation(&s);
        assert_eq!(first["capital"], 0);
        assert_eq!(first["cities"], 3);
        assert_eq!(first["name"], country_name(0));
        s.cities[0].nation = 1;
        let displaced = nation(&s);
        assert_eq!(displaced["capital"], 3);
        assert_eq!(displaced["name"], first["name"]);
        assert!(s.act("Rebellion", s.cities[3].tile).is_err());
        s.diplomatic_command("Alliance", 0, 1).unwrap();
        assert!(s.events.iter().any(|e| e.tile == s.cities[3].tile
            && e.kind == "Treaty"
            && e.text.contains(&country_name(0))
            && e.text.contains(&country_name(1))));
        // A peace offer made before the fall cannot cede the new capital.
        s.settle(0, 1, Some(3), "Peace");
        assert_eq!(s.cities[3].nation, 0);
        s.act("Rebellion", s.cities[0].tile).unwrap();
        assert_eq!(nation(&s), first);
        s.cities[0].n = 0;
        s.cities[3].n = s.cities[2].n;
        assert_eq!(s.capital_of(0), Some(2));
        assert_eq!(nation(&s)["capital"], 2);
        s.cities[2].n = 0;
        s.cities[3].n = 120;
        s.tick();
        assert_eq!(s.cities[3].nation, 0);
        assert_eq!(s.capital_of(0), Some(3));
    }

    #[test]
    fn a_breakaway_town_takes_a_country_name_but_does_not_inherit_a_war() {
        let mut s = start();
        s.cities[2].nation = 0;
        let tile = s.cities[2].tile;
        s.act("Conflict with 1", tile).unwrap();
        assert_eq!(s.wars.len(), 1);
        s.act("Rebellion", tile).unwrap();
        assert_eq!(s.capital_of(2), Some(2));
        assert!(s.wars.is_empty());
        assert_eq!(s.living.finished.len(), 1);
        assert!(s.events.iter().any(|e| e.kind == "Revolt"
            && e.text.contains(&country_name(2))
            && e.text.contains(&country_name(0))));
    }

    // Place a pair on opposite sides of the longitude seam.
    fn frontier(km: f64) -> Sim {
        let mut s = Sim::new(721);
        for c in &mut s.cities[2..] {
            c.n = 0;
        }
        for (i, sign) in [(0, -1.), (1, 1.)] {
            let t = std::f64::consts::PI - km / (2. * EARTH_KM);
            let other = s.cities[1 - i].tile;
            let tile = &mut s.tiles[s.cities[i].tile];
            tile.p = [t.cos(), 0., sign * t.sin()];
            tile.near = vec![other];
            tile.h = 150.;
            tile.river = false;
            s.living.places[i].infrastructure = 0.85;
            s.cities[i].culture = 0.;
            s.living.places[i].creed = "River".into();
        }
        s.events.clear();
        s
    }

    #[test]
    fn proximity_works_before_trade_and_tracks_the_nearest_living_towns() {
        let mut s = frontier(140.);
        assert!(s.routes.is_empty() && s.diplomacy.ties.is_empty());
        let rng = s.rng;
        let report = s.diplomacy_report();
        let n = &report["neighbors"][0];
        assert_eq!(n["towns"], json!([0, 1]));
        assert_eq!(n["km"], 140);
        assert_eq!(n["border"], true);
        assert_eq!(s.diplomacy_report(), report);
        assert!(s.events.is_empty() && s.rng == rng);
        // Distant capitals on either side with the two frontier settlements
        // belonging to the opposite nation from their index order.
        for i in 2..4 {
            s.cities[i].n = 2000;
            s.cities[i].nation = i;
            s.tiles[s.cities[i].tile].p = [0., if i == 2 { 1. } else { -1. }, 0.];
        }
        s.cities[0].nation = 3;
        s.cities[1].nation = 2;
        let neighbors = s.neighbors();
        assert_eq!(neighbors.len(), 1);
        assert_eq!(neighbors[&[2, 3]].towns, [1, 0]);
        s.cities[0].nation = 2;
        assert!(s.neighbors().is_empty());
        s.cities[0].nation = 3;
        s.cities[0].n = 0;
        assert!(s.neighbors().is_empty());
    }

    #[test]
    fn nearby_clans_have_weaker_contact_and_distant_islands_stay_out_of_reach() {
        let mut s = frontier(140.);
        let close = s.neighbors()[&[0, 1]].trust;
        s.cities[0].damage = 1.;
        s.cities[1].damage = 1.;
        let near = s.neighbors();
        assert!(!near[&[0, 1]].border);
        assert!(near[&[0, 1]].trust > 0 && near[&[0, 1]].trust < close);
        let mut s = frontier(310.);
        s.congress();
        assert!(s.neighbors().is_empty() && s.diplomacy.ties.is_empty() && s.events.is_empty());
        s.cities[1].tech.insert(16);
        assert!(!s.neighbors()[&[0, 1]].border);
        assert!(frontier(1500.).neighbors().is_empty());
    }

    #[test]
    fn peaceful_frontiers_reach_agreements_without_routes_or_radio() {
        let mut s = frontier(140.);
        s.year = 10;
        s.rng = 0;
        s.congress();
        assert!(s.diplomacy.protected(0, 1));
        assert_eq!(s.neighbors()[&[0, 1]].trust, s.diplomacy.trust(0, 1));
        assert!(s
            .events
            .iter()
            .any(|e| e.kind == "Treaty" && e.text.contains("frontier")));
        assert!(s.routes.is_empty() && s.wars.is_empty());
    }

    #[test]
    fn frontier_disputes_can_escalate_but_truces_block_new_wars() {
        let mut s = frontier(140.);
        s.cities[1].culture = 1.;
        s.cities[1].claim = 70;
        s.cities[1].food = 0.3;
        s.year = 10;
        s.congress();
        assert_eq!(s.diplomacy.get(0, 1).unwrap().kind, "Rivalry");
        assert!(s.events.iter().all(|e| e.kind != "Betrayal"));
        s.year = 20;
        s.rng = 0;
        s.congress();
        assert_eq!(s.wars[0].sides, [1, 0]);
        assert_eq!(s.events.iter().filter(|e| e.kind == "War").count(), 2);
        s.diplomatic_command("Mediate", 0, 1).unwrap();
        s.year = 40;
        s.rng = 0;
        s.congress();
        assert!(s.wars.is_empty());
        assert_eq!(s.diplomacy.get(0, 1).unwrap().kind, "Truce");
    }

    #[test]
    fn defenders_mobilize_and_proxies_fund() {
        let mut s = start();
        s.cities[1].tile = s.tiles[s.cities[0].tile].near[0];
        s.tiles[s.cities[1].tile].h = 150.;
        let donor = s.tiles[s.cities[1].tile]
            .near
            .iter()
            .copied()
            .find(|&v| v != s.cities[0].tile)
            .unwrap();
        s.cities[2].tile = donor;
        s.tiles[donor].h = 120.;
        s.prepare_corridors();
        s.diplomatic_command("Alliance", 1, 2).unwrap();
        s.diplomatic_command("Secret pact", 1, 3).unwrap();
        s.diplomatic_command("Cold war", 0, 4).unwrap();
        s.diplomatic_command("Declare war", 0, 1).unwrap();
        let coalition = &s.diplomacy.forces[&[0, 1]];
        assert_eq!(coalition.allies[1], [2]);
        assert_eq!(coalition.proxies[1], [3, 4]);
        let count = s.population();
        s.year = 2;
        s.campaigns();
        let w = &s.wars[0];
        assert_eq!(w.reinforcements[1], 0);
        let column = s
            .service
            .trains
            .columns
            .iter()
            .find(|c| c.from == 2)
            .unwrap();
        assert!(column.due > 2);
        assert_eq!(s.cities[2].n, 3000);
        let expected = column.count;
        s.year = column.due;
        s.campaigns();
        let w = &s.wars[0];
        assert_eq!(w.reinforcements[1], expected);
        assert!(expected > 0);
        assert_eq!(s.population() + w.losses.iter().sum::<u64>(), count);
        assert!(s.cities[2].n < 3000 && s.cities[3].wealth < 100. && s.cities[4].wealth < 100.);
        assert!(s.report(w)["coalition"]["aid"][1].as_f64().unwrap() > 0.);
        s.diplomatic_command("Mediate", 1, 0).unwrap();
        assert!(s.wars.is_empty());
        assert!(s.diplomacy.protected(1, 0));
        assert_eq!(s.living.finished.len(), 1);
    }
    #[test]
    fn expired_guarantees_stop_aid_before_the_next_battle() {
        let mut s = start();
        s.diplomatic_command("Alliance", 1, 2).unwrap();
        s.diplomatic_command("Secret pact", 1, 3).unwrap();
        s.diplomatic_command("Declare war", 0, 1).unwrap();
        for n in [2, 3] {
            s.diplomacy.ties.get_mut(&pair(1, n)).unwrap().until = 2;
        }
        s.year = 2;
        s.foreign_year();
        s.campaigns();
        let f = &s.diplomacy.forces[&[0, 1]];
        assert!(f.allies[1].is_empty() && f.proxies[1].is_empty());
        assert_eq!((f.troops[1], f.aid[1]), (0, 0.));
        assert_eq!(s.cities[2].n, 3000);
        assert_eq!((s.cities[2].wealth, s.cities[3].wealth), (100., 100.));
    }

    #[test]
    fn wars_and_sanctions_close_provincial_routes_and_recall_cargo_once() {
        for action in ["Declare war", "Sanctions", "Blockade"] {
            let mut s = start();
            // All three trading provinces are connected by land.
            for k in 2..4 {
                s.cities[k].tile = s.tiles[s.cities[0].tile].near[k - 2];
                s.tiles[s.cities[k].tile].h = 150.;
            }
            s.cities[2].nation = 1;
            s.cities[3].nation = 0;
            s.systems.towns[2].pact_until = 100;
            for (a, b) in [(2, 3), (0, 2), (0, 3)] {
                s.routes.push(Route {
                    a,
                    b,
                    status: "Free trade".into(),
                    value: 1.,
                    flows: [1.; 5],
                    sea: false,
                });
            }
            s.systems.freight.push(crate::systems::Shipment {
                a: 2,
                b: 3,
                sea: false,
                sent: 0,
                due: 1,
                cargo: [1., -2., 0., 0., 0., 0.],
                pact: true,
                raid: false,
            });
            let food = s.living.places[2].reserve[0];
            let wood = s.living.places[3].reserve[1];
            if action == "Blockade" {
                s.act(action, s.cities[2].tile).unwrap();
            } else {
                s.diplomatic_command(action, 0, 1).unwrap();
            }
            s.foreign_year();
            let closed = if action == "Declare war" {
                "War"
            } else {
                action
            };
            for r in &s.routes[..2] {
                assert_eq!(r.status, closed);
                assert_eq!(r.flows, [0.; 5]);
            }
            assert_eq!(s.routes[2].status, "Trade");
            assert!(s.systems.freight.is_empty());
            assert_eq!(s.living.places[2].reserve[0], food + 1.);
            assert_eq!(s.living.places[3].reserve[1], wood + 2.);
            if action == "Declare war" {
                s.diplomatic_command("Mediate", 1, 0).unwrap();
                assert_eq!(s.routes[0].status, "Free trade");
            }
        }
    }
    #[test]
    fn sanctions_expire_and_trade_bloc_sets_free_trade() {
        let mut s = start();
        s.routes.push(Route {
            a: 0,
            b: 1,
            status: "Trade".into(),
            value: 1.,
            flows: [1.; 5],
            sea: false,
        });
        s.diplomatic_command("Sanctions", 0, 1).unwrap();
        assert_eq!(s.routes[0].status, "Sanctions");
        assert_eq!(s.routes[0].flows, [0.; 5]);
        s.year = 30;
        s.foreign_year();
        assert_eq!(s.routes[0].status, "Trade");
        s.diplomatic_command("Customs union", 1, 0).unwrap();
        assert_eq!(s.routes[0].status, "Free trade");
        s.diplomatic_command("Alliance", 0, 1).unwrap();
        assert!(s.diplomacy.protected(0, 1));
        s.diplomatic_command("Betray", 1, 0).unwrap();
        assert!(s.diplomacy.hostile(0, 1));
        assert!(!s.diplomacy.protected(0, 1));
    }
    #[test]
    fn tribute_succession_and_diplomatic_recovery() {
        let mut s = start();
        s.diplomatic_command("Puppet", 0, 1).unwrap();
        assert!(s.diplomatic_command("Vassal", 1, 0).is_err());
        assert!(s.diplomatic_command("Vassal", usize::MAX, 0).is_err());
        s.year = 1;
        s.foreign_year();
        assert_eq!(s.cities[0].wealth, 101.5);
        assert_eq!(s.cities[1].wealth, 98.5);
        s.diplomatic_command("Release", 0, 1).unwrap();
        s.diplomatic_command("Offer alliance", 2, 3).unwrap();
        let mut db = db::Db::open(":memory:");
        db.save(&mut s);
        let mut r = db.load(3);
        assert_eq!(s.diplomacy_report(), r.diplomacy_report());
        for s in [&mut r, &mut s] {
            s.year = 3;
            s.foreign_year();
            assert!(s.diplomacy.offers.is_empty())
        }
        assert_eq!(s.diplomacy_report(), r.diplomacy_report());
    }
    #[test]
    fn congress_can_form_leagues_and_cede_a_province() {
        let mut s = start();
        s.cities[0].tech.insert(12);
        for b in [1, 2] {
            s.diplomatic_command("Alliance", 0, b).unwrap();
            s.routes.push(Route {
                a: 0,
                b,
                status: "Alliance".into(),
                value: 1.,
                flows: [1.; 5],
                sea: false,
            });
        }
        s.congress();
        assert_eq!(s.diplomacy.groups[0].members.len(), 3);
        s.cities[3].nation = 0;
        s.diplomatic_command("Declare war", 0, 4).unwrap();
        s.diplomatic_command("Offer territory", 0, 4).unwrap();
        assert_eq!(s.diplomacy.offers[0].cession, Some(3));
        s.settle(0, 4, Some(3), "Terms accepted.");
        assert_eq!(s.cities[3].nation, 4);
        assert!(s.diplomacy.offers.is_empty() && s.wars.is_empty());
    }
    #[test]
    fn limited_search_keeps_every_frontier_and_either_sides_best_contacts() {
        let mut s = Sim::new(721);
        // Distinct nearby nations, some with multiple competing routes.
        let start = s.cities[0].tile;
        let mut sites = vec![start];
        for at in 0..10 {
            for &k in &s.tiles[sites[at]].near {
                if !sites.contains(&k) {
                    sites.push(k);
                }
            }
        }
        for (i, c) in s.cities.iter_mut().enumerate() {
            c.tile = sites[i];
            c.nation = i % 12;
            c.n = 65000;
            c.tech.extend([3, 16, 22]);
            s.tiles[c.tile].h = if i % 4 == 0 { 1750. } else { 120. };
        }
        s.prepare_corridors();
        for control in [Control::default(), s.control()] {
            let ranked = s.rank_contacts(&control, true);
            s.navigation.get_mut().invalidate();
            let all = s.rank_contacts(&control, false);
            assert!(ranked.len() > 10);
            assert_eq!(
                serde_json::to_value(ranked.into_values().collect::<Vec<_>>()).unwrap(),
                serde_json::to_value(all.into_values().collect::<Vec<_>>()).unwrap()
            );
        }
    }
}
