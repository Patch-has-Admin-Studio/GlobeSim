use crate::*;
use rusqlite::{params, Connection, OptionalExtension};

pub fn overview(s: &Sim, compact: bool) -> Value {
    let cities:Vec<_>=s.cities.iter().zip(&s.living.places).enumerate().map(|(i,(c,p))|{
let t=&s.tiles[c.tile];
let mut city=json!({"name":c.name,"tile":c.tile,"n":c.n,"nation":c.nation,"wealth":c.wealth.round(),"food":c.food,"losses":c.losses,"trade":c.trade,"stage":c.stage(),"era":c.era(),"damage":c.damage,"species":c.species,
"creed":p.creed,"trust":p.trust,"strain":p.strain,"weather":p.weather,"house":p.leader.house,"leader":p.leader.name,"regime":p.regime,"orbit":p.orbit,"colonies":p.colonies,"dialect":c.dialect,"culture":c.culture,"migration":p.exiles,"devotion":p.devotion,"advances":c.tech.len(),"temp":t.temp(s.year)+s.pollution,"ore":p.deposits,"state":p.state,"troops":p.drill,"sacred":p.sacred,"traits":c.units.first().map(|u|u.genes),"populationTier":s.pop_tier,"scars":p.scars,"founded":c.founded,"lineage":c.lineage,"architecture":c.district.style,"buildings":c.district.counts,"work":p.work,"materials":c.district.material,"roof":c.district.roof});
city["discipline"]=json!(s.labs[i].focus); city["automation"]=json!(s.labs[i].automation);city["brigade"]=json!(p.brigade);city["order"]=json!(p.order);city["fort"]=json!(p.fort);city["intel"]=json!(p.intel);city["probes"]=json!(p.probes);
if compact{
city["district"]=json!(c.district);
city["traits"]=json!(c.units.first().map(|u|u.genes));
}
city}).collect();
    json!({"network":s.network.report(),"front":s.front_report(),"land":s.land_report(),"realms":s.realm_report(),"frontiers":s.frontier_report(),"forces":s.forces_report(),"corridors":s.corridor_report(),"diplomacy":s.diplomacy_report(),"colonial":s.colonial_report(),"space":s.space_report(),"year":s.year,"speed":s.speed,"pop":s.population(),"tier":s.pop_tier,"cities":cities,"wars":s.wars.iter().map(|w|s.report(w)).collect::<Vec<_>>(),"routes":s.route_report(),"warming":s.pollution,"revision":s.revision,"policies":s.living.policies,"alerts":s.living.alerts,"wonders":s.living.wonders})
}
// Old atlases use SQLite TEXT. New frames are zlib BLOBs, independently
// decodable so a seek never has to replay a delta chain.
pub(crate) fn decode_frame(value: rusqlite::types::ValueRef<'_>) -> Option<Value> {
    match value {
        rusqlite::types::ValueRef::Text(text) => serde_json::from_slice(text).ok(),
        rusqlite::types::ValueRef::Blob(bytes) => {
            let raw =
                miniz_oxide::inflate::decompress_to_vec_zlib_with_limit(bytes, 128 * 1024 * 1024)
                    .ok()?;
            serde_json::from_slice(&raw).ok()
        }
        _ => None,
    }
}
pub fn frame(tx: &Connection, s: &Sim, marked: bool) {
    let auto = crate::chronicle::milestones(tx, s);
    if auto || marked || s.year % 5 == 0 {
        crate::chronicle::record_land(tx, s);
        tx.execute("INSERT OR REPLACE INTO atlas(year,people,frame,marked) VALUES(?1,?2,?3,MAX(?4,COALESCE((SELECT marked FROM atlas WHERE year=?1),0)))",params![s.year,s.population(),miniz_oxide::deflate::compress_to_vec_zlib(&serde_json::to_vec(&overview(s,true)).unwrap(),2),marked||auto]).unwrap();
    }
    for w in s.wars.iter().chain(s.living.finished.iter()) {
        s.record_muster(tx, w);
        let mut snapshot = s.report(w);
        snapshot["year"] = json!(s.year);
        snapshot["line"] = s.chart(w, true);
        snapshot["impact"]=json!(w.sides.map(|i|{
            let c=&s.cities[i];
            let p=&s.living.places[i];
            json!({"damage":c.damage,"food":c.food,"n":c.n,"wealth":c.wealth,
            "infrastructure":p.infrastructure,"order":p.order,"weather":p.weather,
            "leader":p.leader.name,"brigade":p.brigade,"fort":p.fort,"nation":c.nation,
            "displaced":p.displaced,"trade":c.trade,"unhoused":c.n.saturating_sub(c.district.used[0])})
        }));
        tx.execute(
            "INSERT OR REPLACE INTO battles(start,a,b,year,frame) VALUES(?,?,?,?,?)",
            params![
                w.started,
                w.sides[0],
                w.sides[1],
                s.year,
                miniz_oxide::deflate::compress_to_vec_zlib(
                    &serde_json::to_vec(&snapshot).unwrap(),
                    2
                )
            ],
        )
        .unwrap();
    }
}
pub async fn timeline(
    State(g): State<Shared>,
    Query(q): Query<HashMap<String, i64>>,
) -> Json<Value> {
    let g = g.lock().unwrap();
    let conn = &g.db.0;
    if let Some(y) = q.get("year") {
        let frame: Option<Option<Value>> = conn
            .query_row(
                "SELECT frame FROM atlas WHERE year<=? ORDER BY year DESC LIMIT 1",
                [y],
                |row| Ok(decode_frame(row.get_ref(0)?)),
            )
            .optional()
            .unwrap();
        return Json(frame.flatten().unwrap_or(Value::Null));
    }
    if let (Some(start), Some(a), Some(b)) = (q.get("start"), q.get("a"), q.get("b")) {
        let mut stmt = conn
            .prepare("SELECT year,frame FROM battles WHERE start=? AND a=? AND b=? ORDER BY year")
            .unwrap();
        let frames: Vec<Value> = stmt
            .query_map(params![start, a, b], |row| {
                let mut frame: Value = decode_frame(row.get_ref(1)?).unwrap_or(Value::Null);
                if !frame.is_object() {
                    return Ok(Value::Null);
                }
                frame["year"] = json!(row.get::<_, u64>(0)?);
                Ok(frame)
            })
            .unwrap()
            .map(Result::unwrap)
            .collect();
        return Json(json!(frames));
    }
    let mut stmt = conn
        .prepare("SELECT year,people,marked FROM atlas ORDER BY year")
        .unwrap();
    let years: Vec<_> = stmt
        .query_map([], |row| {
            Ok(json!([
                row.get::<_, u64>(0)?,
                row.get::<_, u64>(1)?,
                row.get::<_, bool>(2)?
            ]))
        })
        .unwrap()
        .map(Result::unwrap)
        .collect();
    let mut stmt=conn.prepare("SELECT start,a,b,MAX(year) FROM battles GROUP BY start,a,b ORDER BY start DESC LIMIT 120").unwrap();
    let wars: Vec<_> = stmt
        .query_map([], |row| {
            Ok(json!([
                row.get::<_, u64>(0)?,
                row.get::<_, usize>(1)?,
                row.get::<_, usize>(2)?,
                row.get::<_, u64>(3)?
            ]))
        })
        .unwrap()
        .map(Result::unwrap)
        .collect();
    let mut stmt = conn
        .prepare("SELECT label,year FROM firsts ORDER BY year,label")
        .unwrap();
    let firsts: Vec<_> = stmt
        .query_map([], |r| {
            Ok(json!([r.get::<_, String>(0)?, r.get::<_, u64>(1)?]))
        })
        .unwrap()
        .map(Result::unwrap)
        .collect();
    Json(json!({"years":years,"wars":wars,"firsts":firsts}))
}
pub async fn search(
    State(g): State<Shared>,
    Query(q): Query<HashMap<String, String>>,
) -> Json<Value> {
    let g = g.lock().unwrap();
    let conn = &g.db.0;
    let term = q.get("q").map_or("", String::as_str);
    let since = q
        .get("since")
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(0);
    let year = q
        .get("year")
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(i64::MAX);
    let mut stmt=conn.prepare("SELECT id,year,tile,kind,story FROM chronicle WHERE id>? AND year<=? AND instr(lower(kind||' '||story),lower(?))>0 ORDER BY id DESC LIMIT 100").unwrap();
    let hits:Vec<_>=stmt.query_map(params![since,year,term],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"year":r.get::<_,i64>(1)?,"tile":r.get::<_,usize>(2)?,"kind":r.get::<_,String>(3)?,"text":r.get::<_,String>(4)?}))).unwrap().map(Result::unwrap).collect();
    Json(json!(hits))
}
