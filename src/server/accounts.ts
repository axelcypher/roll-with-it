/** Who has which games. Every game is a database file of its own beside the list. */
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { Auth, code } from './auth.ts';
import { Db } from './db.ts';

const MAX_OWN = 10;
const MAX_ALL = 100; // all of them stay open
interface Row {
  id: string;
  owner: string;
  created: number;
}

export class Accounts {
  readonly auth: Auth;
  private dir: string;
  private list: Db;
  private rows: Row[];
  constructor(dir: string) {
    this.dir = dir;
    this.list = new Db(join(dir, 'accounts.db'));
    this.auth = new Auth(this.list);
    this.rows = JSON.parse(this.list.get('games') ?? '[]');
  }
  close() {
    this.list.close();
  }

  issue(account: string) {
    return this.auth.issue('account', account);
  }
  who(token: string | undefined): string | null {
    const row = this.auth.who(token);
    return row?.role === 'account' ? row.name : null;
  }
  leave(token: string | undefined) {
    const row = this.auth.who(token);
    if (row) this.list.dropToken(row.hash);
  }

  /** The account that OIDC_OPERATOR names; known since it signed in, and only as long as the setting is the same. */
  operator(rule: string): string | null {
    const [by, id] = JSON.parse(this.list.get('operator') ?? '[]');
    return rule && by === rule ? id : null;
  }
  setOperator(rule: string, account: string) {
    this.list.set('operator', JSON.stringify([rule, account]));
  }
  /** In which of the operator's games the helpers of the installation are. */
  get helping() {
    return this.list.get('helping') ?? '';
  }
  set helping(id: string) {
    this.list.set('helping', id);
  }

  games(account?: string): Row[] {
    return account === undefined ? this.rows : this.rows.filter((r) => r.owner === account);
  }
  full(account: string): string | null {
    if (this.games(account).length >= MAX_OWN) return `Mehr als ${MAX_OWN} Spiele gehen nicht. Lösch zuerst eins.`;
    return this.rows.length >= MAX_ALL ? 'Auf diesem Server ist kein Platz für weitere Spiele.' : null;
  }
  add(owner: string): string {
    const id = code(10);
    this.save([...this.rows, { id, owner, created: Date.now() }]);
    return id;
  }
  remove(id: string) {
    this.save(this.rows.filter((r) => r.id !== id));
    for (const end of ['', '-wal', '-shm']) rmSync(this.file(id) + end, { force: true });
  }
  private save(rows: Row[]) {
    this.list.set('games', JSON.stringify(rows));
    this.rows = rows;
  }

  private file(id: string) {
    return join(this.dir, id + '.db');
  }
  db(id: string) {
    return new Db(this.file(id));
  }
}
