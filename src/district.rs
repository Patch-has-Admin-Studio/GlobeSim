use crate::{sim::City, world::Tile};
use serde::{Deserialize, Serialize};
#[derive(Default, Clone, Debug, Serialize, Deserialize)]
pub struct District {
    pub counts: [u64; 8],
    pub capacity: [u64; 8],
    pub used: [u64; 8],
    pub jobs: [u64; 8],
    pub employed: [u64; 8],
    pub education: f64,
    pub health: f64,
    pub output: f64,
    pub housing: f64,
    pub employment: f64,
    pub harvest: f64,
    pub style: String,
    pub level: usize,
    pub material: String,
    pub roof: String,
    pub tint: usize,
}
fn ratio(a: u64, b: u64) -> f64 {
    a as f64 / b.max(1) as f64
}
impl City {
    pub fn develop(&mut self, t: &Tile, initial: bool) {
        let n = self.n;
        let level = if self.tech.contains(&24) {
            4
        } else if self.tech.contains(&18) {
            3
        } else if self.tech.contains(&12) {
            2
        } else if self.n >= 500 || self.tech.len() >= 2 {
            1
        } else {
            0
        };
        let zone = t.habitat().min(2);
        let genes = self.units.first().map_or([0.; 9], |u| u.genes);
        let adaptation = genes[zone * 3 + 1] as f64;
        let b = &mut self.district;
        b.level = level;
        b.style = match zone {
            0 => {
                if adaptation > 0.35 {
                    "Tidal courtyard"
                } else {
                    "Stilt village"
                }
            }
            2 => {
                if adaptation > 0.35 {
                    "Cliff terraces"
                } else {
                    "Alpine lodge"
                }
            }
            _ => {
                if t.rain < 0.4 {
                    "Dryland courtyard"
                } else if adaptation > 0.35 {
                    "Garden district"
                } else {
                    "River valley"
                }
            }
        }
        .into();
        b.material = if t.forest > 0.55 && level < 3 {
            "Timber"
        } else if zone == 2 || t.ore > 0.7 {
            "Stone"
        } else if level >= 3 {
            "Concrete"
        } else {
            "Earth brick"
        }
        .into();
        b.roof = if zone == 2 || t.rain > 0.72 {
            "Steep"
        } else if zone == 0 {
            "Raised"
        } else if t.rain < 0.4 {
            "Flat"
        } else {
            "Gabled"
        }
        .into();
        b.tint = (self.culture * 7.) as usize % 6;
        let size = [1, 2, 5, 16, 40][level];
        let labor = n * 52 / 100;
        let students = n / 5;
        let sick = n / 14;
        let needs = [
            n,
            students,
            labor * 30 / 100,
            n,
            labor * 35 / 100,
            sick,
            labor * 20 / 100,
            labor * 15 / 100,
        ];
        let seats = [
            6 * size,
            18 * size,
            10 * size,
            90 * size,
            8 * size,
            10 * size,
            10 * size,
            12 * size,
        ];
        let staff = [
            0,
            2 * size,
            10 * size,
            2 * size,
            8 * size,
            3 * size,
            10 * size,
            12 * size,
        ];
        for k in 0..8 {
            let desired = if n == 0
                || level == 0 && matches!(k, 1 | 2 | 5 | 6 | 7)
                || level == 1 && matches!(k, 5 | 7)
            {
                0
            } else {
                needs[k].div_ceil(seats[k])
            };
            let count = &mut b.counts[k];
            if initial {
                *count = desired
            } else {
                if self.damage > 0.12 {
                    *count =
                        count.saturating_sub((*count as f64 * self.damage * 0.19).ceil() as u64)
                }
                let budget = 1
                    + (*count as f64 * (0.055 + self.wealth.min(250.) / 2500. + b.output * 0.035))
                        as u64;
                if *count < desired {
                    *count += budget.min(desired - *count)
                } else if *count > desired {
                    *count -= (*count - desired).div_ceil(5)
                }
            }
            b.capacity[k] = *count * seats[k];
            b.jobs[k] = *count * staff[k];
            b.used[k] = b.capacity[k].min(needs[k]);
        }
        let openings = b.jobs.iter().sum::<u64>();
        let available = labor.min(openings);
        let mut remaining = available;
        for k in 0..8 {
            b.employed[k] = b.jobs[k] * available / openings.max(1);
            remaining -= b.employed[k]
        }
        for k in [4, 1, 5, 3, 2, 6, 7] {
            let extra = remaining.min(b.jobs[k] - b.employed[k]);
            b.employed[k] += extra;
            remaining -= extra;
        }
        for k in [2, 4, 6, 7] {
            b.used[k] = b.employed[k]
        }
        b.housing = ratio(b.used[0], n);
        b.employment = ratio(available, labor);
        let service = |k: usize| ratio(b.used[k], needs[k]) * ratio(b.employed[k], b.jobs[k]);
        b.education = b.education * 0.94 + service(1) * 0.06;
        b.health = service(5) * 0.72 + service(3) * 0.28;
        b.output = ratio(b.employed[2], needs[2]).min(1.) * (0.5 + t.ore * 0.4 + adaptation * 0.35);
        b.harvest = ratio(b.employed[4], needs[4]).min(1.) * (1. + adaptation * 0.25);
    }
}
