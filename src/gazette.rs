//! Newspaper and printable history drawn exclusively from recorded events.
//! Limit the number of stories fetched even for a multi-millennium save.
use crate::*;
use rusqlite::{params, Connection};
use std::fmt::Write;

fn stories(db: &Connection, end: i64, nation: i64, before: i64, limit: usize) -> Vec<Value> {
    // Scan recent entries by ID (or by the nation,id index) before ranking.
    let mut read=db.prepare(if nation<0{
        "SELECT id,year,tile,kind,story,nation FROM chronicle WHERE year<=?1 AND id<?2 ORDER BY id DESC LIMIT 500"
    }else{
        "SELECT id,year,tile,kind,story,nation FROM chronicle WHERE year<=?1 AND id<?2 AND nation=?3 ORDER BY id DESC LIMIT 500"
    }).unwrap();
    let args = [end, before, nation];
    let mut seen = std::collections::BTreeSet::new();
    let mut rows: Vec<_> = read
        .query_map(
            rusqlite::params_from_iter(&args[..if nation < 0 { 2 } else { 3 }]),
            |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, usize>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, i64>(5)?,
                ))
            },
        )
        .unwrap()
        .filter_map(Result::ok)
        .filter(|(_, y, _, kind, text, _)| {
            !matches!(
                kind.as_str(),
                "Death" | "Trade" | "Construction" | "Ecology"
            ) && seen.insert((
                *y,
                text.split_once(" · ")
                    .map_or(text.as_str(), |s| s.1)
                    .to_string(),
            ))
        })
        .collect();
    fn grade(k: &str) -> usize {
        match k {
            "Union" | "Conquest" | "Landfall" | "Civil war" | "Extinction" | "World wonder"
            | "Succession crisis" | "Revolt" | "Planetfall" | "War" | "Peace" => 0,
            "Disaster" | "Discovery" | "First contact" | "Breakthrough" | "Foundation"
            | "Artifact" | "Capital" | "Divine Event" | "Royal marriage" | "Border dispute" => 1,
            "Treaty" | "Succession" | "Election" => 3,
            _ => 2,
        }
    }
    let most_recent = rows.first().map_or(0, |x| x.1);
    rows.sort_by_key(|r| ((most_recent - r.1) / 5, grade(&r.3), -r.0));
    let mut context=db.prepare_cached("SELECT year,story FROM chronicle WHERE tile=? AND id<? AND kind IN ('War','Disaster','Succession crisis','Divine Event','Border dispute','Revolt','Landfall','Conquest','Treaty','Foundation','Expedition') AND year>=? ORDER BY id DESC LIMIT 1").unwrap();
    rows.into_iter().take(limit).map(|(id,year,tile,kind,text,n)|{
        let previous=context.query_row(params![tile,id,year-40],|r|Ok(json!({"year":r.get::<_,i64>(0)?,"text":r.get::<_,String>(1)?}))).ok();
        let person:Option<String>=db.query_row("SELECT name FROM figures WHERE event=?",[id],|r|r.get(0)).ok();
        json!({"id":id,"year":year,"tile":tile,"kind":kind,"text":text,"nation":n,"prior":previous,"figure":person})
    }).collect()
}
pub async fn edition(
    State(g): State<Shared>,
    Query(q): Query<HashMap<String, i64>>,
) -> Json<Value> {
    let g = g.lock().unwrap();
    let end = q
        .get("end")
        .copied()
        .unwrap_or(g.s.year as i64)
        .clamp(0, g.s.year as i64);
    let n = q.get("nation").copied().unwrap_or(-1);
    let top:i64=g.db.0.query_row("SELECT COALESCE(MAX(id),0) FROM (SELECT id FROM chronicle WHERE year<=? ORDER BY year DESC,id DESC LIMIT 1)",[end],|r|r.get(0)).unwrap_or(0);
    let data = stories(&g.db.0, end, n, top.saturating_add(1), 15);
    Json(json!({"year":end,"stories":data}))
}
fn history(db: &Connection, end: i64) -> String {
    let mut out = format!("# A history of the world\n\nThrough year {end} · GlobeSim\n\n");
    let mut milestones = db
        .prepare("SELECT year,label FROM firsts WHERE year<=? ORDER BY year,label")
        .unwrap();
    let firsts = milestones
        .query_map([end], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
        .unwrap()
        .filter_map(Result::ok)
        .collect::<Vec<_>>();
    if !firsts.is_empty() {
        writeln!(out, "## World milestones\n").unwrap();
        for (y, label) in firsts {
            writeln!(out, "- **{y}**  {label}").unwrap();
        }
        writeln!(out).unwrap();
    }
    let span = (end / 64 + 1).max(100);
    // Fetch an indexed upper id for each chapter. Avoid reading all events
    // while the simulation is waiting for the SQLite connection.
    for start in (0..=end).step_by(span as usize) {
        let last = (start + span - 1).min(end);
        let mut chapter = Vec::new();
        let window = (span + 3) / 4;
        for first in (start..=last).step_by(window as usize) {
            let until = (first + window - 1).min(last);
            let top:Option<i64>=db.prepare_cached("SELECT id FROM chronicle WHERE year BETWEEN ? AND ? ORDER BY year DESC,id DESC LIMIT 1").unwrap().query_row([first,until],|r|r.get(0)).ok();
            let Some(top) = top else { continue };
            chapter.extend(
                stories(db, until, -1, top + 1, 3)
                    .into_iter()
                    .filter(|r| r["year"].as_i64().unwrap() >= first),
            );
        }
        if chapter.is_empty() {
            continue;
        }
        chapter.sort_by_key(|r| r["id"].as_i64());
        writeln!(out, "## Years {start}–{last}\n").unwrap();
        for r in chapter {
            writeln!(
                out,
                "**{} · {}**  \n{}\n",
                r["year"],
                r["kind"].as_str().unwrap(),
                r["text"].as_str().unwrap()
            )
            .unwrap()
        }
    }
    out
}
pub async fn book(State(g): State<Shared>) -> impl IntoResponse {
    let g = g.lock().unwrap();
    (
        [(
            axum::http::header::CONTENT_DISPOSITION,
            "attachment; filename=GlobeSim-history.md",
        )],
        history(&g.db.0, g.s.year as i64),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn newspapers_and_books_respect_dates_and_read_both_atlas_formats() {
        let mut s = Sim::new(721);
        let mut db = db::Db::open(":memory:");
        db.save(&mut s);
        s.year = 5;
        record(
            &mut s.events,
            5,
            &s.cities[0],
            "War",
            "Mobilized the fleet".into(),
        );
        db.save(&mut s);
        s.year = 7;
        record(
            &mut s.events,
            7,
            &s.cities[0],
            "Peace",
            "Signed a ceasefire".into(),
        );
        db.save(&mut s);
        let v = stories(&db.0, 7, 0, i64::MAX, 2);
        assert_eq!(v[0]["prior"]["year"], 5);
        assert!(!history(&db.0, 5).contains("ceasefire"));
        assert!(history(&db.0, 7).contains("ceasefire"));
        let row: Value =
            db.0.query_row("SELECT frame FROM atlas WHERE year=5", [], |r| {
                Ok(archive::decode_frame(r.get_ref(0)?).unwrap())
            })
            .unwrap();
        assert_eq!(row["year"], 5);
        let original = row.to_string();
        assert_eq!(
            archive::decode_frame(rusqlite::types::ValueRef::Text(original.as_bytes())).unwrap(),
            row
        );
        assert!(archive::decode_frame(rusqlite::types::ValueRef::Blob(b"truncated")).is_none());
    }
}
