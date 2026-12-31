/** Pictures the DM shows on the big screen. Until then their names and addresses leave the server only for the DM. */
import { createHash, randomUUID } from 'node:crypto';
import type { Pic } from '../shared/quest.ts';
import type { Db } from './db.ts';

export const MAX_PIC = 10 * 1024 * 1024;
export const MAX_PICS = 40;
/** An adventure with its pictures, written down as base64. */
export const MAX_ADVENTURE = 32 * 1024 * 1024;

/** No SVG: it could bring a script along. */
export const typeOf = (b: Buffer): string | null => {
  if (b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (b.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
};
/** The name it is kept under; null if it is no picture. */
export function keepPicture(db: Db, data: Buffer): string | null {
  const type = typeOf(data);
  if (!type) return null;
  const file = createHash('sha256').update(data).digest('hex');
  db.addQuestPicture(file, type, data);
  return file;
}

type Raw = Record<string, unknown>;
const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** `bilder` of an adventure. In the database `daten` is replaced by `bild`, the name the picture is kept under. */
export function readPics(raw: unknown): Pic[] | string {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_PICS) return `bilder muss eine Liste mit höchstens ${MAX_PICS} Einträgen sein`;
  const all: Pic[] = [];
  for (const [i, p] of (raw as Raw[]).entries()) {
    const name = line(p?.name, 60);
    if (!name) return `bilder ${i + 1}: name fehlt`;
    const odd = Object.keys(p).find((k) => !['name', 'notiz', 'daten', 'bild'].includes(k));
    if (odd) return `bilder ${i + 1}: „${odd.slice(0, 30)}“ kenne ich nicht`;
    if (typeof p.daten !== 'string' && !/^[0-9a-f]{64}$/.test(String(p.bild))) return `bilder ${i + 1}: daten fehlt`;
    const note = line(p.notiz, 300);
    all.push({ id: 'b' + randomUUID().slice(0, 8), name, file: String(p.bild ?? ''), ...(note ? { note } : {}) });
  }
  return all;
}
/** Takes the pictures out of an adventure that was read without a complaint. A string says what is wrong. */
export function storePics(db: Db, raw: Raw): Raw | string {
  if (!Array.isArray(raw.bilder)) return raw;
  const bilder: Raw[] = [];
  for (const [i, { daten, ...p }] of (raw.bilder as Raw[]).entries()) {
    if (typeof daten === 'string') {
      const data = Buffer.from(daten.replace(/^data:[^,]{0,100},/, ''), 'base64');
      if (data.length > MAX_PIC) return `bilder ${i + 1}: größer als 10 MB`;
      p.bild = keepPicture(db, data);
      if (!p.bild) return `bilder ${i + 1}: daten ist kein PNG, JPEG oder WebP in Base64`;
    } else if (!db.questPicture(String(p.bild))) return `bilder ${i + 1}: Dieses Bild ist nicht auf dem Server`;
    bilder.push(p);
  }
  return { ...raw, bilder };
}
/** Without the ones that are there already. */
export const joinPics = (first: Pic[], more: Pic[]) =>
  [...first, ...more.filter((p) => !first.some((o) => o.file === p.file))].slice(0, MAX_PICS);
