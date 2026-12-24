mod brush;
mod chronicle;
mod colonial;
mod diplomacy;
mod ecology;
mod future;
mod geography;
mod living;
mod marches;
mod network;
#[cfg(test)]
mod phase_tests;
mod politics;
mod pop;
mod powers;
mod service;
mod sim;
mod systems;
mod theater;
mod trains;
mod travel;
mod war;
mod world;
use sim::*;
fn run(n: u64) -> u64 {
    let mut s = Sim::new(
        std::env::var("REPLAY_SEED")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(721),
    );
    let mut events = 0;
    let mut hash = 0u64;
    for _ in 0..n {
        s.tick();
        s.politics.retired.clear();
        events += s.events.len();
        for e in s.events.drain(..) {
            for b in e.text.bytes() {
                hash = hash.wrapping_mul(31).wrapping_add(b as u64)
            }
        }
        if s.year % 500 == 0 || s.year == 1 {
            println!("territory {:?}", s.land_totals());
            println!(
                "research {} automated {} settlements beyond Earth {:?} people {}",
                s.labs.iter().filter(|l| l.levels.contains(&4)).count(),
                s.labs.iter().filter(|l| l.automation > 0.1).count(),
                [0, 1, 2, 3].map(|d| s.labs.iter().filter(|l| l.posts[d].people > 0).count()),
                s.offworld()
            );
            println!(
                "year {} pop {} cities {} events {} highest {} units {}",
                s.year,
                s.population(),
                s.cities.iter().filter(|c| c.n > 0).count(),
                events,
                s.cities.iter().map(|c| c.era()).max().unwrap_or(0),
                s.cities.iter().map(|c| c.units.len()).sum::<usize>()
            );
        }
        for c in &s.cities {
            assert_eq!(c.n, c.units.iter().map(|u| u.headcount).sum::<u64>());
        }
    }
    for b in bincode::serialize(&s)
        .unwrap()
        .into_iter()
        .chain(bincode::serialize(&s.network).unwrap())
        .chain(bincode::serialize(&s.service).unwrap())
        .chain(bincode::serialize(&s.front).unwrap())
        .chain(bincode::serialize(&s.marches).unwrap())
        .chain(bincode::serialize(&s.living).unwrap())
        .chain(bincode::serialize(&s.systems).unwrap())
        .chain(bincode::serialize(&s.labs).unwrap())
        .chain(bincode::serialize(&(&s.diplomacy, &s.colonial)).unwrap())
        .chain(bincode::serialize(&(&s.realms, &s.pioneers, &s.forces, &s.corridors)).unwrap())
        .chain(bincode::serialize(&(&s.politics, &s.fields)).unwrap())
    {
        hash = hash.wrapping_mul(31).wrapping_add(b as u64)
    }
    println!("digest {hash}");
    hash
}

