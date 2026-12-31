import { randomInt } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import { type Game, type KillView, type Op, apply, fresh, readTeam } from '../shared/kill/game.ts';
import type { Db } from './db.ts';
import type { Actor } from './quest.ts';
import { type Ctx, HEADERS, type Handler, Refused, json, readJson } from './web.ts';

const die = () => randomInt(1, 7);
/** The tomb at the table: every step is kept, so that each of them can be taken back. */
export class KillTable {
  private db: Db;
  private streams = new Map<ServerResponse, () => Actor | null>();
  private beat: NodeJS.Timeout;
  private view: KillView;

  constructor(db: Db) {
    this.db = db;
    this.view = this.read();
    this.beat = setInterval(() => this.each((r) => r.write('event: beat\ndata: {}\n\n')), 15_000);
    this.beat.unref();
  }
  close() {
    clearInterval(this.beat);
    for (const r of this.streams.keys()) r.end();
    this.streams.clear();
  }

  private read(): KillView {
    const run = Number(this.db.get('killteam') ?? 0);
    const [now, before] = this.db.killSteps(run);
    const games = this.db.killRuns().map(({ json, ...g }) => {
      const { tp, phase } = JSON.parse(json) as Game;
      return { ...g, tp, phase };
    });
    return { rev: now?.id ?? 0, run, back: !!before, games, game: now ? (JSON.parse(now.json) as Game) : null };
  }
  private changed() {
    this.view = this.read();
    const page = this.page();
    this.each((r) => r.write(page));
  }
  private page() {
    return `data: ${JSON.stringify(this.view)}\n\n`;
  }
  private each(tell: (r: ServerResponse) => void) {
    for (const [res, who] of [...this.streams]) {
      if (who()) tell(res);
      else {
        this.streams.delete(res);
        res.end('event: bye\ndata: {}\n\n');
      }
    }
  }
  /** `who`: null as soon as somebody is signed out. */
  stream(res: ServerResponse, who: () => Actor | null) {
    res.writeHead(200, { ...HEADERS, 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
    for (const old of [...this.streams.keys()].slice(0, Math.max(0, this.streams.size - 39))) old.destroy();
    this.streams.set(res, who);
    const off = () => this.streams.delete(res);
    res.on('close', off);
    res.on('error', off);
    res.write(this.page());
  }

  apply(op: Op & { rev?: unknown }, who: Actor) {
    // two phones at once: the second one did not see yet what the first one did
    if (op.rev !== this.view.rev) throw new Refused(409, 'Gerade hat jemand anderes etwas getan. Schau kurz aufs Brett.');
    if (op.do === 'new') {
      const team = readTeam(op.team);
      if (typeof team === 'string') throw new Refused(400, team);
      const run = 1 + Math.max(0, ...this.view.games.map((g) => g.run));
      this.db.addKill(run, who.who, fresh(team, op.deck === 'echt' ? 'echt' : 'app', die));
      this.db.set('killteam', String(run));
    } else if (op.do === 'open') {
      if (!this.view.games.some((g) => g.run === op.run)) throw new Refused(404, 'Diese Partie gibt es nicht.');
      this.db.set('killteam', String(op.run));
    } else if (op.do === 'undo') {
      if (!this.view.back) throw new Refused(400, 'Es gibt nichts zurückzunehmen.');
      this.db.undoKill(this.view.rev);
    } else {
      if (!this.view.game) throw new Refused(400, 'Es läuft noch keine Partie.');
      const game = structuredClone(this.view.game);
      const no = apply(game, op, die);
      if (no) throw new Refused(400, no);
      this.db.addKill(this.view.run, who.who, game);
    }
    this.changed();
  }
}

export const killRoutes = (
  table: KillTable,
  quester: (c: Ctx) => (() => Actor | null) | null,
  need: (c: Ctx) => () => Actor | null,
): Record<string, Handler> => ({
  'GET /api/killteam/status': (c) => json(c.res, 200, { in: !!quester(c) }),
  'GET /api/killteam/live': (c) => table.stream(c.res, need(c)),
  'POST /api/killteam/op': async (c) => {
    const may = need(c);
    const op = await readJson(c.req, 4096);
    const actor = may();
    if (!actor) throw new Refused(401, 'Bitte neu anmelden.');
    table.apply(op as Op, actor);
    json(c.res, 200, {});
  },
});
