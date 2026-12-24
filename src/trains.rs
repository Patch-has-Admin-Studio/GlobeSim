//! Replacement parties are counted at the origin until they arrive. The
//! reservation reduces civilian labor and prevents duplicate recruitment.
use crate::{war::Campaign, *};
use serde::{Deserialize, Serialize};
#[derive(Default, Serialize, Deserialize)]
pub struct Supply {
    pub columns: Vec<Column>,
}
#[derive(Serialize, Deserialize)]
pub struct Column {
    pub sides: [usize; 2],
    pub start: u64,
    pub side: usize,
    pub from: usize,
    pub to: usize,
    pub raised: u64,
    pub due: u64,
    pub ended: Option<u64>,
    pub path: Vec<usize>,
    pub count: u64,
    pub status: String,
    pub allied: bool,
    pub stores: f64,
    pub fuel: f64,
    pub spares: f64,
    nations: [usize; 2],
}
impl Supply {
    pub fn report(&self, w: &Campaign, y: u64) -> Value {
        json!(self
            .columns
            .iter()
            .filter(|c| c.sides == w.sides
                && c.start == w.started
                && c.ended.is_none_or(|v| v + 2 >= y))
            .collect::<Vec<_>>())
    }
    pub fn reserved(&self, i: usize) -> u64 {
        self.columns
            .iter()
            .filter(|c| c.from == i && c.ended.is_none())
            .map(|c| c.count)
            .sum()
    }
}
impl Sim {
    fn close_column(&mut self, col: &mut Column, arrive: bool) {
        let target = if arrive { col.to } else { col.from };
        if arrive {
            col.count = col.count.min(self.cities[col.from].n.saturating_sub(1));
            self.cities[col.from].n -= col.count;
            self.cities[col.to].n += col.count;
        }
        self.living.places[target].reserve[5] += col.stores;
        self.living.places[target].reserve[4] += col.spares;
        self.corridors.receive_fuel(target, col.fuel);
        col.status = if arrive { "Arrived" } else { "Recalled" }.into();
        col.ended = Some(self.year);
        if col.count >= 250 || !arrive {
            let text = format!(
                "{} · {} replacements from {} to {} via region {}",
                col.status,
                col.count,
                self.cities[col.from].name,
                self.cities[col.to].name,
                col.path[col.path.len() / 2]
            );
            self.land_note(col.to, col.path[col.path.len() / 2], "Reinforcements", text);
        }
    }
    pub(crate) fn recall_columns(&mut self) {
        let mut columns = std::mem::take(&mut self.service.trains.columns);
        for c in &mut columns {
            if c.ended.is_none()
                && !self
                    .wars
                    .iter()
                    .any(|w| w.sides == c.sides && w.started == c.start)
            {
                self.close_column(c, false);
            }
        }
        columns.retain(|c| c.ended.is_none_or(|v| v + 2 >= self.year));
        self.service.trains.columns = columns;
    }
    pub(crate) fn replacements(
        &mut self,
        w: &Campaign,
        k: usize,
        open: bool,
        allies: &[usize],
        donors: &[usize],
        bases: &mut Vec<usize>,
    ) -> u64 {
        let y = self.year;
        let to = w.sides[k];
        let mut arrived = 0;
        let mut columns = std::mem::take(&mut self.service.trains.columns);
        for c in &mut columns {
            if c.ended.is_some() || c.sides != w.sides || c.start != w.started || c.side != k {
                continue;
            }
            let enabled = open
                && self.cities[c.from].n > 1
                && self.cities[c.from].embargo <= y
                && [self.cities[c.from].nation, self.cities[to].nation] == c.nations
                && (!c.allied || allies.contains(&c.from))
                && self.journey(c.from, to).is_some_and(|p| p.path == c.path);
            if !enabled {
                self.close_column(c, false);
            } else if y >= c.due {
                self.close_column(c, true);
                arrived += c.count;
                bases.push(c.from);
                if c.allied {
                    if let Some(f) = self.diplomacy.forces.get_mut(&w.sides) {
                        f.troops[k] += c.count;
                    }
                }
            }
        }
        self.service.trains.columns = columns;
        if y % 2 != 0 || !open {
            return arrived;
        }
        let limit = self.cities[to].n / 400;
        for &from in allies.iter().chain(donors) {
            let c = &self.cities[from];
            let allied = allies.contains(&from);
            let Some(j) = self.journey(from, to) else {
                continue;
            };
            let share = self.network.throughput(&j.path);
            let spare = (c.n / 5).saturating_sub(self.service.trains.reserved(from));
            let levy = if allied {
                (c.n / 550).max(1).min((limit * 2).max(1))
            } else {
                (c.n / 900).min(limit)
            };
            let count = ((levy as f64 * share).round() as u64).min(spare);
            if count == 0
                || self
                    .service
                    .trains
                    .columns
                    .iter()
                    .any(|q| q.raised == y && q.from == from && q.to == to)
            {
                continue;
            }
            let nations = [c.nation, self.cities[to].nation];
            let speed = 420. + c.era().min(25) as f64 * 28.;
            let due = y + ((j.cost as f64 / speed).ceil() as u64).clamp(1, 12);
            let p = &mut self.living.places[from];
            let request = (count as f64).sqrt() * 0.005;
            let stores = (p.reserve[5] * 0.06).min(request);
            let spares = (p.reserve[4] * 0.04).min(request * 0.5);
            p.reserve[5] -= stores;
            p.reserve[4] -= spares;
            let fuel = self.corridors.send_fuel(from, request);
            self.cities[from].wealth *= 0.99;
            self.service.trains.columns.push(Column {
                sides: w.sides,
                start: w.started,
                side: k,
                from,
                to,
                raised: y,
                due,
                ended: None,
                path: j.path,
                count,
                status: "En route".into(),
                allied,
                stores,
                fuel,
                spares,
                nations,
            });
        }
        arrived
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn route_closure_returns_stores_once_and_releases_the_reservation() {
        let mut s = Sim::new(721);
        let v = s.cities[0].tile;
        let d = s.tiles[v].near[0];
        s.tiles[d].h = 155.;
        s.cities[2].tile = d;
        s.cities[2].nation = s.cities[0].nation;
        for c in &mut s.cities {
            c.n = 9000;
        }
        s.prepare_corridors();
        s.year = 2;
        s.living.places[2].reserve[5] = 1.;
        let before = s.population();
        let w = Campaign::new(0, 1, &s.cities[0], &s.cities[1], "supply", 1, &mut s.events);
        let mut bases = vec![];
        assert_eq!(s.replacements(&w, 0, true, &[], &[2], &mut bases), 0);
        assert!(s.service.trains.reserved(2) > 0 && s.living.places[2].reserve[5] < 1.);
        s.transport_year();
        let report = s.network.report();
        assert_eq!(report["trips"][0][5], 3);
        assert_eq!(report["trips"][0][6], report["edges"][0][5]);
        s.year = 3;
        assert_eq!(s.replacements(&w, 0, false, &[], &[], &mut bases), 0);
        assert_eq!(s.replacements(&w, 0, true, &[], &[], &mut bases), 0);
        assert_eq!(s.service.trains.reserved(2), 0);
        assert_eq!(s.living.places[2].reserve[5], 1.);
        assert_eq!(s.population(), before);
    }
}
