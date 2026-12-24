use crate::{sim::*, travel::Journey, war::Campaign};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Clone, Serialize, Deserialize)]
pub struct Command {
    pub general: String,
    doctrine: String,
    pub air: bool,
    pub armor: bool,
    pub navy: bool,
    pub isolated: bool,
    pub besieged: bool,
    pub order: String,
    pub casualties: [u64; 3],
    pub efficiency: [f64; 3],
    pub supply_bases: Vec<usize>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Theater {
    started: u64,
    sides: [usize; 2],
    pub year: u64,
    pub terrain: [String; 3],
    pub commands: [Command; 2],
}
fn depth(w: &Campaign, k: usize, j: usize) -> f64 {
    if k == 0 {
        w.fronts[j]
    } else {
        1. - w.fronts[j]
    }
}
impl Theater {
    #[cfg(test)]
    pub fn plan(s: &Sim, w: &Campaign) -> Self {
        let (journey, _) = w.approach(s);
        Self::along(s, w, journey.as_ref())
    }

    pub(crate) fn along(s: &Sim, w: &Campaign, journey: Option<&Journey>) -> Self {
        let tiles = w.sides.map(|i| &s.tiles[s.cities[i].tile]);
        let sea = journey.is_some_and(|j| j.sea);
        let coastal = tiles.iter().all(|t| t.habitat() == 0);
        let wooded = journey.is_some_and(|j| j.path.iter().any(|&i| s.tiles[i].forest > 0.48));
        let terrain = [
            if sea {
                "Strait"
            } else if wooded {
                "Woodland"
            } else {
                "Open land"
            },
            if journey.is_none() {
                "No route"
            } else if journey.is_some_and(|j| j.river) {
                "River crossing"
            } else {
                "Road"
            },
            if journey.is_some_and(|j| j.mountains) {
                "Mountain pass"
            } else if tiles.iter().any(|t| t.forest > 0.3) {
                "Woodland"
            } else {
                "Open land"
            },
        ]
        .map(String::from);
        let commands = std::array::from_fn(|k| {
            let id = w.sides[k];
            let c = &s.cities[id];
            let p = &s.living.places[id];
            let seed = (w.started as usize * 17 + id * 11 + c.tile) % 256;
            let name =
                ["Ves", "Alea", "Rui", "Dara", "Galen", "Koa", "Elin", "Tavi"][(seed / 4) % 8];
            let general = format!("{name} of {}", c.name);
            let doctrine =
                ["Vanguard", "Entrenchment", "Envelopment", "Quartermaster"][seed % 4].to_string();
            let enemy = 1 - k;
            let isolated = [0, 2]
                .iter()
                .all(|&j| depth(w, enemy, j) > depth(w, enemy, 1) + 0.13 && w.forces[enemy][j] > 0);
            let besieged = (0..3)
                .filter(|&j| depth(w, enemy, j) > 0.76 && w.forces[enemy][j] != 0)
                .count()
                >= 2;
            let equipped = p.reserve[5] > (c.n as f64).sqrt() * 0.008;
            let air = c.tech.contains(&23) && equipped && s.front.equipped(id) && p.severity < 0.65;
            let armor = c.tech.contains(&21) && equipped && s.front.equipped(id);
            let deployment = s.operations(w);
            let navy = deployment.map_or(
                (sea || coastal) && c.tech.contains(&3) && p.infrastructure > 0.18,
                |f| f.naval[k] > 0.,
            );
            let efficiency = std::array::from_fn(|lane| {
                let ground = terrain[lane].as_str();
                let mut factor = match (doctrine.as_str(), lane) {
                    ("Vanguard", 1) => 1.18,
                    ("Entrenchment", _) if depth(w, k, lane) < 0.5 => 1.14,
                    ("Envelopment", 0 | 2) => 1.14,
                    _ => 1.,
                };
                if isolated && lane == 1 {
                    factor *= 0.6
                }
                if air {
                    factor *= if ground == "Woodland" { 1.04 } else { 1.12 }
                }
                factor *= match ground {
                    "Strait" if navy => 1.22,
                    "Strait" => 0.55,
                    "Mountain pass" if tiles[k].habitat() == 2 => 1.18,
                    "Mountain pass" if k == 1 => 1.1,
                    "River crossing" if depth(w, k, lane) > 0.5 => 0.86,
                    "Open land" | "Road" if armor => 1.22,
                    "Woodland" if armor => 0.92,
                    _ => 1.,
                };
                factor * deployment.map_or(1., |f| f.efficiency[k][lane])
            });
            Command {
                general,
                doctrine,
                isolated,
                besieged,
                air,
                armor,
                navy,
                efficiency,
                casualties: [0; 3],
                supply_bases: vec![],
                order: p.order.clone(),
            }
        });
        Self {
            terrain,
            commands,
            sides: w.sides,
            started: w.started,
            year: s.year,
        }
    }
    pub fn disruption(&self, k: usize) -> f64 {
        let cmd = &self.commands[k];
        let mut flow = if cmd.doctrine == "Quartermaster" {
            1.12
        } else {
            1.
        };
        if cmd.isolated {
            flow *= 0.63
        }
        if cmd.besieged {
            flow *= 0.56
        }
        if self.terrain[0] == "Strait"
            && self.commands[1 - k].navy
            && self.commands[1 - k].efficiency[0] > cmd.efficiency[0]
        {
            flow *= 0.82
        }
        flow
    }
}
impl Sim {
    pub fn report(&self, w: &Campaign) -> Value {
        let mut val = json!(w);
        let (journey, blocked) = w.approach(self);
        val["journey"] = json!(journey);
        val["blocked"] = json!(blocked);
        val["operations"] = self.army_report(w);
        val["line"] = self.chart(w, false);
        if blocked {
            val["supply"][0] = json!(0.);
        }
        val["coalition"] = json!(self.diplomacy.forces.get(&w.sides));
        let field = self
            .fields
            .iter()
            .find(|x| x.started == w.started && x.sides == w.sides && x.year == self.year);
        val["theater"] = match field {
            Some(x) => json!(x),
            None => json!(Theater::along(self, w, journey.as_ref())),
        };
        val
    }
}
