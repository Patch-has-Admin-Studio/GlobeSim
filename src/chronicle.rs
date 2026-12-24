use crate::*;
use rusqlite::{params, Connection, OptionalExtension};

// Store terrain separately from the atlas JSON so ordinary lists and statistics stay light.
pub fn land_bytes(s: &Sim) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(s.tiles.len() * 6);
    for t in &s.tiles {
        let height = if t.h > 0. {
            t.h.round().max(1.)
        } else {
            t.h.round()
        };
        bytes.extend((height as i16).to_le_bytes());
        bytes.push((t.rain * 100.).round() as u8 | if t.river { 128 } else { 0 });
        for v in [t.forest, t.ore, t.wildlife] {
            bytes.push((v * 100.).round() as u8)
        }
    }
    bytes
}
pub fn record_land(tx: &Connection, s: &Sim) {
    let bytes = land_bytes(s);
    tx.execute(
        "INSERT OR REPLACE INTO landscape VALUES(?,?)",
        params![s.year, bytes],
    )
    .unwrap();
}
pub async fn land(State(g): State<Shared>, Path(year): Path<i64>) -> Vec<u8> {
    g.lock()
        .unwrap()
        .db
        .0
        .query_row("SELECT data FROM landscape WHERE year=?", [year], |row| {
            row.get(0)
        })
        .optional()
        .unwrap()
        .unwrap_or_default()
}

