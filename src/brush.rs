use crate::{sim::*, world::Tile, *};
use std::collections::{BTreeMap, VecDeque};

#[derive(serde::Deserialize)]
pub struct Brush {
    tool: String,
    centers: Vec<usize>,
    rings: u8,
    strength: u16,
    soft: bool,
    commit: Option<[u64; 2]>,
}
struct Edit {
    tile: Tile,
    weight: f64,
}
impl Brush {
    fn plan(&self, s: &Sim) -> Result<BTreeMap<usize, Edit>, String> {
        if self.centers.is_empty()
            || self.centers.len() > 32
            || self.centers.iter().any(|&i| i >= s.tiles.len())
            || self.rings > 5
            || !(1..=100).contains(&self.strength)
        {
            return Err("Choose 1–32 locations, up to five rings and 1–100% strength".into());
        }
        if self
            .commit
            .is_some_and(|token| token != [s.year, s.revision])
        {
            return Err("World changed. Review a fresh preview before applying.".into());
        }
        // Simultaneous flood fill means overlapping stamps never double a dose.
        let mut queue: VecDeque<_> = self.centers.iter().map(|&i| (i, 0)).collect();
        let mut edits = BTreeMap::new();
        while let Some((id, depth)) = queue.pop_front() {
            if edits.contains_key(&id) {
                continue;
            }
            let mut t = s.tiles[id].clone();
            if depth < self.rings {
                queue.extend(t.near.iter().map(|&j| (j, depth + 1)))
            }
            let w = self.strength as f64 / 100.
                * if self.soft {
                    1. - depth as f64 / (1. + self.rings as f64)
                } else {
                    1.
                };
            match self.tool.as_str() {
                "Raise" | "Lower" => {
                    t.h = (t.h + w * if self.tool == "Raise" { 2000. } else { -2000. })
                        .clamp(-12000., 10000.);
                    if t.h <= 0. {
                        t.river = false
                    }
                    t.refresh()
                }
                "Rain" => t.rain = (t.rain + w).min(1.),
                "Dry" => t.rain = (t.rain - w).max(0.03),
                "River" if t.h > 0. => {
                    t.river = true;
                    t.rain = (t.rain + w * 0.3).min(1.)
                }
                "Drain" if t.river => {
                    t.river = false;
                    t.rain = (t.rain - w * 0.3).max(0.03)
                }
                "Forest" if t.h > 0. => t.forest = (t.forest + w).min(1.),
                "Clear" if t.h > 0. => t.forest = (t.forest - w).max(0.),
                "Ore" if t.h > 0. => t.ore = (t.ore + w).min(1.),
                "Wildlife" => t.wildlife = (t.wildlife + w).min(1.),
                "River" | "Drain" | "Forest" | "Clear" | "Ore" => continue,
                _ => return Err("Unknown brush".into()),
            }
            if self.measure(&t) == self.measure(&s.tiles[id])
                && t.river == s.tiles[id].river
                && self.tool != "Ore"
            {
                continue;
            }
            edits.insert(id, Edit { tile: t, weight: w });
        }
        Ok(edits)
    }
    fn measure(&self, t: &Tile) -> f64 {
        match self.tool.as_str() {
            "Raise" | "Lower" => t.h,
            "Forest" | "Clear" => 100. * t.forest,
            "Wildlife" => 100. * t.wildlife,
            "Ore" => 100. * t.ore,
            _ => 100. * t.rain,
        }
    }
    fn execute(&self, s: &mut Sim) -> Result<Value, String> {
        let edits = self.plan(s)?;
        let cities: Vec<_> = s
            .cities
            .iter()
            .enumerate()
            .filter(|(_, c)| c.n > 0 && edits.contains_key(&c.tile))
            .map(|(i, _)| i)
            .collect();
        let cells: Vec<_> = edits
            .iter()
            .map(|(&id, e)| {
                json!([
                    id,
                    self.measure(&s.tiles[id]),
                    self.measure(&e.tile),
                    s.tiles[id].h > 0. && e.tile.h <= 0.
                ])
            })
            .collect();
        let affected: Vec<_> = cities
            .iter()
            .map(|&i| {
                let c = &s.cities[i];
                json!({"name":c.name,"n":c.n,"flooded":edits[&c.tile].tile.h<=0.})
            })
            .collect();
        let result = json!({"cells":cells,"cities":affected,"token":[s.year,s.revision]});
        if self.commit.is_none() {
            return Ok(result);
        }
        if edits.is_empty() {
            return Err("No changes in that area".into());
        }
        let description = format!(
            "{} brush at {}% across {} regions",
            self.tool,
            self.strength,
            edits.len()
        );
        for (&id, e) in &edits {
            s.tiles[id] = e.tile.clone();
            let h = &mut s.systems.habitats[id];
            let k = match self.tool.as_str() {
                "Forest" | "Clear" => Some(0),
                "Wildlife" => Some(2),
                _ => None,
            };
            if let Some(k) = k {
                let value = if k == 0 {
                    e.tile.forest
                } else {
                    e.tile.wildlife
                } as f32;
                if h.web[k].biomass == 0. && value > 0. {
                    h.returned += 1;
                    h.web[k].since = s.year
                }
                if h.web[k].biomass > 0. && value == 0. {
                    h.lost += 1
                }
                h.web[k].biomass = value;
            }
            s.habitat_command(id, "Brush");
        }
        for &i in &cities {
            let c = &mut s.cities[i];
            let p = &mut s.living.places[i];
            let e = &edits[&c.tile];
            if self.tool == "Ore" {
                p.deposits += 18000. * e.weight
            }
            let hurt = matches!(self.tool.as_str(), "Clear" | "Dry" | "Drain") || e.tile.h <= 0.;
            p.devotion = (p.devotion + if hurt { -0.42 } else { 0.3 }).clamp(-1., 1.);
            if hurt {
                p.grievance += 0.32
            }
            p.intervention = description.clone();
            p.encounter = s.year;
            p.leader
                .memories
                .push(format!("Year {} · {description}", s.year));
            c.faith += 1;
            record(
                &mut s.events,
                s.year,
                c,
                "Divine Event",
                description.clone(),
            );
            if e.tile.h <= 0. {
                strike(c, &mut s.events, s.year, "Submersion", 1.);
                record(
                    &mut s.events,
                    s.year,
                    c,
                    "Extinction",
                    "The settlement was submerged".into(),
                )
            }
        }
        let origin = self.centers[0];
        if !cities.iter().any(|&i| s.cities[i].tile == origin) {
            s.events.push(Event {
                year: s.year,
                tile: origin,
                nation: usize::MAX,
                kind: "Divine Event".into(),
                text: description.clone(),
                figure: None,
                impact: None,
            });
        }
        s.living
            .wonders
            .insert(origin, format!("Year {} · {description}", s.year));
        s.revision += 1;
        s.reconcile(false);
        s.finish_intervention("Terrain brush", s.wars.clone());
        s.milestones();
        Ok(result)
    }
}
pub async fn brush(
    State(g): State<Shared>,
    Json(b): Json<Brush>,
) -> Result<Json<Value>, (StatusCode, String)> {
    let mut g = g.lock().unwrap();
    let result = b
        .execute(&mut g.s)
        .map_err(|e| (StatusCode::BAD_REQUEST, e))?;
    if b.commit.is_some() {
        g.save()
    }
    Ok(Json(result))
}

