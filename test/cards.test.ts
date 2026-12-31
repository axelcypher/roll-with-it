import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { type TestContext, test } from 'node:test';
import { createApp } from '../src/server/app.ts';
import { Db } from '../src/server/db.ts';
import { A4, type CardKind, KINDS, SIZE, backFor, newCard, pileOf, readCard, sheetOf } from '../src/shared/cards.ts';
import { pdfOf } from '../src/shared/pdf.ts';

const PNG = Buffer.from('89504e470d0a1a0a00000000', 'hex');

test('nine cards fit on a sheet, and every back lies behind its front', () => {
  const s = sheetOf(SIZE);
  assert.equal(s.spots.length, 9);
  s.spots.forEach(({ x, y }, i) => {
    const back = s.backs[i]!;
    assert.ok(Math.abs(A4.w - (back.x + SIZE.w) - x) < 1e-9);
    assert.equal(back.y, y);
  });
  for (const size of [
    { w: 40, h: 55 },
    { w: 57, h: 89 },
    { w: 100, h: 150 },
  ]) {
    const { spots, marks } = sheetOf(size);
    assert.ok(spots.length >= 1);
    for (const { x, y } of spots) assert.ok(x >= 6 && y >= 6 && x + size.w <= 204.001 && y + size.h <= 291.001);
    for (const m of marks) assert.ok(Math.min(...m) >= 0.9 && Math.max(m[0], m[2]) <= 209.1 && Math.max(m[1], m[3]) <= 296.1);
  }
});

test('the addresses in the PDF lead to its objects, and a repeated card is in it once', () => {
  const jpeg = { data: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), w: 10, h: 14 };
  const image = { jpeg, x: 10, y: 10, w: 63, h: 88 };
  const page = { images: [image, { ...image, x: 80 }], lines: [[0, 1, 2, 3] as [number, number, number, number]] };
  const pdf = Buffer.from(pdfOf([page, page], A4)).toString('latin1');
  assert.equal(pdf.match(/\/Subtype \/Image/g)!.length, 1);
  assert.match(pdf, /\/Count 2/);
  const table = Number(/startxref\n(\d+)/.exec(pdf)![1]);
  assert.ok(pdf.startsWith('xref', table));
  [...pdf.slice(table).matchAll(/^(\d{10}) 00000 n $/gm)].forEach((m, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj`, Number(m[1]))));
});

test('only what belongs to a card is taken', () => {
  assert.equal(readCard({ kind: 'toString', fields: {} }), null);
  const c = readCard({ kind: 'held', fields: { name: 'A\nB', attack: '12345', fremd: 'x' }, picture: '../x', view: { zoom: 99, x: NaN } })!;
  assert.deepEqual(
    [c.fields.name, c.fields.attack, c.fields.fremd, c.picture, c.view],
    ['A B', '123', undefined, null, { zoom: 3, x: 0, y: 0 }],
  );
});

test('every kind can be made and read again, and an older card finds its pile', () => {
  for (const kind of Object.keys(KINDS) as CardKind[]) assert.deepEqual(readCard(newCard(kind)), newCard(kind));
  assert.equal(readCard({ kind: 'monster', fields: { sign: 'fremd' } })!.fields.sign, 'Ohne Zeichen');
  const old = readCard({ kind: 'ausruestung', fields: { name: 'Seil' } })!;
  assert.equal(pileOf(old), 'Ausrüstung');
  assert.equal(pileOf(newCard('held')), null);
  const odd = readCard({ kind: 'zauber', fields: { back: 'constructor' } })!;
  assert.equal(backFor({}, odd), null, 'a pile may have any name');
});

async function start(t: TestContext) {
  const db = new Db(':memory:');
  const app = createApp(db, {
    ...{ dist: '/nowhere', version: 'test', apiKey: 'key', setupCode: 'SETUP-CODE', publicUrl: '', trustProxy: false, modelDir: '' },
    ...{ gamesDir: '/nowhere', threads: 1, eventHelper: 'Bote', clientHeader: 'x-mcp-agent' },
  });
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  t.after(() => {
    app.close();
    db.close();
  });
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  let cookie = '';
  const call = async (path: string, body?: unknown) => {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(base + path, {
      ...(body === undefined ? {} : { method: 'POST', body: raw ? new Uint8Array(body) : JSON.stringify(body) }),
      headers: { cookie, 'content-type': raw ? 'image/png' : 'application/json' },
    });
    cookie ||= res.headers.get('set-cookie')?.split(';')[0] ?? '';
    return { status: res.status, body: (await res.json()) as Record<string, any> };
  };
  return { base, call, join: () => call('/api/heroquest/join', { code: app.doors.code('heroquest') }), cookie: () => cookie };
}

test('cards are saved, survive being taken away, and nobody from outside gets in', async (t) => {
  const { base, call, join, cookie } = await start(t);
  const card = { ...newCard('ausruestung'), fields: { name: 'Seil', type: 'Werkzeug', text: 'Lang.', price: '10 Goldmünzen' } };
  for (const [path, body] of [
    ['/api/karten', undefined],
    ['/api/karten/picture?id=x', undefined],
    ['/api/karten/save', { card }],
    ['/api/karten/gone', { id: 'x', gone: true }],
    ['/api/karten/size', { w: 60, h: 90 }],
    ['/api/karten/picture', PNG],
  ] as const)
    assert.equal((await call(path, body)).status, 401, path);
  await join();

  const { id, rev } = (await call('/api/karten/save', { card })).body;
  assert.equal(rev, 1);
  assert.equal(
    (await call('/api/karten/save', { id, rev: 1, card: { ...card, fields: { ...card.fields, name: 'Langes Seil' } } })).body.rev,
    2,
  );
  assert.equal((await call('/api/karten/save', { id, rev: 1, card })).status, 409, 'an old state must not replace a newer one');
  const list = async () => (await call('/api/karten')).body;
  assert.deepEqual(
    (await list()).cards.map((c: any) => [c.id, c.rev, c.fields.name]),
    [[id, 2, 'Langes Seil']],
  );

  await call('/api/karten/gone', { id, gone: true });
  assert.equal((await list()).cards.length, 0);
  await call('/api/karten/gone', { id, gone: false });
  assert.equal((await list()).cards.length, 1);

  assert.deepEqual((await list()).size, SIZE);
  assert.equal((await call('/api/karten/size', { w: 10, h: 90 })).status, 400);
  await call('/api/karten/size', { w: 61.5, h: 88 });
  assert.deepEqual((await list()).size, { w: 61.5, h: 88 });

  assert.equal((await call('/api/karten/picture', Buffer.from('<svg/>'))).status, 400);
  assert.equal((await call('/api/karten/save', { card: { ...card, picture: 'a'.repeat(64) } })).status, 400);
  const picture = (await call('/api/karten/picture', PNG)).body.id;
  assert.equal((await call('/api/karten/save', { card: { ...card, picture } })).status, 200);

  assert.equal((await call('/api/karten/back', { pile: ' ', picture })).status, 400);
  assert.equal((await call('/api/karten/back', { pile: 'Seile', picture: 'a'.repeat(64) })).status, 400);
  await call('/api/karten/back', { pile: 'Seile', picture, view: { zoom: 2 } });
  assert.deepEqual((await list()).backs, { Seile: { picture, view: { zoom: 2, x: 0, y: 0 } } });
  await call('/api/karten/back', { pile: 'Seile', picture: null });
  assert.deepEqual((await list()).backs, {});

  const res = await fetch(`${base}/api/karten/picture?id=${picture}`, { headers: { cookie: cookie() } });
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), PNG);
});