pub fn milestones(tx: &Connection, s: &Sim) -> bool {
    let mut any = false;
    for e in s.events.iter().rev().take_while(|e| e.year == s.year) {
        let label = match e.kind.as_str() {
            "Discovery" => match TECH.iter().find(|&&k| e.text.ends_with(k)) {
                Some(k) => *k,
                None => continue,
            },
            "Independence"
            | "Space war"
            | "Federation"
            | "Coalition"
            | "Betrayal"
            | "League"
            | "Cold war"
            | "Colonial revolt"
            | "War"
            | "Survivor"
            | "Conquest"
            | "Extinction"
            | "Spaceflight"
            | "Colony"
            | "Planetfall"
            | "Civil war"
            | "Assassination"
            | "Industrial revolution"
            | "Automation"
            | "Evolution"
            | "Cultural revolution"
            | "Colony lost"
            | "Expedition"
            | "Landfall"
            | "Succession crisis"
            | "Royal marriage"
            | "Union"
            | "First contact"
            | "Domestication"
            | "World wonder"
            | "Archaeology"
            | "Encirclement" => e.kind.as_str(),
            _ => continue,
        };
        any |= tx
            .execute(
                "INSERT OR IGNORE INTO firsts VALUES(?,?)",
                params![label, s.year],
            )
            .unwrap()
            > 0;
    }
    any
}
pub async fn stories(
    State(g): State<Shared>,
    Query(q): Query<HashMap<String, i64>>,
) -> Json<Value> {
    Json(highlights(&g.lock().unwrap().db.0, &q))
}
fn highlights(conn: &Connection, q: &HashMap<String, i64>) -> Value {
    let val = |key: &str, default| q.get(key).copied().unwrap_or(default);
    let filter = if q.contains_key("nation") {
        "nation=:target"
    } else if q.contains_key("tile") {
        "tile=:target"
    } else {
        ":target=-1"
    };
    let genre=match val("genre",0){
        1=>"kind IN ('War','Civil war','Peace','Conquest','Revolt','Encirclement','Command','Resistance','Breakthrough')",
        2=>"kind IN ('Disaster','Survivor','Extinction','Housing','Reconstruction')",
        3=>"kind IN ('Discovery','Research','Automation','Spaceflight','Planetfall','Colony','Colony lost','Industrial revolution','Expedition','Evolution')",
        4=>"kind IN ('Divine Event','Aid')",
        5=>"kind IN ('Succession','Election','Movement','Assassination','Corruption scandal','Conspiracy','Trial','Cultural revolution','Revolt')",
        6=>"kind IN ('Treaty','Coalition','Betrayal','League','Cold war','Sanctions','Negotiation','Settlement','Proxy war','Independence','Space war','Federation','Colonial revolt','Orbital peace','Colonial alliance','Space trade','Piracy','Orbital blockade')",
        _=>"kind NOT IN ('Death','Election','Treaty','Trade','Succession','Construction','Ecology')"
    };
    // Select one turning point per interval and keep the beginning and end.
    // Only rank ids and kinds. Large stories and portraits are joined after ranking.
    let sql=format!("WITH candidates AS (
        SELECT id,year,kind FROM chronicle WHERE {filter} AND {genre} AND year BETWEEN :start AND :end AND id>:since
    ), bounds AS (SELECT min(year) lo,max(year) hi,min(id) first,max(id) last FROM candidates),
    ranks AS (SELECT id,first,last,row_number() OVER(PARTITION BY (year-lo)*16/(hi-lo+1)
        ORDER BY CASE WHEN kind IN ('Extinction','Conquest','Planetfall','Assassination','Civil war','Industrial revolution','Cultural revolution','Colony lost','Evolution') THEN 0
        WHEN kind IN ('War','Survivor','Breakthrough','Revolt','Spaceflight','Encirclement','Automation','Aid') THEN 1
        WHEN kind IN ('Discovery','Divine Event','Peace','Architecture','Disaster') THEN 2 ELSE 3 END,id DESC) rank
        FROM candidates,bounds)
    SELECT c.id,c.year,c.tile,c.kind,c.story,c.nation,i.data,f.name,f.heirloom FROM ranks r JOIN chronicle c ON c.id=r.id
    LEFT JOIN impacts i ON i.event=c.id LEFT JOIN figures f ON f.event=c.id
    WHERE rank=1 OR r.id=first OR r.id=last ORDER BY c.id");
    let mut stmt = conn.prepare(&sql).unwrap();
    let rows:Vec<_>=stmt.query_map(rusqlite::named_params!{
        ":target":val("nation",val("tile",-1)),":start":val("start",0),":end":val("end",i64::MAX),":since":val("since",0)
    },|row|{
        let impact:Option<String>=row.get(6)?;
        Ok(json!({"id":row.get::<_,i64>(0)?,"year":row.get::<_,i64>(1)?,"tile":row.get::<_,usize>(2)?,"kind":row.get::<_,String>(3)?,
        "text":row.get::<_,String>(4)?,"nation":row.get::<_,i64>(5)?,"impact":impact.map(|v|serde_json::from_str::<Value>(&v).unwrap()),
        "figure":row.get::<_,Option<String>>(7)?,"relic":row.get::<_,Option<String>>(8)?}))
    }).unwrap().map(Result::unwrap).collect();
    json!(rows)
}
pub async fn line(State(g): State<Shared>, Path(city): Path<usize>) -> Json<Value> {
    let g = g.lock().unwrap();
    let Some(p) = g.s.living.places.get(city) else {
        return Json(Value::Null);
    };
    let mut query =
        g.db.0
            .prepare("SELECT id,profile FROM reigns WHERE city=? ORDER BY id DESC")
            .unwrap();
    let mut records: Vec<_> = query
        .query_map([city as i64], |r| {
            let mut v: Value = serde_json::from_str(&r.get::<_, String>(1)?).unwrap();
            v["id"] = json!(r.get::<_, i64>(0)?);
            Ok(v)
        })
        .unwrap()
        .map(Result::unwrap)
        .collect();
    let court = &g.s.politics.courts[city];
    records.insert(0,json!({"person":p.leader,"generation":court.generation,"accession":court.accession,"id":0,"ruins":g.s.cities[city].n==0}));
    Json(json!(records))
}

#[test]
fn historical_land_firsts_and_disaster_impacts() {
    let mut db = db::Db::open(":memory:");
    let mut s = Sim::new(721);
    db.save(&mut s);
    let id = s.cities[0].tile;
    let elevation = s.tiles[id].h.round() as i16;
    s.year = 1;
    s.act("Raise", id).unwrap();
    s.act("Eureka", id).unwrap();
    s.act("Plague", id).unwrap();
    db.save(&mut s);
    for y in 0..=1 {
        let data: Vec<u8> =
            db.0.query_row("SELECT data FROM landscape WHERE year=?", [y], |r| r.get(0))
                .unwrap();
        assert_eq!(data.len(), 40962 * 6);
        assert_eq!(
            i16::from_le_bytes([data[id * 6], data[id * 6 + 1]]),
            elevation + 500 * y
        );
    }
    let rows = highlights(
        &db.0,
        &HashMap::from([("genre".into(), 2), ("tile".into(), id as i64)]),
    );
    assert_eq!(rows[0]["impact"]["before"][0], 64);
    assert_eq!(rows[0]["impact"]["after"][0], s.cities[0].n);
    assert!(highlights(&db.0, &HashMap::from([("nation".into(), 0)]))[0]["figure"].is_string());
    assert_eq!(
        highlights(&db.0, &HashMap::from([("start".into(), 2)])),
        json!([])
    );
}

