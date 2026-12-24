use crate::{db::Db, sim::*};
#[test]
fn seasonal_census_and_transport() {
    let mut s = Sim::new(721);
    let data = s.region_life(0);
    let list = data["residents"].as_array().unwrap();
    assert_eq!(list.len(), 64);
    for (k, &num) in s.cities[0].district.employed.iter().enumerate() {
        assert_eq!(
            list.iter()
                .filter(|r| r["role"] == k && r["student"] == false)
                .count(),
            num as usize
        );
    }
    assert!(list.iter().all(|r| r["home"].as_u64().unwrap() < 11));
    let id = s.cities[0].tile;
    s.act("Transit network", id).unwrap();
    s.tick();
    assert!(s.systems.towns[0].passengers > 0);
    assert_eq!(s.systems.towns[1].passengers, 0);
    assert!(s.region_life(0)["residents"]
        .as_array()
        .unwrap()
        .iter()
        .any(|r| r["transit"] == true));
}
#[test]
fn cargo_is_not_spendable_twice() {
    let mut s = Sim::new(721);
    s.cities[1].tile = s.tiles[s.cities[0].tile].near[0];
    s.tiles[s.cities[1].tile].h = 150.;
    let id = s.cities[0].tile;
    s.act("Free trade", id).unwrap();
    s.routes.push(Route {
        a: 0,
        b: 1,
        status: "Trade".into(),
        sea: false,
        value: 0.4,
        flows: [0.; 5],
    });
    s.living.places[0].reserve[2] = 30.;
    s.goods();
    let manifest = &s.systems.freight[0];
    assert!(manifest.pact && manifest.cargo[2] > 0.);
    assert_eq!(s.living.places[1].imports[2], 0.);
    let cargo = manifest.cargo[2];
    let mut db = Db::open(":memory:");
    db.save(&mut s);
    let mut resumed = db.load(99);
    assert_eq!(
        bincode::serialize(&s.systems).unwrap(),
        bincode::serialize(&resumed.systems).unwrap()
    );
    resumed.year += 1;
    resumed.deliveries();
    resumed.deliveries();
    assert_eq!(resumed.living.places[1].imports[2], cargo);
    assert!(resumed.systems.freight.is_empty());
}
#[test]
fn reserves_conserve_goods_and_firms_compete() {
    let mut s = Sim::new(721);
    for _ in 0..32 {
        s.tick();
        for (m, p) in s.systems.towns.iter().zip(&s.living.places) {
            assert!((m.firms.iter().map(|f| f.share).sum::<f64>() - 1.).abs() < 1e-9);
            for k in 0..6 {
                let change = m.previous[k] + p.made[k] + p.imports[k]
                    - p.exports[k]
                    - p.consumed[k]
                    - p.reserve[k]
                    - m.discarded[k];
                assert!(change.abs() < 1e-6 && p.reserve[k] >= 0.);
            }
        }
    }
    assert_ne!(
        s.systems.towns[0].firms[0].share,
        s.systems.towns[0].firms[1].share
    );
    s.cities[0].district.counts[6] = 1;
    s.cities[0].damage = 1.;
    s.systems.towns[0].peak = 1.;
    s.commerce();
    assert!(s.systems.towns[0].crash_until > s.year);
}
#[test]
fn depletion_and_protection() {
    let mut s = Sim::new(721);
    let id = s.cities[0].tile;
    s.living.places[0].deposits = 0.0001;
    s.goods();
    let timber = s.systems.towns[0].logging;
    assert!(timber > 0.);
    assert!(s.systems.towns[0].depleted);
    s.act("Nature reserve", id).unwrap();
    s.goods();
    assert!(s.systems.towns[0].logging < timber * 0.3);
    assert_eq!(s.systems.towns[0].extracted, 0.);
    s.act("Reveal iron", id).unwrap();
    s.goods();
    assert!(!s.systems.towns[0].depleted);
}
#[test]
fn trophic_collapse_recovery_and_selection() {
    let mut s = Sim::new(721);
    let id = s.cities[1].tile;
    let before = s.systems.habitats[id].web[1].niche;
    s.systems.habitats[id].web[2].biomass = 0.;
    s.year = 1;
    s.ecology();
    assert_eq!(s.systems.habitats[id].web[3].biomass, 0.);
    assert_ne!(s.systems.habitats[id].web[1].niche, before);
    s.act("Rewild", id).unwrap();
    assert!(s.systems.habitats[id].web.iter().all(|a| a.biomass > 0.));
    s.act("Lake", id).unwrap();
    assert_eq!(s.systems.habitats[id].biome, 3);
    for _ in 0..40 {
        s.tick()
    }
    assert!(s
        .systems
        .habitats
        .iter()
        .all(|h| h.web.iter().all(|a| (0.0..=1.).contains(&a.biomass))));
}

