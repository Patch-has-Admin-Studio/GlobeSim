//! Ask the actual simulation to rehearse an intervention on an isolated copy.
//! The random stream, terrain, timers, treasury and event log stay untouched.
use crate::*;
use serde::Deserialize;

fn list() -> impl Iterator<Item = Vec<&'static str>> {
    include_str!("powers.txt")
        .lines()
        .filter(|s| !s.is_empty())
        .map(|s| s.split('|').collect())
}
pub async fn guide() -> Json<Value> {
    Json(json!(list().collect::<Vec<_>>()))
}
#[derive(Deserialize)]
pub struct Request {
    pub tile: usize,
    pub name: String,
    pub target: Option<usize>,
    pub revision: u64,
    pub year: u64,
}
type Failure = (StatusCode, String);
impl Request {
    fn check(&self, s: &Sim) -> Result<(), Failure> {
        if self.year != s.year || self.revision != s.revision {
            return Err((
                StatusCode::CONFLICT,
                "The world changed. Preview the power again.".into(),
            ));
        }
        if self.tile >= s.tiles.len() || !list().any(|r| r[1] == self.name) {
            return Err((StatusCode::BAD_REQUEST, "Unknown power or target".into()));
        }
        Ok(())
    }
    fn perform(&self, s: &mut Sim) -> Result<(), String> {
        let city = s.cities.iter().position(|c| c.n > 0 && c.tile == self.tile);
        let get_origin = || city.ok_or("Select a living town");
        let target = self.target;
        match self.name.as_str() {
            "Guide migration" | "Safe passage" => {
                let i = get_origin()?;
                let j = target
                    .filter(|&j| j != i && s.cities.get(j).is_some_and(|c| c.n > 0))
                    .ok_or("Choose a different destination")?;
                if self.name == "Guide migration" {
                    let a = &s.cities[i];
                    let b = &s.cities[j];
                    let n = (a.n / 10).min(2400).min(a.n.saturating_sub(64));
                    if n == 0 {
                        return Err("The origin must keep at least 64 residents".into());
                    }
                    if s.opponents().contains(&diplomacy::pair(a.nation, b.nation))
                        || a.embargo > s.year
                        || b.embargo > s.year
                        || s.journey(i, j).is_none()
                    {
                        return Err("No safe and open route to that town".into());
                    }
                    let note = format!(
                        "{n} settlers moved from {} to {} under divine guidance",
                        a.name, b.name
                    );
                    s.cities[i].n -= n;
                    s.cities[j].n += n;
                    for k in [i, j] {
                        s.land_note(k, s.cities[j].tile, "Migration", note.clone());
                    }
                } else {
                    s.corridor_command(i, j, "Open transit")?;
                }
            }
            "Sponsor frontier" => s.land_order(get_origin()?, "Sponsor")?,
            "Mediate claim" => s.land_order(get_origin()?, "Mediate")?,
            _ => s.act(&self.name, self.tile)?,
        }
        s.revision = self.revision + 1;
        s.prepare_corridors();
        s.refresh_geography();
        s.reconcile(false);
        let n = city.unwrap_or(usize::MAX);
        if n < s.cities.len() {
            s.land_note(
                n,
                self.tile,
                "Intervention",
                format!("{} at {}", self.name, s.cities[n].name),
            );
        }
        Ok(())
    }
}

