import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Board } from '../shared/doors.ts';
import type { Entry, Log } from './history.ts';

export interface TokenRow {
  hash: string;
  /** With a board game behind the colon it counts there only; `player:before` counts for all of them, but no longer at the table. */
  role: 'lead' | 'player' | 'helper' | 'known' | 'account' | 'player:before' | `${'lead' | 'host' | 'player'}:${Board}`;
  name: string;
  created: number;
  seen: number;
}
export interface SubRow {
  id: string;
  client: string;
  url: string;
  secret: string;
  old_secret: string | null;
  old_until: number | null;
  until: number;
  error: string | null;
}

export interface StepRow {
  id: number;
  at: number;
  who: string;
  by: string;
  text: string;
  changes: string | null;
  undone: number;
}

export interface MapRow {
  id: number;
  at: number;
  name: string;
  minutes: number | null; // set by the DM
  gone: boolean;
}
export class Db {
  private db: DatabaseSync;

  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS adventure_backup (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, json TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS token (
        hash TEXT PRIMARY KEY, role TEXT NOT NULL, name TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS subscription (
        id TEXT PRIMARY KEY, client TEXT NOT NULL, url TEXT NOT NULL, secret TEXT NOT NULL,
        old_secret TEXT, old_until INTEGER, until INTEGER NOT NULL, error TEXT
      ) STRICT;
      CREATE TABLE IF NOT EXISTS answer_time (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, helper TEXT NOT NULL, ms INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY, run TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL,
        gone INTEGER NOT NULL DEFAULT 0, json TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS bowl_step (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, state TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS kill_step (
        id INTEGER PRIMARY KEY, run INTEGER NOT NULL, at INTEGER NOT NULL, who TEXT NOT NULL, json TEXT NOT NULL,
        undone INTEGER NOT NULL DEFAULT 0
      ) STRICT;
      CREATE INDEX IF NOT EXISTS kill_step_run ON kill_step (run, undone, id);
      CREATE TABLE IF NOT EXISTS quest_shot (
        id INTEGER PRIMARY KEY, run TEXT NOT NULL, round INTEGER NOT NULL, moment TEXT NOT NULL, at INTEGER NOT NULL,
        state TEXT NOT NULL, jpeg BLOB NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS quest_save (
        id INTEGER PRIMARY KEY, at INTEGER NOT NULL, why TEXT NOT NULL, state TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS quest_step (
        id INTEGER PRIMARY KEY, at INTEGER NOT NULL, who TEXT NOT NULL, by TEXT NOT NULL, text TEXT NOT NULL,
        changes TEXT, undone INTEGER NOT NULL DEFAULT 0
      ) STRICT;
      CREATE TABLE IF NOT EXISTS quest_map (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, name TEXT NOT NULL, json TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS quest_map_meta (name TEXT PRIMARY KEY, minutes INTEGER, gone INTEGER NOT NULL DEFAULT 0) STRICT;
      CREATE TABLE IF NOT EXISTS quest_learn (
        id INTEGER PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL, run TEXT NOT NULL, json TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS card (
        id TEXT PRIMARY KEY, rev INTEGER NOT NULL, at INTEGER NOT NULL, gone INTEGER NOT NULL DEFAULT 0, json TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS card_picture (id TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS quest_picture (id TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL) STRICT;
      CREATE INDEX IF NOT EXISTS history_run ON history (run, kind, ref);
    `);
  }

  close() {
    this.db.close();
  }

  get(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM setting WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }
  set(key: string, value: string) {
    this.db.prepare('INSERT INTO setting VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  }
  /** All or nothing. */
  setAll(values: Record<string, string>, log?: Log) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const [key, value] of Object.entries(values)) this.set(key, value);
      if (log) this.write(log);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  private write({ run, add, gone }: Log) {
    const put = this.db.prepare('INSERT INTO history (run, at, kind, ref, json) VALUES (?, ?, ?, ?, ?)');
    for (const e of add) put.run(run, Date.now(), e.kind, e.ref, JSON.stringify(e));
    if (gone) this.db.prepare('UPDATE history SET gone = 1 WHERE run = ? AND kind = ? AND ref = ?').run(run, gone.kind, gone.ref);
  }
  /** Somebody was interrupted: less was said than what is written down. */
  rewrite(run: string, e: Entry) {
    this.db.prepare('UPDATE history SET json = ? WHERE run = ? AND kind = ? AND ref = ?').run(JSON.stringify(e), run, e.kind, e.ref);
  }
  /** Everything of one evening or rehearsal, without what was taken back. */
  history(run: string, chat = false): Entry[] {
    const kinds = chat ? "kind = 'chat'" : "kind NOT IN ('chat', 'roll', 'change')";
    const rows = this.db.prepare(`SELECT json FROM history WHERE run = ? AND gone = 0 AND ${kinds} ORDER BY id`).all(run);
    return (rows as { json: string }[]).map((r) => JSON.parse(r.json));
  }
  hasHistory(run: string) {
    return !!this.db.prepare("SELECT 1 FROM history WHERE run = ? AND kind <> 'chat' LIMIT 1").get(run);
  }
  /** Photos of the HeroQuest board with the state of the page at that moment. */
  addShot(run: string, round: number, moment: string, state: string, jpeg: Buffer): number {
    const put = this.db.prepare('INSERT INTO quest_shot (run, round, moment, at, state, jpeg) VALUES (?, ?, ?, ?, ?, ?)');
    return Number(put.run(run, round, moment, Date.now(), state, jpeg).lastInsertRowid);
  }
  shot(id: number): Uint8Array | null {
    return (this.db.prepare('SELECT jpeg FROM quest_shot WHERE id = ?').get(id) as { jpeg: Uint8Array } | undefined)?.jpeg ?? null;
  }
  /** Games of HeroQuest to go on with later. Nothing ever deletes them. */
  /** Kill Team: the game after every step, thousandths of an inch are enough. */
  addKill(run: number, who: string, game: object) {
    const json = JSON.stringify(game, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
    this.db.prepare('INSERT INTO kill_step (run, at, who, json) VALUES (?, ?, ?, ?)').run(run, Date.now(), who, json);
  }
  /** The last two steps that count, newest first. */
  killSteps(run: number): { id: number; json: string }[] {
    const get = this.db.prepare('SELECT id, json FROM kill_step WHERE run = ? AND undone = 0 ORDER BY id DESC LIMIT 2');
    return get.all(run) as unknown as { id: number; json: string }[];
  }
  undoKill(id: number) {
    this.db.prepare('UPDATE kill_step SET undone = 1 WHERE id = ?').run(id);
  }
  /** Every game with its last step, newest first. */
  killRuns(): { run: number; at: number; json: string }[] {
    const get = this.db.prepare('SELECT run, max(id), at, json FROM kill_step WHERE undone = 0 GROUP BY run ORDER BY run DESC');
    return (get.all() as unknown as { run: number; at: number; json: string }[]).map(({ run, at, json }) => ({ run, at, json }));
  }
  /** Blood Bowl: the match before each step. Only the latest are kept, that is more than a whole match. */
  addBowl(state: string) {
    this.db.prepare('INSERT INTO bowl_step (at, state) VALUES (?, ?)').run(Date.now(), state);
    this.db.prepare('DELETE FROM bowl_step WHERE id <= (SELECT max(id) FROM bowl_step) - 400').run();
  }
  bowlSteps(): number {
    return (this.db.prepare('SELECT count(*) AS n FROM bowl_step').get() as { n: number }).n;
  }
  /** The state before the last step, which is gone with it. */
  takeBowl(): string | null {
    const last = this.db.prepare('SELECT id, state FROM bowl_step ORDER BY id DESC LIMIT 1').get() as
      { id: number; state: string } | undefined;
    if (last) this.db.prepare('DELETE FROM bowl_step WHERE id = ?').run(last.id);
    return last?.state ?? null;
  }
  addSave(why: string, state: string): number {
    return Number(this.db.prepare('INSERT INTO quest_save (at, why, state) VALUES (?, ?, ?)').run(Date.now(), why, state).lastInsertRowid);
  }
  saves(): { id: number; at: number; why: string; state: string }[] {
    return this.db.prepare('SELECT id, at, why, state FROM quest_save ORDER BY id DESC LIMIT 30').all() as ReturnType<Db['saves']>;
  }
  saved(id: number): string | null {
    return (this.db.prepare('SELECT state FROM quest_save WHERE id = ?').get(id) as { state: string } | undefined)?.state ?? null;
  }
  /** What somebody did at the HeroQuest board. Without `changes` nothing from before can be taken back. */
  addStep(who: string, by: string, text: string, changes: string | null): number {
    const put = this.db.prepare('INSERT INTO quest_step (at, who, by, text, changes) VALUES (?, ?, ?, ?, ?)');
    return Number(put.run(Date.now(), who, by, text, changes).lastInsertRowid);
  }
  steps(limit: number): StepRow[] {
    return this.db.prepare('SELECT * FROM quest_step ORDER BY id DESC LIMIT ?').all(limit) as unknown as StepRow[];
  }
  /** The last ones that nobody has taken back. */
  openSteps(limit: number): StepRow[] {
    return this.db.prepare('SELECT * FROM quest_step WHERE undone = 0 ORDER BY id DESC LIMIT ?').all(limit) as unknown as StepRow[];
  }
  /** Steps nothing can be taken back over: a quest was set up or an older state loaded. Oldest first. */
  stepStarts(): { id: number; text: string }[] {
    return this.db.prepare('SELECT id, text FROM quest_step WHERE changes IS NULL ORDER BY id').all() as ReturnType<Db['stepStarts']>;
  }
  /** From the step `from` on, without `to`, oldest first. */
  stepsOf(from: number, to: number): StepRow[] {
    return this.db.prepare('SELECT * FROM quest_step WHERE id >= ? AND id < ? ORDER BY id').all(from, to) as unknown as StepRow[];
  }
  stepSpan(from: number, to: number): { n: number; first: number; last: number } {
    const get = this.db.prepare('SELECT count(*) AS n, min(at) AS first, max(at) AS last FROM quest_step WHERE id >= ? AND id < ?');
    return get.get(from, to) as ReturnType<Db['stepSpan']>;
  }
  /** The state that was kept just before this step. */
  savedBefore(step: number): string | null {
    const get = this.db.prepare(
      'SELECT state FROM quest_save WHERE at <= (SELECT at FROM quest_step WHERE id = ?) ORDER BY id DESC LIMIT 1',
    );
    return (get.get(step) as { state: string } | undefined)?.state ?? null;
  }
  undoStep(id: number) {
    this.db.prepare('UPDATE quest_step SET undone = 1 WHERE id = ?').run(id);
  }
  addMap(name: string, json: string) {
    this.db.prepare('INSERT INTO quest_map (at, name, json) VALUES (?, ?, ?)').run(Date.now(), name, json);
  }
  /** The newest one of every name. Whatever is thrown away stays here and only leaves the list; one that comes in later is not. */
  maps(): MapRow[] {
    const rows = this.db.prepare(
      `SELECT max(m.id) AS id, m.at, m.name, t.minutes, max(m.id) <= coalesce(t.gone, 0) AS gone
       FROM quest_map m LEFT JOIN quest_map_meta t ON t.name = m.name GROUP BY m.name ORDER BY m.name`,
    );
    return rows.all().map((r) => ({ ...r, gone: !!r.gone })) as unknown as MapRow[];
  }
  /** By the name it has in the list, which may be another one than it came with. */
  map(id: number): { name: string; json: string } | null {
    return (this.db.prepare('SELECT name, json FROM quest_map WHERE id = ?').get(id) as { name: string; json: string } | undefined) ?? null;
  }
  setMap(name: string, to: { minutes?: number | null; gone?: number }) {
    this.db.prepare('INSERT INTO quest_map_meta (name) VALUES (?) ON CONFLICT(name) DO NOTHING').run(name);
    if (to.minutes !== undefined) this.db.prepare('UPDATE quest_map_meta SET minutes = ? WHERE name = ?').run(to.minutes, name);
    if (to.gone !== undefined) this.db.prepare('UPDATE quest_map_meta SET gone = ? WHERE name = ?').run(to.gone, name);
  }
  /** Together with its older versions. The new name must not be in use. */
  renameMap(name: string, to: string) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const t of ['quest_map', 'quest_map_meta']) this.db.prepare(`UPDATE ${t} SET name = ? WHERE name = ?`).run(to, name);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  learn(kind: 'zug' | 'foto', run: string, what: object) {
    this.db.prepare('INSERT INTO quest_learn (at, kind, run, json) VALUES (?, ?, ?, ?)').run(Date.now(), kind, run, JSON.stringify(what));
  }
  learned(kind: 'zug' | 'foto', limit: number): { run: string; json: string }[] {
    const get = this.db.prepare('SELECT run, json FROM quest_learn WHERE kind = ? ORDER BY id DESC LIMIT ?');
    return get.all(kind, limit) as ReturnType<Db['learned']>;
  }
  /** Cards of one's own; nothing ever deletes them or their pictures. */
  cards(): { id: string; rev: number; json: string }[] {
    return this.db.prepare('SELECT id, rev, json FROM card WHERE gone = 0 ORDER BY rowid').all() as ReturnType<Db['cards']>;
  }
  addCard(id: string, json: string) {
    this.db.prepare('INSERT INTO card (id, rev, at, json) VALUES (?, 1, ?, ?)').run(id, Date.now(), json);
  }
  /** False: somebody else changed the card since `rev`. */
  saveCard(id: string, rev: number, json: string): boolean {
    const put = this.db.prepare('UPDATE card SET json = ?, rev = rev + 1, at = ? WHERE id = ? AND rev = ? AND gone = 0');
    return Number(put.run(json, Date.now(), id, rev).changes) > 0;
  }
  cardGone(id: string, gone: boolean): boolean {
    return Number(this.db.prepare('UPDATE card SET gone = ? WHERE id = ?').run(gone ? 1 : 0, id).changes) > 0;
  }
  addPicture(id: string, type: string, data: Buffer) {
    this.db.prepare('INSERT OR IGNORE INTO card_picture VALUES (?, ?, ?)').run(id, type, data);
  }
  hasPicture(id: string): boolean {
    return !!this.db.prepare('SELECT 1 FROM card_picture WHERE id = ?').get(id);
  }
  picture(id: string): { type: string; data: Uint8Array } | null {
    return (this.db.prepare('SELECT type, data FROM card_picture WHERE id = ?').get(id) as { type: string; data: Uint8Array }) ?? null;
  }
  /** Apart from the pictures of the cards, which everybody at the table may open. */
  addQuestPicture(id: string, type: string, data: Uint8Array) {
    this.db.prepare('INSERT OR IGNORE INTO quest_picture VALUES (?, ?, ?)').run(id, type, data);
  }
  questPicture(id: string): { type: string; data: Uint8Array } | null {
    return (
      (this.db.prepare('SELECT type, data FROM quest_picture WHERE id = ?').get(id) as { type: string; data: Uint8Array } | undefined) ??
      null
    );
  }
  unset(key: string) {
    this.db.prepare('DELETE FROM setting WHERE key = ?').run(key);
  }

  backupAdventure(json: string) {
    this.db.prepare('INSERT INTO adventure_backup (at, json) VALUES (?, ?)').run(Date.now(), json);
    this.db.exec('DELETE FROM adventure_backup WHERE id NOT IN (SELECT id FROM adventure_backup ORDER BY id DESC LIMIT 40)');
  }

  addToken(hash: string, role: TokenRow['role'], name = '') {
    const now = Date.now();
    this.db.prepare('INSERT INTO token VALUES (?, ?, ?, ?, ?)').run(hash, role, name, now, now);
  }
  token(hash: string): TokenRow | null {
    const row = this.db.prepare('SELECT * FROM token WHERE hash = ?').get(hash) as TokenRow | undefined;
    if (row && Date.now() - row.seen > 60_000) this.db.prepare('UPDATE token SET seen = ? WHERE hash = ?').run(Date.now(), hash);
    return row ?? null;
  }
  nameToken(hash: string, name: string) {
    this.db.prepare('UPDATE token SET name = ? WHERE hash = ?').run(name, hash);
  }
  dropToken(hash: string) {
    this.db.prepare('DELETE FROM token WHERE hash = ?').run(hash);
  }
  dropRole(role: TokenRow['role'], except = '') {
    this.db.prepare('DELETE FROM token WHERE role = ? AND hash <> ?').run(role, except);
  }
  /** Whoever joined before that moment leaves the table, but keeps the board games. */
  keepPlayersBefore(at: number) {
    this.db.prepare("UPDATE token SET role = 'player:before' WHERE role = 'player' AND created < ?").run(at);
  }
  /** Signs out every game master who came in with the code. */
  dropCodeLeads(except: string) {
    this.db.prepare("DELETE FROM token WHERE (role = 'lead' OR role LIKE 'lead:%') AND name = '' AND hash <> ?").run(except);
  }
  dropHelpers(except: string[]) {
    const marks = except.map(() => '?').join();
    this.db.prepare(`DELETE FROM token WHERE role = 'helper' AND hash NOT IN (${marks})`).run(...except);
  }
  /** Signs out every game master who came in with an account. */
  dropAccounts() {
    this.db.exec("DELETE FROM token WHERE role = 'account' OR ((role = 'lead' OR role LIKE 'lead:%') AND name <> '')");
  }
  dropOldTokens(before: number) {
    this.db.prepare('DELETE FROM token WHERE seen < ?').run(before);
  }

  subs(): SubRow[] {
    return this.db.prepare('SELECT * FROM subscription WHERE until > ? ORDER BY until DESC').all(Date.now()) as unknown as SubRow[];
  }
  sub(id: string): SubRow | null {
    return (this.db.prepare('SELECT * FROM subscription WHERE id = ?').get(id) as SubRow | undefined) ?? null;
  }
  saveSub(s: SubRow) {
    this.db
      .prepare('INSERT OR REPLACE INTO subscription VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(s.id, s.client, s.url, s.secret, s.old_secret, s.old_until, s.until, s.error);
  }
  subError(id: string, error: string | null) {
    this.db.prepare('UPDATE subscription SET error = ? WHERE id = ?').run(error, id);
  }
  dropSub(id: string) {
    this.db.prepare('DELETE FROM subscription WHERE id = ?').run(id);
  }

  addTime(helper: string, ms: number) {
    this.db.prepare('INSERT INTO answer_time (at, helper, ms) VALUES (?, ?, ?)').run(Date.now(), helper, Math.round(ms));
    this.db.exec('DELETE FROM answer_time WHERE id NOT IN (SELECT id FROM answer_time ORDER BY id DESC LIMIT 500)');
  }
  /** Median of the last answers per helper. */
  times(): { helper: string; count: number; ms: number }[] {
    const rows = this.db.prepare('SELECT helper, ms FROM answer_time ORDER BY id DESC LIMIT 200').all() as { helper: string; ms: number }[];
    const by = new Map<string, number[]>();
    for (const r of rows) by.set(r.helper, [...(by.get(r.helper) ?? []), r.ms]);
    return [...by].map(([helper, ms]) => ({ helper, count: ms.length, ms: ms.sort((a, b) => a - b)[ms.length >> 1]! }));
  }
}

/** HeroQuest online has a file of its own, so that nothing it does touches the game at the table. Adventures, their pictures and rules of one's own are the same for both. */
export class OnlineDb extends Db {
  private table: Db;

  constructor(file: string, table: Db) {
    super(file);
    this.table = table;
  }
  override get(key: string) {
    // who is the DM is asked at the table, never written from here
    return key === 'heroquest_rules' || key === 'heroquest_dm' ? this.table.get(key) : super.get(key);
  }
  override set(key: string, value: string) {
    if (key === 'heroquest_rules') this.table.set(key, value);
    else super.set(key, value);
  }
  override addMap(name: string, json: string) {
    this.table.addMap(name, json);
  }
  override maps() {
    return this.table.maps();
  }
  override map(id: number) {
    return this.table.map(id);
  }
  override setMap(name: string, to: { minutes?: number | null; gone?: number }) {
    this.table.setMap(name, to);
  }
  override renameMap(name: string, to: string) {
    this.table.renameMap(name, to);
  }
  /** The cards are made at the table's page; here they are only played. */
  cardSetting(key: 'card_size' | 'card_backs') {
    return this.table.get(key);
  }
  override cards() {
    return this.table.cards();
  }
  override picture(id: string) {
    return this.table.picture(id);
  }
  override addQuestPicture(id: string, type: string, data: Uint8Array) {
    this.table.addQuestPicture(id, type, data);
  }
  override questPicture(id: string) {
    return this.table.questPicture(id);
  }
}