#[test]
fn dynasties_outlast_the_living_council() {
    let mut s = Sim::new(721);
    let t = s.cities[0].tile;
    let founder = s.living.places[0].leader.name.clone();
    let mut db = Db::open(":memory:");
    for _ in 0..27 {
        let heir = s.politics.courts[0].heir.clone();
        let parent = s.living.places[0].leader.name.clone();
        s.act("Crown heir", t).unwrap();
        assert!(s.living.places[0].leader.name.starts_with(&heir));
        assert_eq!(s.living.places[0].leader.parent, parent);
        db.save(&mut s);
    }
    assert_eq!(s.living.places[0].former.len(), 6);
    let page = db.reigns(0, i64::MAX);
    let older = db.reigns(0, page[23]["id"].as_i64().unwrap());
    assert_eq!(older[2]["person"]["name"], founder);
    assert_eq!(older[0]["next"], page[23]["person"]["name"]);
    assert_eq!(db.load(1).politics.courts[0].generation, 28);
}
#[test]
fn court_decisions_and_reform() {
    let mut s = Sim::new(721);
    let t = s.cities[0].tile;
    s.act("Pause at Conspiracy", t).unwrap();
    s.speed = 1;
    s.act("Rival house", t).unwrap();
    assert_eq!(s.speed, 0);
    assert_eq!(s.politics.courts[0].plot, 3);
    assert!(s.act("Rival house", t).is_err());
    s.act("Expose plot", t).unwrap();
    assert_eq!(s.politics.courts[0].plot, 0);
    for _ in 0..3 {
        s.act("Back reform", t).unwrap()
    }
    s.tick();
    assert!(s
        .events
        .iter()
        .any(|e| e.kind == "Cultural revolution" && e.tile == t));
    assert_eq!(s.living.places[0].regime, "Temple state");
}
#[test]
fn flanks_cut_supply_and_leave_recorded_casualties() {
    let mut s = Sim::new(721);
    s.cities[1].tile = s.tiles[s.cities[0].tile].near[0];
    s.tiles[s.cities[1].tile].h = 150.;
    let t = s.cities[0].tile;
    s.act("Conflict", t).unwrap();
    let [a, b] = s.wars[0].sides;
    for i in [a, b] {
        s.cities[i].n = 10000;
        s.tiles[s.cities[i].tile].h = 100.;
    }
    s.cities[a].tech.extend([3, 21, 23]);
    assert!(!s.front.equipped(a));
    s.living.places[a].reserve[5] = 10.;
    s.living.places[a].infrastructure = 1.;
    s.cities[a].wealth = 10.;
    s.cities[a].district.employed[2] = 10000;
    s.cities[a].district.jobs[2] = 10000;
    for _ in 0..4 {
        s.rearm();
    }
    let clear = crate::theater::Theater::plan(&s, &s.wars[0]);
    assert!(clear.commands[0].air && clear.commands[0].armor && clear.commands[0].navy);
    s.wars[0].forces = [[100, 200, 100]; 2];
    s.wars[0].fronts = [0.18, 0.55, 0.2];
    s.wars[0].history.push([0.18, 0.55, 0.2]);
    s.year = 2;
    s.campaigns();
    let cmd = &s.fields[0].commands[0];
    assert!(cmd.isolated && cmd.besieged);
    assert!(s.fields[0].disruption(0) < clear.disruption(0) * 0.4);
    assert_eq!(cmd.casualties.iter().sum::<u64>(), s.wars[0].losses[0]);
    assert!(s.events.iter().any(|e| e.kind == "Encirclement"));
    let mut db = Db::open(":memory:");
    db.save(&mut s);
    let restored = db.load(721);
    assert_eq!(restored.report(&restored.wars[0]), s.report(&s.wars[0]));
    let v: serde_json::Value =
        db.0.query_row("SELECT frame FROM battles WHERE year=2", [], |r| {
            Ok(crate::archive::decode_frame(r.get_ref(0)?).unwrap())
        })
        .unwrap();
    assert_eq!(v["theater"]["commands"][0]["besieged"], true);
}
#[test]
fn defeat_creates_specific_grudges() {
    let mut s = Sim::new(721);
    s.cities[1].tile = s.tiles[s.cities[0].tile].near[0];
    s.tiles[s.cities[1].tile].h = 150.;
    let tile = s.cities[0].tile;
    s.act("Conflict", tile).unwrap();
    let [a, b] = s.wars[0].sides;
    s.wars[0].forces[1] = [0; 3];
    s.year = 1;
    s.campaigns();
    assert_eq!(s.cities[b].nation, s.cities[a].nation);
    assert_eq!(s.politics.courts[b].feud(a, 1), 1.);
    assert_eq!(s.politics.courts[b].feud(b, 1), 0.);
    assert_eq!(s.politics.courts[b].feud(a, 181), 0.);
    s.act("Amnesty", s.cities[b].tile).unwrap();
    assert_eq!(s.politics.courts[b].feud(a, 2), 0.);
    assert!(s.politics.courts[b].resistance < 0.2);
}
