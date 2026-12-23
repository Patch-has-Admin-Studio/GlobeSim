use crate::world::rand;
use serde::{Deserialize, Serialize};
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct PopulationUnit {
    pub id: u64,
    pub parent: u64,
    pub born: u64,
    pub headcount: u64,
    pub genes: [f32; 9],
    pub ambition: f32,
    pub trust: f32,
    pub rival: u64,
    pub memory: i32,
    pub goods: f32,
    pub trade: u8,
}
pub fn tier(n: u64) -> u8 {
    match n {
        0..1500 => 0,
        1500..15000 => 1,
        15000..150000 => 2,
        _ => 3,
    }
}
pub fn resize(
    units: &mut Vec<PopulationUnit>,
    n: u64,
    tier: u8,
    next: &mut u64,
    year: u64,
    rng: &mut u64,
) {
    let size = [1, 6, 180, 25000][tier as usize];
    let count = (n.div_ceil(size) as usize).min(if tier == 3 { 32 } else { usize::MAX });
    if count == 0 {
        units.clear();
        return;
    }
    while units.len() > count {
        let old = units.pop().unwrap();
        let i = units.len() % count;
        let a = &mut units[i];
        let w = old.headcount as f32 / (old.headcount + a.headcount).max(1) as f32;
        for j in 0..9 {
            a.genes[j] += (old.genes[j] - a.genes[j]) * w
        }
        a.trust += (old.trust - a.trust) * w;
        a.ambition += (old.ambition - a.ambition) * w;
        a.goods += old.goods;
        a.headcount += old.headcount;
    }
    while units.len() < count {
        let mut child = if units.is_empty() {
            PopulationUnit {
                id: 0,
                parent: 0,
                born: 0,
                headcount: 1,
                genes: [0.; 9],
                ambition: 0.5,
                trust: 0.5,
                rival: 0,
                memory: 0,
                goods: 0.,
                trade: 0,
            }
        } else {
            let i = (rand(rng) * units.len() as f64) as usize;
            units[i].clone()
        };
        child.parent = child.id;
        *next += 1;
        child.id = *next;
        child.born = year;
        child.trust = rand(rng) as f32;
        child.ambition = rand(rng) as f32;
        child.rival = units.last().map_or(0, |u| u.id);
        child.goods = 0.;
        child.trade = (rand(rng) * 5.) as u8;
        units.push(child);
    }
    for (i, u) in units.iter_mut().enumerate() {
        u.headcount = n / count as u64 + u64::from((i as u64) < n % count as u64)
    }
}
#[cfg(test)]
#[test]
fn round_trip() {
    let (mut u, mut id, mut rng) = (vec![], 0, 4);
    for n in [40, 1800, 17000, 300000, 10000, 132] {
        resize(&mut u, n, tier(n), &mut id, 1, &mut rng);
        assert_eq!(u.iter().map(|x| x.headcount).sum::<u64>(), n);
        assert_eq!(u[0].id, 1);
    }
    assert_eq!(u.len(), 132);
}
