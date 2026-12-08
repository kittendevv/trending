import * as cheerio from 'cheerio';
import { Database } from "bun:sqlite";

const db = new Database("repos.db");

type repoEntry = {
  id: number
  repo: string
  description: string
  stars_total: number
  occurances?: repoOccurance[]
}

type repoOccurance = {
  date: Date
  stars_total: number
  stars_today: number
}

async function fetchTrending() {
  const response = await fetch("https://github.com/trending");
  const html = await response.text()
  const $ = cheerio.load(html);

  const items = $(".Box-row")
  if (items) {
    for (const item of items) {
      const repo = $(item).find(".Link").first().text().replace(/\s/g, "")
      const description = $(item).find("p").first().text().trim()
      const stars_total = +$(item).find('a[href$="/stargazers"]').first().text().trim().replace(/[^\d]/g, "")
      const stars_today = +$(item).find(".float-sm-right").first().text().trim().replace(/[^\d]/g, "")

      saveToDb(repo,description,stars_total,stars_today)
    }
  }
}

export function saveToDb(repo: string, description: string, stars_total: number, stars_today: number) {
  const query = db.query(`SELECT * FROM repo_entries WHERE repo = ?1`);
  const repo_entry = db.query(`INSERT INTO repo_entries (repo, description, stars_total) VALUES (?1, ?2, ?3)`)
  const repo_occurance = db.query(`INSERT OR IGNORE INTO repo_occurrences (repo_id, date, stars_total, stars_today) VALUES (?1, ?2, ?3, ?4)`)
  const higher_stars = db.query(`UPDATE repo_entries SET stars_total=?1 WHERE id = ?2`)

  if (query.get(repo) == null) {
    repo_entry.run(repo,description,stars_total)
  }

  const row = query.get(repo) as repoEntry;
  if (!row) throw new Error(`repo ${repo} missing after insert`);

  if (row.stars_total < stars_total) {
    higher_stars.run(stars_total,row.id)
  }

  const now = new Date().toISOString()

  repo_occurance.run(row.id,now.slice(0,10),stars_total,stars_today)
}

export function initDb() {
  db.run(`PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS repo_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    repo TEXT NOT NULL UNIQUE,
    description TEXT,
    stars_total INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS repo_occurrences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    repo_id INTEGER NOT NULL REFERENCES repo_entries(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    stars_total INTEGER NOT NULL,
    stars_today INTEGER NOT NULL,
    UNIQUE (repo_id, date)
  );

  CREATE INDEX IF NOT EXISTS idx_occurrences_repo_id ON repo_occurrences(repo_id);
  CREATE INDEX IF NOT EXISTS idx_occurrences_date ON repo_occurrences(date);`)
}

initDb()
fetchTrending()
