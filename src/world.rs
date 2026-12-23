use serde::{Deserialize, Serialize};
use std::collections::HashMap;
#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct Tile {
    pub p: [f64; 3],
    pub near: Vec<usize>,
    pub h: f64,
    pub rain: f64,
    pub ore: f64,
    pub river: bool,
    pub wildlife: f64,
    pub adaptation: f64,
    pub forest: f64,
    pub fauna: String,
}
pub fn rand(seed: &mut u64) -> f64 {
    *seed = seed
        .wrapping_mul(6364136223846793005)
        .wrapping_add(1442695040888963407);
    (*seed >> 11) as f64 / 9007199254740992.
}
fn norm(p: [f64; 3]) -> [f64; 3] {
    let d = p.iter().map(|x| x * x).sum::<f64>().sqrt();
    p.map(|x| x / d)
}
pub fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
pub fn generate(seed: &mut u64) -> (Vec<Tile>, Vec<[usize; 3]>) {
    let g = (1. + 5f64.sqrt()) / 2.;
    let mut v = vec![
        [-1., g, 0.],
        [1., g, 0.],
        [-1., -g, 0.],
        [1., -g, 0.],
        [0., -1., g],
        [0., 1., g],
        [0., -1., -g],
        [0., 1., -g],
        [g, 0., -1.],
        [g, 0., 1.],
        [-g, 0., -1.],
        [-g, 0., 1.],
    ]
    .into_iter()
    .map(norm)
    .collect::<Vec<_>>();
    let mut f = vec![
        [0, 11, 5],
        [0, 5, 1],
        [0, 1, 7],
        [0, 7, 10],
        [0, 10, 11],
        [1, 5, 9],
        [5, 11, 4],
        [11, 10, 2],
        [10, 7, 6],
        [7, 1, 8],
        [3, 9, 4],
        [3, 4, 2],
        [3, 2, 6],
        [3, 6, 8],
        [3, 8, 9],
        [4, 9, 5],
        [2, 4, 11],
        [6, 2, 10],
        [8, 6, 7],
        [9, 8, 1],
    ];
    for _ in 0..6 {
        let mut cache = HashMap::new();
        let mut mid = |a: usize, b: usize| {
            *cache.entry((a.min(b), a.max(b))).or_insert_with(|| {
                v.push(norm(std::array::from_fn(|i| v[a][i] + v[b][i])));
                v.len() - 1
            })
        };
        f = f
            .into_iter()
            .flat_map(|[a, b, c]| {
                let (x, y, z) = (mid(a, b), mid(b, c), mid(c, a));
                [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]
            })
            .collect();
    }
    let waves: Vec<_> = (0..60)
        .map(|i| {
            let freq = 3. * 1.86f64.powi(i / 10);
            (
                norm([rand(seed) - 0.5, rand(seed) - 0.5, rand(seed) - 0.5]).map(|x| x * freq),
                rand(seed) * 6.28,
                0.64f64.powi(i / 10),
            )
        })
        .collect();
    let mut tiles = v
        .into_iter()
        .map(|p| {
            let noise = |q| {
                waves
                    .iter()
                    .map(|(d, o, w)| (dot(q, *d) + o).sin() * w)
                    .sum::<f64>()
            };
            let [x, y, z] = p;
            let h = (noise(p) - 1.15) * 900.;
            let rain = (0.55 + noise([z, x, y]) * 0.095 + 0.14 * (y * 10.).cos()).clamp(0.03, 1.);
            let mut t = Tile {
                p,
                near: vec![],
                h,
                rain,
                ore: (rand(seed) * 0.55 + h.max(0.) / 6500.).min(1.),
                river: h > 0. && rain > 0.56 && rand(seed) < 0.17,
                wildlife: 0.6,
                adaptation: 0.,
                forest: 0.,
                fauna: String::new(),
            };
            t.refresh();
            t
        })
        .collect::<Vec<_>>();
    for &[a, b, c] in &f {
        for (i, j) in [(a, b), (b, c), (c, a)] {
            tiles[i].near.push(j);
        }
    }
    for i in 0..tiles.len() {
        if tiles[i].h > 0. && tiles[i].near.iter().any(|&j| tiles[j].h <= 0.) {
            tiles[i].h = tiles[i].h.min(260.);
            tiles[i].refresh();
        }
    }
    (tiles, f)
}
impl Tile {
    pub fn temp(&self, year: u64) -> f64 {
        31. - 53. * self.p[1].abs().powf(1.65) - self.h.max(0.) * 0.006
            + 3. * (year as f64 / 430.).sin()
    }
    pub fn habitat(&self) -> usize {
        if self.h <= 0. {
            3
        } else if self.h < 320. {
            0
        } else if self.h > 1850. {
            2
        } else {
            1
        }
    }
    pub fn refresh(&mut self) {
        self.forest = if self.h > 0. {
            (self.rain * (self.temp(0) + 12.) / 27.).clamp(0., 1.)
        } else {
            0.
        };
        self.fauna = if self.temp(0) < 0. {
            "Musk ox"
        } else if self.habitat() == 3 {
            "Shoals"
        } else if self.habitat() == 2 {
            "Ibex"
        } else if self.habitat() == 0 {
            "Seal"
        } else if self.forest > 0.65 {
            "Forest deer"
        } else {
            "Antelope"
        }
        .into();
    }
    pub fn resources(&self) -> [f64; 5] {
        [
            self.rain + self.wildlife * 0.4 + if self.river { 0.3 } else { 0. },
            self.forest,
            self.ore,
            if self.habitat() == 0 { 1. } else { 0.06 },
            self.adaptation * self.wildlife,
        ]
    }
}
