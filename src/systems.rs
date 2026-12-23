use crate::{
    ecology::Habitat,
    sim::{record, City, Sim},
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Default, Serialize, Deserialize)]
pub struct Systems {
    pub habitats: Vec<Habitat>,
    pub towns: Vec<Town>,
    pub freight: Vec<Shipment>,
    pub arrivals: Vec<Shipment>,
}
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Shipment {
    pub a: usize,
    pub b: usize,
    pub sea: bool,
    pub sent: u64,
    pub due: u64,
    pub cargo: [f64; 6],
    pub pact: bool,
    pub raid: bool,
}
impl Systems {
    // Goods left the exporter when dispatched. A closed border returns the surviving cargo
    // before the new year's reserve snapshot, without paying either side or counting an import.
    pub(crate) fn recall(
        &mut self,
        places: &mut [crate::living::Society],
        blocked: impl Fn(usize, usize) -> bool,
    ) {
        self.freight.retain(|ship| {
            if !blocked(ship.a, ship.b) {
                return true;
            }
            for (k, &v) in ship.cargo.iter().enumerate() {
                let src = if v > 0. { ship.a } else { ship.b };
                places[src].reserve[k] += v.abs();
            }
            false
        })
    }
}
#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct Firm {
    pub name: String,
    pub share: f64,
    pub capital: f64,
    pub earnings: f64,
    pub heirs: u32,
}
#[derive(Serialize, Deserialize, Debug)]
pub struct Town {
    pub firms: [Firm; 3],
    pub cpi: f64,
    pub inflation: f64,
    pub crash_until: u64,
    pub peak: f64,
    pub access: [f64; 4],
    pub incomes: [f64; 4],
    pub congestion: f64,
    pub passengers: u64,
    pub added: [u64; 8],
    pub vacated: [u64; 8],
    pub prior: [u64; 8],
    pub restored: u64,
    pub previous: [f64; 6],
    pub dependence: [f64; 6],
    pub discarded: [f64; 6],
    pub transit: u64,
    pub pact_until: u64,
    pub catch: f64,
    pub boats: u64,
    pub logging: f64,
    pub extracted: f64,
    pub history: Vec<[f64; 3]>,
    pub depleted: bool,
}
impl Town {
    fn new(c: &City, sponsor: &str) -> Self {
        let firms = std::array::from_fn(|i| Firm {
            name: match i {
                0 => sponsor.to_owned(),
                1 => format!("{} Millers", c.name),
                _ => format!("{} Carriers", c.name),
            },
            share: 1. / 3.,
            capital: 8.,
            earnings: 0.,
            heirs: 0,
        });
        Self {
            firms,
            cpi: 1.,
            inflation: 0.,
            crash_until: 0,
            peak: 1.,
            access: [0.6, 0.44, 0.68, 0.52],
            incomes: [1., 0.73, 1.28, 0.89],
            congestion: 0.,
            passengers: 0,
            added: [0; 8],
            vacated: [0; 8],
            prior: c.district.counts,
            restored: 0,
            previous: [0.; 6],
            dependence: [0.; 6],
            discarded: [0.; 6],
            transit: 0,
            pact_until: 0,
            catch: 0.,
            boats: 0,
            logging: 0.,
            extracted: 0.,
            history: vec![],
            depleted: false,
        }
    }
}
impl Sim {
    pub fn ensure_systems(&mut self) {
        if self.systems.habitats.is_empty() {
            self.systems.habitats = self
                .tiles
                .iter()
                .enumerate()
                .map(|(i, t)| Habitat::new(t, i, self.year))
                .collect();
        }
        while self.systems.towns.len() < self.cities.len() {
            let i = self.systems.towns.len();
            self.systems
                .towns
                .push(Town::new(&self.cities[i], &self.living.places[i].sponsor));
            let c = &self.cities[i];
            if self.tiles[c.tile].habitat() == 0 {
                self.systems.towns[i].boats = c.district.employed[4].div_ceil(12);
            }
        }
    }
    pub fn deliveries(&mut self) {
        let y = self.year;
        let sys = &mut self.systems;
        sys.arrivals.clear();
        sys.freight.retain_mut(|ship| {
            if ship.due > y {
                return true;
            }
            let [a, b] = [ship.a, ship.b];
            for (k, &v) in ship.cargo.iter().enumerate() {
                if v == 0. {
                    continue;
                }
                let (src, dest) = if v > 0. { (a, b) } else { (b, a) };
                if self.cities[dest].n == 0 {
                    continue;
                }
                let p = &mut self.living.places[dest];
                let amount = v.abs();
                p.reserve[k] += amount;
                p.imports[k] += amount;
                let revenue = amount * p.prices[k] * 0.003;
                let duty = if ship.pact { 0. } else { revenue * p.toll };
                p.treasury += duty;
                let seller = &mut self.living.places[src];
                seller.treasury += revenue - duty;
                seller.spoils += revenue - duty;
                self.cities[src].wealth += amount * 0.02;
                self.cities[dest].trade = (self.cities[dest].trade
                    + amount / (self.cities[dest].n as f64).sqrt() * 0.035)
                    .min(1.);
            }
            sys.arrivals.push(ship.clone());
            false
        })
    }
    pub fn commerce(&mut self) {
        let y = self.year;
        for (i, c) in self.cities.iter_mut().enumerate() {
            if c.n == 0 {
                continue;
            }
            let p = &mut self.living.places[i];
            let m = &mut self.systems.towns[i];
            let d = &c.district;
            let scale = (c.n as f64).sqrt();
            let basket = p
                .prices
                .iter()
                .zip([0.5, 0.15, 0.1, 0.09, 0.08, 0.08])
                .map(|(x, w)| x * w)
                .sum::<f64>();
            let old = m.cpi;
            m.cpi = 0.72 * old + 0.28 * basket;
            m.inflation = m.cpi / old - 1.;
            let sales = p.exports.iter().sum::<f64>() / scale;
            let activity = (0.4 + d.employment * 0.4 + sales.min(1.) * 0.2)
                * (1. - 0.6 * c.damage)
                * (1. - m.congestion * 0.15);
            let slump = activity < m.peak * 0.66 || (m.inflation > 0.21 && p.debt > 3.);
            if y > m.crash_until + 12 && slump && d.counts[6] > 0 {
                m.crash_until = y + 5;
                c.wealth *= 0.78;
                p.debt = (p.debt + 1.5).min(10.);
                record(&mut self.events,y,c,"Market crash",format!("{} cut credit as sales fell or prices rose. Output constrained through year {}",m.firms[0].name,y+4));
            }
            if y == m.crash_until {
                record(
                    &mut self.events,
                    y,
                    c,
                    "Recovery",
                    "Emergency credit restrictions ended".into(),
                )
            }
            m.peak = activity.max(m.peak * 0.965);
            let mut total = 0.;
            for (k, f) in m.firms.iter_mut().enumerate() {
                let edge = [
                    sales + c.trade * 0.3,
                    d.harvest,
                    d.output + p.infrastructure * 0.3,
                ][k]
                    .min(1.6);
                f.earnings = f.share
                    * (activity + edge * 0.5 - 0.53 - if y < m.crash_until { 1.8 } else { 0. });
                f.capital = (f.capital * 0.994 + f.earnings).clamp(0., 150.);
                if f.capital <= 0. && d.counts[6] > 0 {
                    f.heirs += 1;
                    f.capital = 4.;
                    f.share = 0.05;
                    record(
                        &mut self.events,
                        y,
                        c,
                        "Bankruptcy",
                        format!(
                            "{} closed. A successor took over the remaining contracts",
                            f.name
                        ),
                    );
                }
                f.share = (f.share * (1. + 0.014 * edge + f.capital * 0.00012) + 0.003).max(0.01);
                total += f.share
            }
            for f in &mut m.firms {
                f.share /= total
            }
            if let Some(f) = m.firms.iter().max_by(|a, b| a.share.total_cmp(&b.share)) {
                if p.sponsor != f.name && d.counts[6] > 0 {
                    p.sponsor.clone_from(&f.name);
                }
            }
            for k in 0..6 {
                m.dependence[k] = m.dependence[k] * 0.8
                    + 0.2 * p.imports[k] / (p.made[k] + p.imports[k] + 0.00001);
            }
            let commuters = d.employed.iter().sum::<u64>() + d.used[1] + p.work.iter().sum::<u64>();
            let transit = if m.transit > y {
                0.49
            } else if c.era() >= 7 {
                0.31
            } else {
                0.
            };
            m.passengers = (commuters as f64 * transit * p.infrastructure) as u64;
            m.congestion = ((commuters - m.passengers) as f64
                / (c.n as f64 * (0.45 + p.infrastructure))
                * (scale / 430.).min(1.))
            .clamp(0., 1.);
            for k in 0..4 {
                let services = [d.education, d.harvest, c.trade.min(1.), d.output.min(1.)][k];
                m.access[k] = (0.91 * m.access[k]
                    + 0.09 * (p.infrastructure * 0.65 + services * 0.35 - c.damage * 0.24))
                    .clamp(0.05, 1.);
                let income = (p.wages + 0.23) * (0.44 + m.access[k] + [0.12, -0.12, 0.29, 0.][k])
                    / (m.cpi + 0.2);
                m.incomes[k] = (m.incomes[k] * 0.91 + income * 0.09).clamp(0.04, 4.);
            }
            p.strain =
                (p.strain + (m.incomes[2] - m.incomes[1]).max(0.) * 0.025 + m.congestion * 0.03)
                    .min(1.);
            m.restored = 0;
            for k in 0..8 {
                let new = d.counts[k];
                let old = m.prior[k];
                m.added[k] = new.saturating_sub(old);
                let abandoned = old.saturating_sub(new);
                let rebuilt = m.vacated[k].min(m.added[k]);
                m.restored += rebuilt;
                m.vacated[k] = (m.vacated[k] - rebuilt) * 9 / 10 + abandoned;
            }
            m.prior = d.counts;
            m.history.push([m.cpi, activity, c.wealth]);
            if m.history.len() > 32 {
                m.history.remove(0);
            }
        }
    }
    pub fn region_life(&self, i: usize) -> Value {
        let c = &self.cities[i];
        let p = &self.living.places[i];
        let m = &self.systems.towns[i];
        let d = &c.district;
        let units = &c.units;
        let mut residents = vec![];
        let mut job_counts = d.employed.to_vec();
        job_counts.extend(p.work);
        let samples = c.n.min(144);
        let mut u = 0;
        let mut offset = 0;
        for j in 0..samples {
            let slot = j * c.n / samples;
            while u + 1 < units.len() && slot >= offset + units[u].headcount {
                offset += units[u].headcount;
                u += 1
            }
            let person = &units[u];
            let seed = person
                .id
                .wrapping_mul(2654435761)
                .wrapping_add((slot - offset) * 71);
            let ward = (slot / [6, 12, 30, 96, 240][d.level] % 4) as usize;
            let home = if slot < d.used[0] {
                Some(slot / [6, 12, 30, 96, 240][d.level])
            } else {
                None
            };
            let mut role = None;
            let mut job = slot;
            if job < d.used[1] {
                role = Some(1)
            } else {
                job -= d.used[1];
                for (k, &num) in job_counts.iter().enumerate() {
                    if job < num {
                        role = Some(k);
                        break;
                    }
                    job -= num;
                }
            }
            residents.push(json!({"id":person.id,"member":slot-offset,"home":home,"ward":ward,"role":role,
                "student":slot<d.used[1],"workplace":job,"born":person.born,"parent":person.parent,"genes":person.genes,
                "income":m.incomes[ward],"transit":role.is_some() && seed%10000 < (m.passengers*10000/(job_counts.iter().sum::<u64>()+d.used[1]).max(1))}));
        }
        let connects = |ship: &&Shipment| ship.a == i || ship.b == i;
        json!({"town":m,"residents":residents,"index":i,"transit":self.systems.freight.iter().filter(connects).collect::<Vec<_>>(),
            "arrivals":self.systems.arrivals.iter().filter(connects).collect::<Vec<_>>()})
    }
}