#[test]
fn directed_interventions_conserve_stocks_and_choose_opponent() {
    let mut s = Sim::new(721);
    let id = s.cities[0].tile;
    let sum = |s: &Sim| s.living.places.iter().map(|p| p.reserve[0]).sum::<f64>();
    let food = sum(&s);
    let initial = s.living.places[3].reserve[0];
    s.act("Relief to 3", id).unwrap();
    assert!(s.living.places[3].reserve[0] > initial);
    assert!((sum(&s) - food).abs() < 1e-8);
    s.act("Alpine traits", id).unwrap();
    assert_eq!(
        s.cities[0].units[0].genes,
        [0., 0., 0., 0., 0., 0., 0.1, 0.1, 0.1]
    );
    assert!(s.act("Conflict with 0", id).is_err());
    s.act("Conflict with 5", id).unwrap();
    assert_eq!(s.wars[0].sides, [0, 5]);
}

// Record actual individually modeled identities only. Grouping ends observation.
pub fn census(tx: &Connection, s: &Sim) {
    let mut old = tx
        .prepare("SELECT id FROM persons WHERE ended IS NULL")
        .unwrap();
    let mut active: std::collections::HashSet<u64> = old
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    if s.pop_tier == 0 {
        let mut add = tx
            .prepare("INSERT OR IGNORE INTO persons(id,city,parent,born,seen) VALUES(?,?,?,?,?)")
            .unwrap();
        for (i, c) in s.cities.iter().enumerate() {
            for u in &c.units {
                if !active.remove(&u.id) {
                    add.execute(params![u.id, i, u.parent, u.born, s.year])
                        .unwrap();
                }
            }
        }
    }
    for id in active {
        let reason = if s.pop_tier != 0 {
            "Population grouped"
        } else {
            let pattern = format!("Person {id} ");
            s.events
                .iter()
                .find(|e| e.kind == "Death" && e.text.contains(&pattern))
                .map_or("No longer recorded", |e| e.text.as_str())
        };
        tx.execute(
            "UPDATE persons SET ended=?,reason=? WHERE id=?",
            params![s.year, reason, id],
        )
        .unwrap();
    }
}
pub async fn person(State(g): State<Shared>, Path(id): Path<i64>) -> Json<Value> {
    let g = g.lock().unwrap();
    let mut v=g.db.0.query_row("SELECT city,parent,born,seen,ended,reason FROM persons WHERE id=?",[id],|r|
        Ok(json!({"city":r.get::<_,usize>(0)?,"parent":r.get::<_,u64>(1)?,"born":r.get::<_,u64>(2)?,"seen":r.get::<_,u64>(3)?,
            "end":r.get::<_,Option<u64>>(4)?,"reason":r.get::<_,Option<String>>(5)?}))
    ).optional().unwrap();
    // A paused pre-upgrade world may not yet have a census in SQLite.
    if v.is_none() && g.s.pop_tier == 0 {
        for (i, c) in g.s.cities.iter().enumerate() {
            if let Some(u) = c.units.iter().find(|u| u.id as i64 == id) {
                v = Some(json!({"city":i,"parent":u.parent,"born":u.born,"seen":g.s.year}));
                break;
            }
        }
    }
    let Some(mut v) = v else {
        return Json(Value::Null);
    };
    let mut stmt =
        g.db.0
            .prepare("SELECT id FROM persons WHERE parent=? ORDER BY id")
            .unwrap();
    let mut children: Vec<i64> = stmt
        .query_map([id], |r| r.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    if g.s.pop_tier == 0 {
        let c = &g.s.cities[v["city"].as_u64().unwrap() as usize];
        for u in &c.units {
            if id == u.id as i64 && v["end"].is_null() {
                v["unit"] = json!(u)
            }
            if u.parent as i64 == id && !children.contains(&(u.id as i64)) {
                children.push(u.id as i64)
            }
        }
    }
    v["children"] = json!(children);
    Json(v)
}
#[test]
fn individuals_stop_at_grouping() {
    let mut db = db::Db::open(":memory:");
    let mut s = Sim::new(721);
    db.save(&mut s);
    let id = s.cities[0].units[0].id;
    s.cities[0].n += 500;
    s.reconcile(false);
    db.save(&mut s);
    assert_eq!(
        db.0.query_row("SELECT reason FROM persons WHERE id=?", [id], |r| r
            .get::<_, String>(0))
            .unwrap(),
        "Population grouped"
    );
}
