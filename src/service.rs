//! Campaign registers are separate from older bincode layouts. The server
//! retains section strengths, and only sends a detailed roll on request.
use crate::{war::Campaign, *};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
type Pair = [usize; 2];

#[derive(Default, Serialize, Deserialize)]
pub struct Service {
    pub rolls: BTreeMap<Pair, Register>,
    pub trains: crate::trains::Supply,
}
#[derive(Default, Serialize, Deserialize)]
pub struct Register {
    pub start: u64,
    pub year: u64,
    next: [[usize; 3]; 2],
    pub armies: [Vec<Battalion>; 2],
    pub reports: BTreeMap<Pair, [Brief; 2]>,
}
#[derive(Default, Serialize, Deserialize, Clone)]
pub struct Brief {
    pub estimate: u64,
    pub confidence: f64,
    pub reason: String,
    pub experience: f64,
    pub scouts: u64,
    pub actual: u64,
    pub last_seen: u64,
    pub combat: f64,
    pub equipment: f64,
    pub weather: f64,
}
#[derive(Default, Serialize, Deserialize)]
pub struct Battalion {
    pub id: usize,
    pub wing: usize,
    pub raised: u64,
    pub sector: usize,
    pub edge: Pair,
    pub arrived: u16,
    pub released: u16,
    pub experience: u16,
    pub role: u8,
    pub opening: u16,
    pub lost: [u16; 4],
    pub fought: bool,
    // Sections retain their slot, including vacancies, until disbandment.
    sections: Vec<u8>,
}

