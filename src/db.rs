use crate::sim::*;
use rusqlite::{params, Connection};
use serde_json::{json, Value};
pub struct Db(pub Connection);
impl Db {
    pub fn open(path: &str) -> Self {
        let conn = Connection::open(path).unwrap();
        conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
CREATE TABLE IF NOT EXISTS persons(id INTEGER PRIMARY KEY,city INTEGER,parent INTEGER,born INTEGER,seen INTEGER,ended INTEGER,reason TEXT);
CREATE INDEX IF NOT EXISTS by_parent ON persons(parent);
CREATE INDEX IF NOT EXISTS current_people ON persons(ended) WHERE ended IS NULL;
CREATE TABLE IF NOT EXISTS landscape(year INTEGER PRIMARY KEY, data BLOB);
CREATE TABLE IF NOT EXISTS firsts(label TEXT PRIMARY KEY,year INTEGER);
CREATE TABLE IF NOT EXISTS impacts(event INTEGER PRIMARY KEY, data TEXT);
CREATE TABLE IF NOT EXISTS atlas(year INTEGER PRIMARY KEY,people INTEGER,frame TEXT,marked INTEGER);
CREATE TABLE IF NOT EXISTS musters(start INTEGER,a INTEGER,b INTEGER,year INTEGER,side INTEGER,units BLOB,PRIMARY KEY(start,a,b,side,year));
CREATE TABLE IF NOT EXISTS battles(start INTEGER,a INTEGER,b INTEGER,year INTEGER,frame TEXT,PRIMARY KEY(start,a,b,year));
CREATE TABLE IF NOT EXISTS world(id INTEGER PRIMARY KEY, snapshot BLOB);
CREATE TABLE IF NOT EXISTS chronicle(id INTEGER PRIMARY KEY,year INTEGER,tile INTEGER,nation INTEGER,kind TEXT,story TEXT,x REAL,y REAL,z REAL);
CREATE INDEX IF NOT EXISTS by_tile ON chronicle(tile,id);
CREATE INDEX IF NOT EXISTS by_nation ON chronicle(nation,id);
CREATE INDEX IF NOT EXISTS by_year ON chronicle(year);
CREATE TABLE IF NOT EXISTS reigns(id INTEGER PRIMARY KEY,city INTEGER,profile TEXT);
CREATE INDEX IF NOT EXISTS reign_city ON reigns(city,id);
CREATE TABLE IF NOT EXISTS figures(id INTEGER PRIMARY KEY,name TEXT,lineage INTEGER,heirloom TEXT,event INTEGER REFERENCES chronicle(id));
CREATE INDEX IF NOT EXISTS figure_event ON figures(event);").unwrap();
        Self(conn)
    }
    pub fn load(&self, seed: u64) -> Sim {
        use rusqlite::OptionalExtension;
        let bytes: Option<Vec<u8>> = self
            .0
            .query_row("SELECT snapshot FROM world WHERE id=1", [], |row| {
                row.get(0)
            })
            .optional()
            .unwrap();
        let mut s: Sim = bytes.map_or_else(
            || Sim::new(seed),
            |b| {
                bincode::deserialize(&b).expect("Unsupported snapshot. Keep the original database.")
            },
        );
        let ext: Option<Vec<u8>> = self
            .0
            .query_row("SELECT snapshot FROM world WHERE id=2", [], |r| r.get(0))
            .optional()
            .unwrap();
        if let Some(b) = ext {
            s.living = bincode::deserialize(&b).expect("Incompatible society record")
        }
        let data: Option<Vec<u8>> = self
            .0
            .query_row("SELECT snapshot FROM world WHERE id=3", [], |r| r.get(0))
            .optional()
            .unwrap();
        if let Some(bytes) = data {
            s.systems = bincode::deserialize(&bytes).expect("Incompatible regional data")
        }
        let courts: Option<Vec<u8>> = self
            .0
            .query_row("SELECT snapshot FROM world WHERE id=4", [], |r| r.get(0))
            .optional()
            .unwrap();
        if let Some(bytes) = courts {
            (s.politics, s.fields) =
                bincode::deserialize(&bytes).expect("Incompatible court records")
        }
        let labs: Option<Vec<u8>> = self
            .0
            .query_row("SELECT snapshot FROM world WHERE id=5", [], |row| {
                row.get(0)
            })
            .optional()
            .unwrap();
        if let Some(bytes) = labs {
            s.labs = bincode::deserialize(&bytes).expect("Incompatible research data")
        }
        let foreign: Option<Vec<u8>> = self
            .0
            .query_row("SELECT snapshot FROM world WHERE id=6", [], |row| {
                row.get(0)
            })
            .optional()
            .unwrap();
        if let Some(bytes) = foreign {
            (s.diplomacy, s.colonial) =
                bincode::deserialize(&bytes).expect("Incompatible diplomacy data")
        }
        if let Some(bytes) = self
            .0
            .query_row("SELECT snapshot FROM world WHERE id=7", [], |r| {
                r.get::<_, Vec<u8>>(0)
            })
            .optional()
            .unwrap()
        {
            (s.realms, s.pioneers, s.corridors, s.forces) =
                bincode::deserialize(&bytes).expect("Incompatible nation records");
        }
        if let Some(bytes) = self
            .0
            .query_row("SELECT snapshot FROM world WHERE id=8", [], |r| {
                r.get::<_, Vec<u8>>(0)
            })
            .optional()
            .unwrap()
        {
            s.marches = bincode::deserialize(&bytes).expect("Incompatible frontier records");
        }
        if let Some(bytes) = self
            .0
            .query_row("SELECT snapshot FROM world WHERE id=9", [], |r| {
                r.get::<_, Vec<u8>>(0)
            })
            .optional()
            .unwrap()
        {
            s.front = bincode::deserialize(&bytes).expect("Incompatible front records");
        }
        if let Some(bytes) = self
            .0
            .query_row("SELECT snapshot FROM world WHERE id=10", [], |r| {
                r.get::<_, Vec<u8>>(0)
            })
            .optional()
            .unwrap()
        {
            s.service = bincode::deserialize(&bytes).expect("Incompatible campaign registers");
        }
        if let Some(bytes) = self
            .0
            .query_row("SELECT snapshot FROM world WHERE id=11", [], |r| {
                r.get::<_, Vec<u8>>(0)
            })
            .optional()
            .unwrap()
        {
            s.network = bincode::deserialize(&bytes).expect("Incompatible transport census");
            s.network.rebuild();
        }
        s.rebuild_harvest();
        s.prepare();
        s.refresh_geography();
        s
    }
    pub fn save(&mut self, s: &mut Sim) {
        let tx = self.0.transaction().unwrap();
        crate::archive::frame(&tx, s, false);
        crate::chronicle::census(&tx, s);
        tx.execute(
            "INSERT OR REPLACE INTO world VALUES(2,?)",
            [bincode::serialize(&s.living).unwrap()],
        )
        .unwrap();
        tx.execute(
            "INSERT OR REPLACE INTO world VALUES(3,?)",
            [bincode::serialize(&s.systems).unwrap()],
        )
        .unwrap();
        tx.execute(
            "INSERT OR REPLACE INTO world VALUES(4,?)",
            [bincode::serialize(&(&s.politics, &s.fields)).unwrap()],
        )
        .unwrap();
        tx.execute(
            "INSERT OR REPLACE INTO world VALUES(5,?)",
            [bincode::serialize(&s.labs).unwrap()],
        )
        .unwrap();
        tx.execute(
            "INSERT OR REPLACE INTO world VALUES(6,?)",
            [bincode::serialize(&(&s.diplomacy, &s.colonial)).unwrap()],
        )
        .unwrap();
        tx.execute(
            "INSERT OR REPLACE INTO world VALUES(7,?)",
            [bincode::serialize(&(&s.realms, &s.pioneers, &s.corridors, &s.forces)).unwrap()],
        )
        .unwrap();
        tx.execute(
            "INSERT OR REPLACE INTO world VALUES(8,?)",
            [bincode::serialize(&s.marches).unwrap()],
        )
        .unwrap();
        tx.execute(
            "INSERT OR REPLACE INTO world VALUES(9,?)",
            [bincode::serialize(&s.front).unwrap()],
        )
        .unwrap();
        tx.execute(
            "INSERT OR REPLACE INTO world VALUES(10,?)",
            [bincode::serialize(&s.service).unwrap()],
        )
        .unwrap();
        tx.execute(
            "INSERT OR REPLACE INTO world VALUES(11,?)",
            [bincode::serialize(&s.network).unwrap()],
        )
        .unwrap();
        for (city, profile) in s.politics.retired.drain(..) {
            tx.execute(
                "INSERT INTO reigns(city,profile) VALUES(?,?)",
                params![city, profile.to_string()],
            )
            .unwrap();
        }
        for e in s.events.drain(..) {
            let [x, y, z] = s.tiles[e.tile].p;
            tx.execute(
                "INSERT INTO chronicle(year,tile,nation,kind,story,x,y,z) VALUES(?,?,?,?,?,?,?,?)",
                params![
                    e.year,
                    e.tile as i64,
                    e.nation as i64,
                    e.kind,
                    e.text,
                    x,
                    y,
                    z
                ],
            )
            .unwrap();
            let event = tx.last_insert_rowid();
            if let Some(impact) = e.impact {
                tx.execute(
                    "INSERT INTO impacts VALUES(?,?)",
                    params![event, impact.to_string()],
                )
                .unwrap();
            }
            if let Some((name, lineage, relic)) = e.figure {
                tx.execute(
                    "INSERT INTO figures(name,lineage,heirloom,event) VALUES(?,?,?,?)",
                    params![name, lineage, relic, event],
                )
                .unwrap();
            }
        }
        tx.execute(
            "INSERT OR REPLACE INTO world VALUES(1,?)",
            [bincode::serialize(s).unwrap()],
        )
        .unwrap();
        tx.commit().unwrap();
        s.living.finished.clear();
    }
    pub fn reigns(&self, city: i64, before: i64) -> Value {
        let mut stmt = self
            .0
            .prepare(
                "SELECT id,profile FROM reigns WHERE city=? AND id<? ORDER BY id DESC LIMIT 24",
            )
            .unwrap();
        let rows: Vec<_> = stmt
            .query_map(params![city, before], |r| {
                let mut profile: Value = serde_json::from_str(&r.get::<_, String>(1)?).unwrap();
                profile["id"] = json!(r.get::<_, i64>(0)?);
                Ok(profile)
            })
            .unwrap()
            .map(Result::unwrap)
            .collect();
        json!(rows)
    }
    pub fn chapters(&self, tile: i64, founded: i64) -> Value {
        // Keep the first and last event plus a key turning point in each era.
        let mut stmt=self.0.prepare("WITH events AS (
            SELECT id,year,kind,story,ROW_NUMBER() OVER (ORDER BY id) AS pos,COUNT(*) OVER () AS total
            FROM chronicle WHERE tile=? AND year>=? AND kind NOT IN ('Death','Treaty','Election','Succession')
        ), ranked AS (
            SELECT *,ROW_NUMBER() OVER (PARTITION BY ((pos-1)*16/total)
             ORDER BY CASE
               WHEN kind IN ('Conquest','Civil war','Survivor','Architecture','Breakthrough','Assassination','Cultural revolution','Encirclement','Conspiracy') THEN 0
               WHEN kind IN ('Construction','War','Peace','Reconstruction','Housing') THEN 1
               WHEN kind='Trade' THEN 3 ELSE 2 END,id DESC) AS priority FROM events
        ) SELECT year,kind,story FROM ranked WHERE priority=1 OR pos=1 OR pos=total ORDER BY id").unwrap();
        let chapters:Vec<_>=stmt.query_map(params![tile,founded],|row|Ok(json!({
            "year":row.get::<_,i64>(0)?,"kind":row.get::<_,String>(1)?,"text":row.get::<_,String>(2)?
        }))).unwrap().map(Result::unwrap).collect();
        json!(chapters)
    }
    pub fn history(&self, tile: i64, nation: i64, since: i64, before: i64) -> Value {
        let mut stmt=self.0.prepare("SELECT c.id,c.year,c.tile,c.kind,c.story,f.name,f.heirloom FROM chronicle c LEFT JOIN figures f ON f.event=c.id WHERE (?1<0 OR c.tile=?1) AND (?2<0 OR c.nation=?2) AND c.id>?3 AND c.id<?4 ORDER BY c.id DESC LIMIT 100").unwrap();
        let events:Vec<_>=stmt.query_map(params![tile,nation,since,before],|row|Ok(json!({"id":row.get::<_,i64>(0)?,"year":row.get::<_,i64>(1)?,"tile":row.get::<_,i64>(2)?,"kind":row.get::<_,String>(3)?,"text":row.get::<_,String>(4)?,"figure":row.get::<_,Option<String>>(5)?,"relic":row.get::<_,Option<String>>(6)?}))).unwrap().map(Result::unwrap).collect();
        json!(events)
    }
}
#[test]
fn recovery() {
    let path = format!(
        "{}/globe-{}-test.db",
        std::env::temp_dir().display(),
        std::process::id()
    );
    let mut db = Db::open(&path);
    let mut s = Sim::new(721);
    s.tick();
    db.save(&mut s);
    db.0.execute_batch("PRAGMA wal_checkpoint(TRUNCATE)")
        .unwrap();
    s.tick();
    db.save(&mut s);
    let other = Db::open(&path);
    let restored = other.load(99);
    assert_eq!(
        bincode::serialize(&s).unwrap(),
        bincode::serialize(&restored).unwrap()
    );
    assert!(!other
        .history(-1, -1, 0, i64::MAX)
        .as_array()
        .unwrap()
        .is_empty());
    drop(other);
    drop(db);
    assert_eq!(Db::open(&path).load(5).year, 2);
    std::fs::remove_file(path).unwrap();
}