fn duplicate<T: serde::Serialize + serde::de::DeserializeOwned>(v: &T) -> T {
    bincode::deserialize(&bincode::serialize(v).unwrap()).unwrap()
}
fn rehearsal(s: &Sim, order: &Request) -> Result<Value, String> {
    let mut p: Sim = duplicate(s);
    p.living = duplicate(&s.living);
    p.labs = duplicate(&s.labs);
    p.systems = duplicate(&s.systems);
    p.politics = duplicate(&s.politics);
    p.fields = duplicate(&s.fields);
    p.diplomacy = duplicate(&s.diplomacy);
    p.colonial = duplicate(&s.colonial);
    p.realms = duplicate(&s.realms);
    p.pioneers = duplicate(&s.pioneers);
    p.corridors = duplicate(&s.corridors);
    p.forces = duplicate(&s.forces);
    p.marches = duplicate(&s.marches);
    p.network = duplicate(&s.network);
    p.network.rebuild();
    p.service = duplicate(&s.service);
    p.front = duplicate(&s.front);
    p.prepare();
    let from = p.events.len();
    order.perform(&mut p)?;
    let id = order.tile;
    let radius = match order.name.as_str() {
        "Continent" => 0.145,
        "Island" => 0.038,
        "Lake" => 0.024,
        "Meteor" | "Volcano" | "Earthquake" | "Tsunami" | "Wild herds" | "Sanctuary forest" => {
            0.046
        }
        _ => 0.,
    };
    let mut affected = vec![id];
    if radius > 0. {
        affected.extend(
            s.tiles
                .iter()
                .enumerate()
                .filter(|(i, t)| {
                    *i != id && 2. - 2. * world::dot(t.p, s.tiles[id].p) <= radius * radius
                })
                .map(|(i, _)| i),
        );
    }
    if let Some(j) = order.target.and_then(|k| s.cities.get(k)) {
        affected.push(j.tile);
    }
    let mut towns = vec![];
    for (i, c) in p.cities.iter().enumerate() {
        let prior = s.cities.get(i).map_or(0, |q| q.n);
        if prior != c.n || (c.n > 0 && affected.contains(&c.tile)) {
            towns.push(json!([
                c.name,
                prior,
                c.n,
                c.tile,
                diplomacy::country_name(c.nation)
            ]));
            if !affected.contains(&c.tile) {
                affected.push(c.tile);
            }
        }
    }
    affected.sort_unstable();
    affected.dedup();
    let routes = s
        .routes
        .iter()
        .filter(|r| {
            s.journey(r.a, r.b)
                .is_some_and(|q| q.path.iter().any(|v| affected.contains(v)))
        })
        .count();
    let events = p.events[from..]
        .iter()
        .take(5)
        .map(|e| e.text.as_str())
        .collect::<Vec<_>>();
    Ok(
        json!({"tiles":affected,"towns":towns,"routes":routes,"height":[s.tiles[id].h,p.tiles[id].h],"pop":[s.population(),p.population()],"wars":[s.wars.len(),p.wars.len()],"events":events}),
    )
}
pub async fn preview(
    State(game): State<Shared>,
    Json(req): Json<Request>,
) -> Result<Json<Value>, Failure> {
    let game = game.lock().unwrap();
    req.check(&game.s)?;
    rehearsal(&game.s, &req)
        .map(Json)
        .map_err(|e| (StatusCode::BAD_REQUEST, e))
}
pub async fn enact(
    State(game): State<Shared>,
    Json(req): Json<Request>,
) -> Result<Json<Value>, Failure> {
    let mut game = game.lock().unwrap();
    req.check(&game.s)?;
    req.perform(&mut game.s)
        .map_err(|e| (StatusCode::BAD_REQUEST, e))?;
    game.save();
    Ok(Json(game.snapshot()))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn catalogue_and_preview() {
        let mut names = std::collections::BTreeSet::new();
        for r in list() {
            assert_eq!(r.len(), 5);
            assert!(names.insert(r[1]));
            assert!(r[4].len() > 20);
        }
        assert!(names.len() > 65);
        let mut s = Sim::new(721);
        let before = s.population();
        let rng = s.rng;
        let req = Request {
            tile: s.cities[0].tile,
            name: "Meteor".into(),
            year: 0,
            revision: 0,
            target: None,
        };
        let out = rehearsal(&s, &req).unwrap();
        assert_eq!(s.rng, rng);
        assert_eq!(before, s.population());
        req.perform(&mut s).unwrap();
        assert_eq!(out["pop"][1], s.population());
        assert!(req.check(&s).is_err());
    }
    #[test]
    fn migration_is_not_protection() {
        let mut s = Sim::new(721);
        let v = s.cities[0].tile;
        let u = s.tiles[v].near[0];
        s.tiles[u].h = 55.;
        s.cities[1].tile = u;
        s.cities[0].n = 1400;
        let n = s.population();
        let req = Request {
            tile: v,
            name: "Guide migration".into(),
            year: 0,
            revision: 0,
            target: Some(1),
        };
        req.perform(&mut s).unwrap();
        assert_eq!(s.population(), n);
        assert_eq!(s.cities[1].n, 204);
        assert_eq!(s.cities[0].peace, 0);
    }
}
