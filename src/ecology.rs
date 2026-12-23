use crate::{
    sim::{record, Sim},
    world::Tile,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

// Four local populations. Biomass is a fraction of regional carrying capacity.
#[derive(Clone, Copy, Serialize, Deserialize, Debug)]
pub struct Species {
    pub biomass: f32,
    pub niche: f32,
    pub origin: u32,
    pub branch: u16,
    pub since: u64,
}
#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct Habitat {
    pub web: [Species; 4],
    pub biome: u8,
    pub protected: u64,
    pub lost: u32,
    pub returned: u32,
    pub last: u64,
}
const NAMES: [[&str; 4]; 6] = [
    ["Salt cedar", "Shore grass", "Silver mullet", "Reef seal"],
    ["River oak", "Amber millet", "Grass deer", "Dusk wolf"],
    ["Stone fir", "Blue sedge", "Hill ibex", "Snow cat"],
    ["Ribbon kelp", "Sea bloom", "Shoal fish", "Grey shark"],
    ["Sun thorn", "Dune moss", "Sand hare", "Pale fox"],
    ["Frost pine", "Lichen", "Musk ox", "Ice wolf"],
];
fn biome(t: &Tile) -> u8 {
    if t.h <= 0. {
        3
    } else if t.temp(0) < -4. {
        5
    } else if t.rain < 0.28 && t.habitat() == 1 {
        4
    } else {
        t.habitat() as u8
    }
}
fn unit(x: u64) -> f32 {
    let mut z = x.wrapping_mul(0x9e3779b97f4a7c15);
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
    ((z ^ (z >> 27)) >> 40) as f32 / 16777216.
}
impl Habitat {
    pub fn new(t: &Tile, id: usize, y: u64) -> Self {
        let b = biome(t);
        let biomass = [
            if b == 3 {
                0.64
            } else {
                t.forest.max(0.08) as f32
            },
            0.45 + t.rain as f32 * 0.37,
            t.wildlife as f32,
            0.24,
        ];
        let web = std::array::from_fn(|i| Species {
            biomass: biomass[i],
            niche: (0.45 * t.rain as f32
                + 0.55 * ((t.temp(y) + 20.) / 55.) as f32
                + 0.12 * (unit((id * 4 + i) as u64) - 0.5))
                .clamp(0., 1.),
            origin: id as u32,
            branch: 0,
            since: y,
        });
        Self {
            web,
            biome: b,
            protected: 0,
            lost: 0,
            returned: 0,
            last: y,
        }
    }
    pub fn report(&self) -> Value {
        let populations:Vec<_>=self.web.iter().enumerate().map(|(i,s)|json!({
            "name":NAMES[self.biome as usize][i],"id":s.origin,"branch":s.branch,"since":s.since,
            "biomass":s.biomass,"niche":s.niche
        })).collect();
        json!({"populations":populations,"protected":self.protected,"extinctions":self.lost,"recoveries":self.returned,"last":self.last})
    }
    pub fn shock(&mut self, amount: f32) {
        for (j, s) in self.web.iter_mut().enumerate() {
            let before = s.biomass;
            s.biomass *= (1. - amount * (0.76 + j as f32 * 0.11)).max(0.);
            if before > 0. && s.biomass < 0.014 {
                s.biomass = 0.;
                self.lost += 1;
            }
        }
    }
    pub fn publish(&self, t: &mut Tile) {
        t.forest = if t.h > 0. {
            self.web[0].biomass as f64
        } else {
            0.
        };
        t.wildlife = self.web[2].biomass as f64;
        t.adaptation = self.web.iter().map(|s| s.niche as f64).sum::<f64>() / 4.;
        let label = if t.wildlife > 0. {
            NAMES[self.biome as usize][2]
        } else {
            "Locally extinct"
        };
        if t.fauna != label {
            t.fauna = label.into()
        }
    }
}
fn advance(
    all: &mut [Habitat],
    t: &mut Tile,
    id: usize,
    y: u64,
    warming: f64,
    pressure: f32,
) -> [u8; 3] {
    let mut h = all[id].clone();
    if (t.h <= 0.) != (h.biome == 3) {
        h = Habitat::new(t, id, y);
        h.publish(t);
        all[id] = h;
        return [0; 3];
    }
    let elapsed = y.saturating_sub(h.last);
    if elapsed == 0 {
        return [0; 3];
    }
    h.last = y;
    let step = (elapsed as f32).min(5.);
    let protected = h.protected > y;
    let use_rate = if protected { pressure * 0.1 } else { pressure };
    let climate = (0.45 * t.rain + 0.55 * ((t.temp(y) + warming + 20.) / 55.)).clamp(0., 1.) as f32;
    let [trees, grass, prey, hunters] = h.web.map(|s| s.biomass);
    let moisture = if h.biome == 3 { 0.8 } else { t.rain as f32 };
    let targets = [
        0.09 + moisture * 0.97 - prey * 0.07 - use_rate * 0.21,
        0.45 + moisture * 0.6 - trees * 0.14 - prey * 0.22 - use_rate * 0.12,
        grass * 0.94 + trees * 0.3 - hunters * 0.31 - use_rate * 0.25,
        prey * 0.56 - use_rate * 0.07,
    ];
    let mut changes = [0; 3];
    for i in 0..4 {
        let s = &mut h.web[i];
        let noise = unit(((id as u64) << 16) ^ y.wrapping_mul(137) ^ ((i + 1) * 79) as u64);
        let potential =
            targets[i] - (s.niche - climate).abs() * 0.56 + if protected { 0.09 } else { 0. };
        if s.biomass == 0. {
            if potential > 0.13 && (protected || noise < 0.06 * step) {
                if let Some(src) = t
                    .near
                    .iter()
                    .map(|&j| &all[j])
                    .find(|b| b.biome == h.biome && b.web[i].biomass > 0.16)
                {
                    *s = src.web[i];
                    s.biomass = 0.055;
                    s.since = y;
                    changes[1] |= 1 << i;
                    h.returned += 1;
                }
            }
            continue;
        }
        s.niche =
            (s.niche + step * (0.015 * (climate - s.niche) + 0.005 * (noise - 0.5))).clamp(0., 1.);
        s.biomass = (s.biomass + step * [0.045, 0.13, 0.105, 0.09][i] * (potential - s.biomass))
            .clamp(0., 1.);
        if s.biomass < 0.014 || (i >= 2 && (if i == 2 { trees + grass } else { prey }) < 0.01) {
            s.biomass = 0.;
            h.lost += 1;
            changes[0] |= 1 << i;
        } else if y - s.since >= 180 && noise < 0.0015 * elapsed as f32 {
            s.branch = s.branch.saturating_add(1);
            s.since = y;
            s.niche = (s.niche + 0.12 * (unit(y + id as u64 + i as u64) - 0.5)).clamp(0., 1.);
            changes[2] |= 1 << i;
        }
    }
    h.publish(t);
    all[id] = h;
    changes
}
impl Sim {
    pub fn ecology(&mut self) {
        let y = self.year;
        // Inhabited regions run annually. The rest of the planet is staggered.
        for c in &self.cities {
            if c.n == 0 {
                continue;
            }
            let id = c.tile;
            let pressure = (c.n as f32 / 1_500_000.).sqrt().min(1.) * 0.72 + c.damage as f32 * 0.44;
            let changed = advance(
                &mut self.systems.habitats,
                &mut self.tiles[id],
                id,
                y,
                self.pollution,
                pressure,
            );
            for (k, bits) in changed.into_iter().enumerate() {
                if bits == 0 {
                    continue;
                }
                let h = &self.systems.habitats[id];
                for j in 0..4 {
                    if bits & (1 << j) == 0 {
                        continue;
                    }
                    let action = [
                        "vanished from this region",
                        "returned from a neighboring habitat",
                        "developed a distinct local variety",
                    ][k];
                    record(
                        &mut self.events,
                        y,
                        c,
                        "Ecology",
                        format!("{} {action}", NAMES[h.biome as usize][j]),
                    );
                }
            }
        }
        for i in (y as usize % 24..self.tiles.len()).step_by(24) {
            let t = &mut self.tiles[i];
            if t.h > 0. {
                t.h *= 0.99995
            }
            advance(&mut self.systems.habitats, t, i, y, self.pollution, 0.);
        }
    }
    pub fn habitat_command(&mut self, id: usize, cmd: &str) {
        let h = &mut self.systems.habitats[id];
        let t = &mut self.tiles[id];
        if (t.h <= 0.) != (h.biome == 3) {
            *h = Habitat::new(t, id, self.year)
        }
        let losses = h.lost;
        let returns = h.returned;
        match cmd {
            "Nature reserve" => h.protected = self.year + 100,
            "Rewild" => {
                for s in &mut h.web {
                    if s.biomass == 0. {
                        h.returned += 1;
                        s.since = self.year;
                    }
                    s.biomass = s.biomass.max(0.28);
                }
            }
            "Wildlife" | "Wild herds" => h.web[2].biomass = 1.,
            "Forest" | "Sanctuary forest" => h.web[0].biomass = 1.,
            "Meteor" | "Volcano" | "Tsunami" => h.shock(1.),
            "Blight" | "Drought" | "Hurricane" | "Flood" => h.shock(0.53),
            _ => {}
        }
        h.publish(t);
        if losses != h.lost || returns != h.returned {
            if let Some(c) = self.cities.iter().find(|c| c.tile == id && c.n > 0) {
                record(
                    &mut self.events,
                    self.year,
                    c,
                    "Ecology",
                    format!(
                        "{} caused {} local extinctions and {} returns",
                        cmd,
                        h.lost - losses,
                        h.returned - returns
                    ),
                )
            }
        }
    }
}