const ROLES: [&str; 7] = [
    "Line infantry",
    "Scouts",
    "Engineers",
    "Medical",
    "Support",
    "Mounted",
    "Armored",
];
impl Battalion {
    pub fn standing(&self) -> u16 {
        self.opening - self.lost.iter().sum::<u16>()
    }
    pub fn sections_at(&self, q: usize) -> Vec<u8> {
        let mut slots = self.sections.clone();
        for j in 0..q.min(4) {
            let mut left = self.lost[j];
            if left == 0 {
                continue;
            }
            // Rotate the leading section between engagements. Walk the line
            // before applying a second loss to any occupied slot.
            let mut at = (self.id * 17 + usize::from(self.experience) * 11 + j * 31) % 60;
            while left > 0 {
                if slots[at] > 0 {
                    slots[at] -= 1;
                    left -= 1;
                }
                at = (at + 13) % 60;
            }
        }
        slots
    }
    fn carry_forward(&mut self) {
        self.sections = self.sections_at(4);
        self.opening = self.standing();
        self.lost = [0; 4];
        self.arrived = 0;
        self.released = 0;
        if self.fought {
            self.experience = self.experience.saturating_add(1);
        }
        self.fought = false;
    }
    fn resize(&mut self, n: u16) {
        if n > self.opening {
            self.arrived = n - self.opening;
            let mut count = self.arrived;
            for section in &mut self.sections {
                let add = count.min((10 - *section) as u16);
                *section += add as u8;
                count -= add;
                if count == 0 {
                    break;
                }
            }
        } else {
            self.released = self.opening - n;
            let mut count = self.released;
            for section in self.sections.iter_mut().rev() {
                let take = count.min(*section as u16);
                *section -= take as u8;
                count -= take;
                if count == 0 {
                    break;
                }
            }
        }
        self.opening = n;
    }
    pub fn assign_role(&mut self, tier: usize) {
        self.role = match self.id % 12 {
            0 | 7 => 1,
            2 if tier >= 1 => 2,
            5 => 3,
            8 => 4,
            1 | 6 | 9 if tier >= 5 => 6,
            1 | 6 if tier >= 2 => 5,
            _ => 0,
        }
    }
    pub fn specialty(&self, ground: &str) -> f64 {
        match (self.role, ground) {
            (2, "River" | "Mountain pass") => 0.23,
            (1, "Woods") => 0.11,
            (5 | 6, "Open") => 0.16,
            (6, "Mountain pass" | "Woods") => -0.14,
            (3 | 4, _) => -0.06,
            _ => 0.,
        }
    }
}
impl Register {
    pub fn prepare(&mut self, w: &Campaign, year: u64) {
        if self.start != w.started {
            *self = Self::default();
        }
        self.year = year;
        self.start = w.started;
        for k in 0..2 {
            let list = &mut self.armies[k];
            list.retain(|b| b.standing() > 0);
            for b in list.iter_mut() {
                b.carry_forward();
            }
            for wing in 0..3 {
                let need = w.forces[k][wing];
                let total = list
                    .iter()
                    .filter(|b| b.wing == wing)
                    .map(|b| b.opening as u64)
                    .sum::<u64>();
                let mut down = total.saturating_sub(need);
                if down > 0 {
                    for b in list.iter_mut().rev().filter(|b| b.wing == wing) {
                        let take = down.min(b.opening as u64);
                        b.resize(b.opening - take as u16);
                        down -= take;
                        if down == 0 {
                            break;
                        }
                    }
                }
                let mut up = need.saturating_sub(total);
                if up > 0 {
                    for b in list
                        .iter_mut()
                        .filter(|b| b.wing == wing && b.opening < 600)
                    {
                        let add = up.min(600 - b.opening as u64);
                        b.resize(b.opening + add as u16);
                        up -= add;
                        if up == 0 {
                            break;
                        }
                    }
                }
                while up > 0 {
                    let id = 3 * self.next[k][wing] + wing;
                    self.next[k][wing] += 1;
                    let mut b = Battalion {
                        id,
                        wing,
                        raised: year,
                        sections: vec![0; 60],
                        ..Default::default()
                    };
                    b.resize(up.min(600) as u16);
                    up -= b.opening as u64;
                    list.push(b);
                }
            }
            list.sort_unstable_by_key(|b| b.id);
        }
    }
    pub fn active(&self, k: usize, id: usize) -> bool {
        self.armies[k]
            .binary_search_by_key(&id, |b| b.id)
            .is_ok_and(|j| self.armies[k][j].standing() > 0)
    }
    pub fn apply_losses(
        &mut self,
        side: usize,
        units: &[usize],
        q: usize,
        before: [u64; 3],
        after: [u64; 3],
        contact: [bool; 3],
    ) {
        let mut seen = [0u64; 3];
        for &index in units {
            let b = &mut self.armies[side][index];
            let wing = b.wing;
            if before[wing] == 0 || b.standing() == 0 || !contact[wing] {
                continue;
            }
            b.fought = true;
            let dead = before[wing] - after[wing];
            let cut = |n: u64| u128::from(n) * u128::from(dead) / u128::from(before[wing]);
            let prev = seen[wing];
            seen[wing] += b.standing() as u64;
            b.lost[q] = (cut(seen[wing]) - cut(prev)) as u16;
        }
    }
}
impl Sim {
    pub fn service_year(&mut self) {
        self.service.rolls.retain(|s, r| {
            self.wars
                .iter()
                .any(|w| w.sides == *s && w.started == r.start)
        });
    }
    pub fn record_muster(&self, db: &Connection, w: &Campaign) {
        let Some(book) = self
            .service
            .rolls
            .get(&w.sides)
            .filter(|b| b.start == w.started && b.year == self.year)
        else {
            return;
        };
        for k in 0..2 {
            let data = bincode::serialize(&book.armies[k]).unwrap();
            db.execute(
                "INSERT OR REPLACE INTO musters(start,a,b,year,side,units) VALUES(?,?,?,?,?,?)",
                params![
                    w.started,
                    w.sides[0],
                    w.sides[1],
                    self.year,
                    k,
                    miniz_oxide::deflate::compress_to_vec_zlib(&data, 2)
                ],
            )
            .unwrap();
        }
    }
}
#[derive(Deserialize)]
pub struct Inspect {
    start: u64,
    a: usize,
    b: usize,
    year: u64,
    side: usize,
    unit: Option<usize>,
}
fn inspect(db: &Connection, t: &Inspect) -> rusqlite::Result<Value> {
    let mut q=db.prepare("SELECT year,units FROM musters WHERE start=? AND a=? AND b=? AND side=? AND year BETWEEN ? AND ? ORDER BY year DESC LIMIT 120")?;
    let first = if t.unit.is_some() { t.start } else { t.year };
    let mut rows = q.query(params![t.start, t.a, t.b, t.side, first, t.year])?;
    let mut out = Vec::new();
    while let Some(row) = rows.next()? {
        let year: u64 = row.get(0)?;
        let raw: Vec<u8> = row.get(1)?;
        let Ok(bytes) =
            miniz_oxide::inflate::decompress_to_vec_zlib_with_limit(&raw, 64 * 1024 * 1024)
        else {
            continue;
        };
        let Ok(army) = bincode::deserialize::<Vec<Battalion>>(&bytes) else {
            continue;
        };
        if let Some(id) = t.unit {
            let Ok(n) = army.binary_search_by_key(&id, |b| b.id) else {
                break;
            };
            let b = &army[n];
            let mut counts = vec![b.sections.clone()];
            for quarter in 1..=4 {
                counts.push(b.sections_at(quarter));
            }
            out.push(json!({"year":year,"edge":b.edge,"sector":b.sector,"role":ROLES[b.role as usize],"arrived":b.arrived,"released":b.released,"experience":b.experience,"raised":b.raised,"strengths":counts,"fought":b.fought}));
            if year <= b.raised {
                break;
            }
        } else {
            for b in &army {
                if b.opening > 0 {
                    out.push(json!([
                        b.id,
                        b.wing,
                        b.sector,
                        b.opening,
                        b.lost,
                        b.role,
                        b.experience
                    ]));
                }
            }
        }
    }
    Ok(json!({"rows":out,"roles":ROLES}))
}
pub async fn muster(
    State(g): State<Shared>,
    Query(q): Query<Inspect>,
) -> Result<Json<Value>, StatusCode> {
    if q.side > 1
        || q.start > q.year
        || q.year > i64::MAX as u64
        || q.a > i64::MAX as usize
        || q.b > i64::MAX as usize
    {
        return Err(StatusCode::BAD_REQUEST);
    }
    let game = g.lock().unwrap();
    inspect(&game.db.0, &q)
        .map(Json)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn battle() -> (Sim, Campaign) {
        let mut s = Sim::new(721);
        let mut w = Campaign::new(0, 1, &s.cities[0], &s.cities[1], "a pass", 1, &mut s.events);
        w.forces = [[1201, 0, 0], [400, 0, 0]];
        (s, w)
    }
    #[test]
    fn casualty_records_balance_and_sections_keep_their_places() {
        let (_, mut w) = battle();
        let mut r = Register::default();
        r.prepare(&w, 2);
        let mut n = 1201;
        for q in 0..4 {
            r.apply_losses(0, &[0, 1, 2], q, [n, 0, 0], [n - 17, 0, 0], [true; 3]);
            n -= 17;
            assert_eq!(
                r.armies[0]
                    .iter()
                    .flat_map(|b| b.sections_at(q + 1))
                    .map(u64::from)
                    .sum::<u64>(),
                n
            );
        }
        let before = r.armies[0][0].sections_at(4);
        w.forces[0][0] = n;
        r.prepare(&w, 3);
        assert_eq!(r.armies[0][0].sections, before);
        assert_eq!(r.armies[0][0].experience, 1);
        assert_eq!(r.armies[0][0].raised, 2);
        assert!(!r.active(0, 6));
        w.forces[0][0] = 1220;
        r.prepare(&w, 4);
        assert!(!r.active(0, 6));
        assert!(r.active(0, 9));
        assert_eq!(
            r.armies[0].iter().map(|b| b.arrived as u64).sum::<u64>(),
            1220 - n
        );
    }
    #[test]
    fn archive_answers_a_single_unit_without_mutating_the_world() {
        let (mut s, w) = battle();
        let mut db = crate::db::Db::open(":memory:");
        s.wars.push(w.clone());
        for y in 2..=4 {
            s.year = y;
            s.service.rolls.entry(w.sides).or_default().prepare(&w, y);
            db.save(&mut s);
        }
        let before = s.rng;
        let mut t = Inspect {
            a: 0,
            b: 1,
            start: 1,
            year: 3,
            side: 0,
            unit: Some(0),
        };
        let details = inspect(&db.0, &t).unwrap();
        assert_eq!(details["rows"].as_array().unwrap().len(), 2);
        assert_eq!(details["rows"][0]["strengths"][4][59], 10);
        t.unit = None;
        let roster = inspect(&db.0, &t).unwrap();
        assert_eq!(roster["rows"][2][3], 1);
        t.side = 1;
        assert_eq!(
            inspect(&db.0, &t).unwrap()["rows"]
                .as_array()
                .unwrap()
                .len(),
            1
        );
        assert_eq!(s.rng, before);
    }
}