mod archive;
mod corridors;
mod db;
mod district;
mod forces;
mod front;
mod frontiers;
mod gazette;
mod realms;
use axum::{
    extract::{
        ws::{Message, WebSocketUpgrade},
        Path, Query, State,
    },
    http::StatusCode,
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::sync::broadcast;
struct Game {
    s: Sim,
    db: db::Db,
    elapsed: f64,
    rate: f64,
    notify: broadcast::Sender<String>,
}
type Shared = Arc<Mutex<Game>>;
impl Game {
    fn snapshot(&self) -> Value {
        let s = &self.s;
        let mut result = archive::overview(s, false);
        result["rate"] = json!(self.rate);
        result
    }
    fn save(&mut self) {
        self.db.save(&mut self.s);
        if self.notify.receiver_count() != 0 {
            let _ = self.notify.send(self.snapshot().to_string());
        }
    }
}
fn wire(text: String, deflate: bool) -> Message {
    if deflate {
        Message::Binary(miniz_oxide::deflate::compress_to_vec_zlib(
            text.as_bytes(),
            1,
        ))
    } else {
        Message::Text(text)
    }
}
async fn state(
    State(g): State<Shared>,
    headers: axum::http::HeaderMap,
) -> axum::response::Response {
    let payload = g.lock().unwrap().snapshot();
    let accept = headers
        .get("accept-encoding")
        .and_then(|h| h.to_str().ok())
        .unwrap_or("");
    if accept.split(',').any(|t| t.trim() == "deflate") {
        let body =
            miniz_oxide::deflate::compress_to_vec_zlib(&serde_json::to_vec(&payload).unwrap(), 1);
        (
            [
                ("content-type", "application/json"),
                ("content-encoding", "deflate"),
                ("vary", "Accept-Encoding"),
            ],
            body,
        )
            .into_response()
    } else {
        Json(payload).into_response()
    }
}
async fn globe(State(g): State<Shared>) -> Json<Value> {
    let g = g.lock().unwrap();
    let points: Vec<_> =
        g.s.tiles
            .iter()
            .map(|t| {
                [
                    t.p[0],
                    t.p[1],
                    t.p[2],
                    t.h.round(),
                    (t.rain * 100.).round(),
                    (t.forest * 100.).round(),
                    if t.river { 1. } else { 0. },
                ]
            })
            .collect();
    Json(json!({"points":points,"faces":g.s.faces}))
}
// One static mesh per page. Subsequent edits need only the six-byte atlas
// cells, without retransmitting vertex coordinates or triangle connectivity.
fn encode_mesh(s: &Sim) -> Vec<u8> {
    assert!(s.tiles.len() <= u16::MAX as usize + 1);
    let mut data = Vec::with_capacity(8 + s.tiles.len() * 18 + s.faces.len() * 6);
    data.extend((s.tiles.len() as u32).to_le_bytes());
    data.extend((s.faces.len() as u32).to_le_bytes());
    for tile in &s.tiles {
        for x in tile.p {
            data.extend((x as f32).to_le_bytes());
        }
    }
    data.extend(chronicle::land_bytes(s));
    for face in &s.faces {
        for &index in face {
            data.extend((index as u16).to_le_bytes());
        }
    }
    data
}
async fn mesh(State(g): State<Shared>) -> Vec<u8> {
    encode_mesh(&g.lock().unwrap().s)
}
async fn surface(State(g): State<Shared>) -> Vec<u8> {
    chronicle::land_bytes(&g.lock().unwrap().s)
}
async fn tile(State(g): State<Shared>, Path(id): Path<usize>) -> Json<Value> {
    let g = g.lock().unwrap();
    let s = &g.s;
    let Some(t) = s.tiles.get(id) else {
        return Json(Value::Null);
    };
    let life = s
        .cities
        .iter()
        .rposition(|c| c.tile == id && c.n > 0)
        .map(|i| s.region_life(i));
    let lab = s
        .cities
        .iter()
        .rposition(|c| c.tile == id && c.n > 0)
        .map(|i| s.research_report(i));
    let court = s
        .cities
        .iter()
        .rposition(|c| c.tile == id && c.n > 0)
        .map(|i| s.court_detail(i));
    let society = s
        .cities
        .iter()
        .rposition(|c| c.tile == id)
        .map(|i| &s.living.places[i]);
    let city=s.cities.iter().rev().find(|c|c.tile==id).map(|c|json!({"district":c.district,"founded":c.founded,"lineage":c.lineage,"relic":c.relic,"faith":c.faith,"food":c.food,"losses":c.losses,"tech":c.tech.iter().copied().map(invention).collect::<Vec<_>>(),"wealth":c.wealth,"dialect":c.dialect,"units":c.units.iter().take(8).collect::<Vec<_>>(),"disaster":c.disaster}));
    Json(
        json!({"lab":lab,"court":court,"ecosystem":s.systems.habitats[id].report(),"life":life,"society":society,"tile":t,"zone":(["Coast","Plains","Highlands","Ocean"][t.habitat()]),"temp":t.temp(s.year)+s.pollution,"city":city,"resources":t.resources()}),
    )
}
async fn history(State(g): State<Shared>, Query(q): Query<HashMap<String, i64>>) -> Json<Value> {
    let val = |k: &str, d| q.get(k).copied().unwrap_or(d);
    if let Some(&city) = q.get("reigns") {
        return Json(g.lock().unwrap().db.reigns(city, val("before", i64::MAX)));
    }
    if let Some(&tile) = q.get("chapters") {
        return Json(g.lock().unwrap().db.chapters(tile, val("founded", 0)));
    }
    if let Some(since) = q.get("summary") {
        let g = g.lock().unwrap();
        let mut stmt=g.db.0.prepare("SELECT kind,COUNT(*) FROM chronicle WHERE id>? GROUP BY kind ORDER BY COUNT(*) DESC").unwrap();
        let totals: std::collections::BTreeMap<_, _> = stmt
            .query_map([since], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, u64>(1)?))
            })
            .unwrap()
            .map(Result::unwrap)
            .collect();
        return Json(json!(totals));
    }
    Json(g.lock().unwrap().db.history(
        val("tile", -1),
        val("nation", -1),
        val("since", 0),
        val("before", i64::MAX),
    ))
}
#[derive(serde::Deserialize)]
struct Command {
    cmd: String,
    tile: usize,
}
async fn power(
    State(g): State<Shared>,
    Json(c): Json<Command>,
) -> Result<Json<Value>, (StatusCode, String)> {
    let mut g = g.lock().unwrap();
    if c.cmd == "Bookmark" {
        archive::frame(&g.db.0, &g.s, true);
        return Ok(Json(g.snapshot()));
    }
    g.s.act(&c.cmd, c.tile)
        .map_err(|s| (StatusCode::BAD_REQUEST, s))?;
    if g.s.speed == 0 {
        g.elapsed = 0.;
    }
    g.save();
    Ok(Json(g.snapshot()))
}
async fn ws(
    State(g): State<Shared>,
    Query(q): Query<HashMap<String, String>>,
    ws: WebSocketUpgrade,
) -> impl IntoResponse {
    ws.on_upgrade(move |mut socket| async move {
        let deflate = q.get("codec").is_some_and(|v| v == "deflate");
        let (mut rx, first) = {
            let g = g.lock().unwrap();
            let token = format!("{},{},{}", g.s.year, g.s.revision, g.s.speed);
            let first = (q.get("seen") != Some(&token)).then(|| g.snapshot().to_string());
            (g.notify.subscribe(), first)
        };
        if let Some(first) = first {
            if socket.send(wire(first, deflate)).await.is_err() {
                return;
            }
        }
        loop {
            tokio::select! {
                v=rx.recv()=> {
                    let Ok(v)=v else {break};
                    if socket.send(wire(v,deflate)).await.is_err(){break}
                },
                v=socket.recv()=>if matches!(v,None|Some(Err(_))|Some(Ok(Message::Close(_)))){break}
            }
        }
    })
}
#[tokio::main(worker_threads = 2)]
async fn main() {
    if let Some(n) = std::env::args().nth(1) {
        run(n.parse().expect("Enter number of years"));
        return;
    }
    let env = |k: &str, d: &str| std::env::var(k).unwrap_or_else(|_| d.into());
    let path = env("DATA_DIR", "data");
    std::fs::create_dir_all(&path).unwrap();
    let mut db = db::Db::open(&format!("{path}/world.db"));
    let mut s = db.load(env("WORLD_SEED", "721").parse().unwrap());
    if !s.events.is_empty() {
        if env("START_PAUSED", "0") == "1" {
            s.speed = 0;
        }
        db.save(&mut s);
        let years: u64 = env("PREVIEW_YEARS", "0").parse().unwrap();
        if years > 0 {
            for _ in 0..years {
                s.tick();
                if s.year % 50 == 0 {
                    db.save(&mut s);
                } else {
                    archive::frame(&db.0, &s, false);
                }
            }
            s.speed = 0;
        }

        db.save(&mut s);
    }
    let rate: f64 = env("YEARS_PER_REAL_DAY", "250").parse().unwrap();
    assert!(rate.is_finite() && rate > 0.);
    let g = Arc::new(Mutex::new(Game {
        s,
        db,
        elapsed: 0.,
        rate,
        notify: broadcast::channel(2).0,
    }));
    let clock = g.clone();
    std::thread::spawn(move || {
        let mut last = Instant::now();
        loop {
            std::thread::sleep(Duration::from_millis(200));
            let mut g = clock.lock().unwrap();
            g.elapsed += last.elapsed().as_secs_f64() * rate * g.s.speed as f64 / 86400.;
            last = Instant::now();
            if g.s.speed == 0 {
                g.elapsed = 0.;
            } else if g.elapsed >= 1. {
                g.elapsed -= 1.;
                g.s.tick();
                g.save();
            }
        }
    });
    let app = Router::new()
        .route("/api/state", get(state))
        .route("/api/council", post(realms::order))
        .route("/api/gazette", get(gazette::edition))
        .route("/api/book", get(gazette::book))
        .route("/api/diplomacy", post(diplomacy::direct))
        .route("/api/treaties", get(diplomacy::treaties))
        .route("/api/brush", post(brush::brush))
        .route("/api/land/:year", get(chronicle::land))
        .route("/api/person/:id", get(chronicle::person))
        .route("/api/stories", get(chronicle::stories))
        .route("/api/line/:city", get(chronicle::line))
        .route("/api/timeline", get(archive::timeline))
        .route("/api/muster", get(service::muster))
        .route("/api/search", get(archive::search))
        .route("/api/globe", get(globe))
        .route("/api/mesh", get(mesh))
        .route("/api/surface", get(surface))
        .route("/api/tile/:id", get(tile))
        .route("/api/history", get(history))
        .route("/api/power", post(power))
        .route("/api/powers", get(powers::guide))
        .route("/api/preview", post(powers::preview))
        .route("/api/intervene", post(powers::enact))
        .route("/ws", get(ws))
        .fallback_service(tower_http::services::ServeDir::new("frontend"))
        .with_state(g);
    let addr = env("BIND", "127.0.0.1:8080");
    println!("GlobeSim listening on {addr}");
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn compact_globe_matches_atlas() {
        let s = Sim::new(721);
        let mesh = encode_mesh(&s);
        let count = u32::from_le_bytes(mesh[..4].try_into().unwrap()) as usize;
        let faces = u32::from_le_bytes(mesh[4..8].try_into().unwrap()) as usize;
        assert_eq!((count, faces), (s.tiles.len(), s.faces.len()));
        assert_eq!(mesh.len(), 8 + count * 18 + faces * 6);
        assert_eq!(
            &mesh[8 + 12 * count..8 + 18 * count],
            chronicle::land_bytes(&s)
        );
        for (row, face) in mesh[8 + 18 * count..].chunks_exact(6).zip(&s.faces) {
            for (pair, id) in row.chunks_exact(2).zip(face) {
                assert_eq!(u16::from_le_bytes(pair.try_into().unwrap()) as usize, *id);
            }
        }
    }
    #[test]
    fn legacy_snapshot_and_ledger() {
        let mut db = db::Db::open(":memory:");
        let mut s = Sim::new(721);
        db.0.execute(
            "INSERT INTO world VALUES(1,?)",
            [bincode::serialize(&s).unwrap()],
        )
        .unwrap();
        let restored = db.load(0);
        assert_eq!(restored.population(), s.population());
        assert_eq!(restored.living.places.len(), 18);
        let id = s.cities[0].tile;
        s.act("Sacred site", id).unwrap();
        s.act("Crown heir", id).unwrap();
        assert!(s.living.places[0].sacred);
        assert!(!s.living.places[0].leader.parent.is_empty());
        s.act("Pause at War", id).unwrap();
        s.act("Conflict", id).unwrap();
        assert_eq!(s.speed, 0);
        db.save(&mut s);
        for _ in 0..10 {
            s.tick();
            db.save(&mut s)
        }
        let restored = db.load(33);
        assert_eq!(
            bincode::serialize(&s.living).unwrap(),
            bincode::serialize(&restored.living).unwrap()
        );
        assert_eq!(
            db.0.query_row("select count(*) from atlas WHERE year % 5 = 0", [], |r| r
                .get::<_, i64>(
                0
            ))
            .unwrap(),
            3
        );
        for c in restored.living.places {
            assert!(c.reserve.iter().all(|q| q.is_finite() && *q >= 0.))
        }
    }
    #[test]
    fn rebuilding_uses_public_money_and_timber() {
        let mut s = Sim::new(721);
        let id = s.cities[0].tile;
        s.cities[0].damage = 0.3;
        s.living.places[0].treasury = 10.;
        s.living.places[0].reserve[1] = 5.;
        s.act("Reconstruction", id).unwrap();
        s.goods();
        let p = &s.living.places[0];
        assert!((s.cities[0].damage - 0.18).abs() < 1e-8);
        assert!(p.consumed[1] >= 0.96 && p.treasury < 10.);
        let mut db = db::Db::open(":memory:");
        s.act("Conflict", id).unwrap();
        db.save(&mut s);
        let frame: serde_json::Value =
            db.0.query_row("SELECT frame FROM battles", [], |r| {
                Ok(crate::archive::decode_frame(r.get_ref(0)?).unwrap())
            })
            .unwrap();
        assert_eq!(frame["impact"][0]["n"], 64);
        assert!(frame["impact"][1]["order"].is_string());
    }
    #[test]
    fn chapters_span_city_lifetime() {
        let mut db = db::Db::open(":memory:");
        let mut s = Sim::new(721);
        for year in 1..=500 {
            record(
                &mut s.events,
                year,
                &s.cities[0],
                if year == 75 { "Architecture" } else { "Trade" },
                "Test".into(),
            );
        }
        db.save(&mut s);
        let chapters = db.chapters(s.cities[0].tile as i64, 0);
        let story = chapters.as_array().unwrap();
        assert!(story.len() <= 18);
        assert_eq!(story[0]["kind"], "Foundation");
        assert_eq!(story.last().unwrap()["year"], 500);
        assert!(story.iter().any(|c| c["year"] == 75));
    }
    #[test]
    fn interventions_and_recovery() {
        let mut s = Sim::new(721);
        let id = s.cities[1].tile;
        s.act("Lake", id).unwrap();
        s.tick();
        assert_eq!(s.cities[1].n, 0);
        s.act("Island", id).unwrap();
        s.act("People", id).unwrap();
        s.act("Crown heir", id).unwrap();
        s.tick();
        assert_eq!(s.cities.len(), s.living.places.len());
    }
    #[test]
    fn replay() {
        assert_eq!(run(100), run(100));
    }
    #[test]
    fn campaign_and_truce() {
        let mut s = Sim::new(721);
        let id = s.cities[0].tile;
        s.command("Conflict", id).unwrap();
        assert_eq!(s.wars.len(), 1);
        s.tick();
        assert_eq!(s.wars[0].history.len(), 2);
        s.command("Ceasefire", id).unwrap();
        assert!(s.wars.is_empty());
    }
    #[test]
    fn district_staff_and_capacity() {
        let mut s = Sim::new(721);
        let c = &mut s.cities[0];
        c.n = 10000;
        c.tech.extend(0..25);
        c.develop(&s.tiles[c.tile], true);
        let b = &c.district;
        assert!(b.counts.iter().all(|n| *n > 0));
        assert!(b.education > 0. && b.health > 0.);
        assert!(b.employed.iter().sum::<u64>() <= 5500);
        assert!(b.used.iter().zip(b.capacity).all(|(u, cap)| *u <= cap));
    }
    #[test]
    fn geometry_and_powers() {
        let mut s = Sim::new(721);
        assert_eq!(s.cities.len(), 18);
        assert_eq!(s.tiles.len(), 40962);
        assert_eq!(s.tiles.iter().filter(|t| t.near.len() == 5).count(), 12);
        for (i, t) in s.tiles.iter().enumerate() {
            assert!(t.near.iter().all(|&j| s.tiles[j].near.contains(&i)))
        }
        let id = s.cities[0].tile;
        s.command("Eureka", id).unwrap();
        s.command("Plague", id).unwrap();
        assert_eq!(s.cities[0].tech.len(), 1);
        assert!(s.cities[0].n < 64);
        s.command("Lower", id).unwrap();
        s.tick();
        assert_eq!(s.cities[0].n, 0);
        s.command("Raise", id).unwrap();
        s.command("People", id).unwrap();
        assert_eq!(s.cities.last().unwrap().n, 64);
    }
}