#[test]
fn brush_preview_overlap_and_stale_edits() {
    let mut s = Sim::new(721);
    let i = s.cities[0].tile;
    let n = s.tiles[i].near[0];
    let old = s.tiles[i].h;
    let mut b = Brush {
        centers: vec![i, i, n],
        tool: "Raise".into(),
        rings: 1,
        strength: 25,
        soft: true,
        commit: None,
    };
    let preview = b.execute(&mut s).unwrap();
    assert_eq!(s.tiles[i].h, old);
    assert_eq!(s.revision, 0);
    assert!(preview["cells"].as_array().unwrap().len() > 6);
    b.commit = Some([0, 0]);
    b.execute(&mut s).unwrap();
    assert_eq!(s.tiles[i].h, old + 500.);
    assert!(b.execute(&mut s).is_err());
    b.commit = Some([0, 1]);
    b.centers.push(99999);
    assert!(b.execute(&mut s).is_err());
    assert_eq!(s.tiles[i].h, old + 500.);
}
#[test]
fn submerged_city_ends_campaign_and_replaces_habitat() {
    let mut s = Sim::new(721);
    let id = s.cities[0].tile;
    s.act("Conflict", id).unwrap();
    let b = Brush {
        centers: vec![id],
        tool: "Lower".into(),
        rings: 0,
        strength: 100,
        soft: false,
        commit: Some([s.year, s.revision]),
    };
    let preview = b.execute(&mut s).unwrap();
    assert_eq!(preview["cities"][0]["flooded"], true);
    assert_eq!(s.systems.habitats[id].biome, 3);
    assert_eq!(s.cities[0].n, 0);
    assert!(s.wars.is_empty());
    assert_eq!(s.living.finished.len(), 1);
}
