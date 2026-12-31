/** What the page for the phone and the big screen of Blood Bowl share. */
import { type Bowl, type BowlOp, type BowlView, FACE, type Face, MARKS, type Man, type Prompt, type Side, TEAM, manOf, nameOf, onField, pitchOf, rerollsOf, spot, stat } from '../../shared/bowl.ts'; // prettier-ignore
import { coin, crest } from '../paint/bowl-trim.js';
import { MARK_SIGN, blockDie, die } from '../paint/bowl.js';

export type Act = (op: BowlOp) => void;
export type Look = 'hoch' | 'quer' | 'tvm';
export interface Shown {
  view: BowlView;
  b: Bowl;
  look: Look;
}
export const Html = ({ as: Tag = 'span', html, ...more }: { as?: 'span' | 'g' | 'i'; html: string; [key: string]: unknown }) => (
  <Tag {...more} dangerouslySetInnerHTML={{ __html: html }} />
);
export const Crest = ({ side }: { side: Side }) => <Html class="wappen" html={crest(side)} />;

export const marksOf = (m: Man) => [...(m.down ? [m.down] : []), ...m.marks];
const band = (mark: string, i: number) =>
  `<g transform="translate(50 ${103 - i * 24})"><rect x="-50" y="-13" width="100" height="25" rx="12" fill="${MARKS[mark]![1]}" stroke="#14100c" stroke-width="4"/>${MARK_SIGN[mark]}</g>`;
const COLOURS: Record<Side, [string, string]> = { b: ['#e2453f', '#6e1518'], n: ['#22b3b0', '#0b4c50'] };
/** A figure as a token, 100 by 100. `unsure`: a photo left doubts. */
export function token(m: Man, marks = false, unsure = false) {
  const [ring, ground] = COLOURS[m.side];
  return `<ellipse cx="50" cy="56" rx="47" ry="45" fill="#0007"/><circle cx="50" cy="50" r="46" fill="#14100c"/><circle cx="50" cy="50" r="42.5" fill="${ground}" stroke="${ring}" stroke-width="7"/>
<g${m.down ? ' transform="rotate(90 50 50)" opacity=".62"' : ''}><svg x="13" y="8" width="74" height="80" viewBox="0 -4 100 100"><use href="#k-${m.kind}"/></svg></g>
<g transform="translate(78 23)"><circle r="${unsure ? 26 : 21}" fill="${unsure ? '#ffd447' : '#fff6de'}" stroke="#14100c" stroke-width="4"/><text y="11" text-anchor="middle" font-family="Barlow Semi Condensed" font-weight="700" font-size="${m.no > 9 ? 29 : 33}" fill="#14100c">${m.no}${unsure ? '?' : ''}</text></g>
${marks ? marksOf(m).map(band).join('') : ''}`;
}
export const Token = ({ m, class: name = 'ge' }: { m: Man; class?: string }) => (
  <svg class={name} viewBox="0 0 100 100" aria-hidden="true" dangerouslySetInnerHTML={{ __html: token(m) }} />
);
export const Medal = ({ m }: { m: Man }) => (
  <div class="medaille">
    <Token m={m} />
  </div>
);
export const where = (m: Man) => (onField(m) ? spot(m) : { reserve: 'Reserve', ko: 'K. o.', out: m.fate || 'Verletzt', field: '' }[m.box]);

export const Values = ({ m }: { m: Man }) => (
  <div class="werte">
    {(['ma', 'st', 'ag', 'pa', 'av'] as const).map((k, i) => (
      <span key={k}>
        <small>{k.toUpperCase()}</small>
        <b>
          {stat(m, k)}
          {i > 1 && '+'}
        </b>
      </span>
    ))}
  </div>
);

export const phaseOf = (b: Bowl) =>
  ({
    toss: 'Vor dem Spiel',
    setup: `${b.half}. Hälfte, Aufstellung`,
    shift: `${b.half}. Hälfte, Anstoß`,
    charge: `${b.half}. Hälfte, Anstoß`,
    play: `${b.half}. Hälfte, Zug ${b.turn[b.on]}/${pitchOf(b).turns}`,
    over: 'Abpfiff',
  })[b.phase];
/** The score at the top; a tap on it changes it by hand. */
export function Board({ b, look, open }: { b: Bowl; look: Look; open?: () => void }) {
  const sides = ['b', 'n'] as const;
  const inner = (
    <>
      {sides.map((s) => (
        <span key={s} class={`name ${s}${b.on === s ? ' an' : ''}`} style={`grid-area:n${s}`}>
          {look === 'tvm' ? TEAM[s].name : TEAM[s].short}
        </span>
      ))}
      {sides.map((s) => {
        const n = rerollsOf(b, s);
        const holes = Math.max(n, b.most[s]);
        return (
          <span key={s} class={'seite ' + s} style={`grid-area:w${s}`}>
            <Crest side={s} />
            <span class="rr" aria-label={`Re-rolls: ${n}`}>
              <small>{holes > 3 ? `Re-rolls: ${n}` : 'Re-rolls'}</small>
              {holes <= 3 && (
                <span class="muenzen">
                  {Array.from({ length: holes }, (_, i) => (
                    <Html key={i} html={coin(i < n)} />
                  ))}
                </span>
              )}
            </span>
          </span>
        );
      })}
      <span class="stand">
        <span class="zahlen">
          <span class="zahl zb">{b.score.b}</span>
          <span class="zahl zn">{b.score.n}</span>
        </span>
        <small>{phaseOf(b)}</small>
      </span>
    </>
  );
  if (!open) return <header id="tafel">{inner}</header>;
  return (
    <button id="tafel" title="Spielstand ändern" onClick={open}>
      {inner}
    </button>
  );
}

const isFace = (v: number | Face): v is Face => typeof v === 'string';
const oneDie = (v: number | Face) => (isFace(v) ? blockDie(v, FACE[v]) : die(v));
/** The red tray with the dice of a prompt and what they mean. */
export function Tray({ b, ask, pick }: { b: Bowl; ask: Prompt; pick?: (v: string) => void }) {
  const [main, ...rest] = (ask.text ?? '').split('\n');
  const who = ask.who ? manOf(b, ask.who) : undefined;
  const faces = ask.faces && pick;
  const words = faces ? [...new Set(ask.dice as Face[])].map((f) => FACE[f]).join(' oder ') : '';
  return (
    <div class="wuerfel roll" key={ask.id}>
      {ask.dice?.map((v, i) =>
        faces ? (
          <button key={i} aria-label={`${FACE[v as Face]} nehmen`} onClick={() => pick(String(v))}>
            <Html html={oneDie(v)} />
          </button>
        ) : (
          <Html key={i} html={oneDie(v)} />
        ),
      )}
      {!ask.dice?.length && who && <Token m={who} />}
      <p>
        {words || main}
        {words && main && <small>{main}</small>}
        {rest.map((t, i) => (
          <small key={i}>{t}</small>
        ))}
      </p>
    </div>
  );
}
export const Title = ({ ask }: { ask: Prompt }) => (
  <div class={'titelb' + (ask.warn ? ' aus' : '') + (ask.title.length > 19 ? ' lang' : '')}>{ask.title}</div>
);

const PLACES: [Man['box'], string, string][] = [
  ['reserve', 'Reserve', 'bereit'],
  ['ko', 'K. o.', 'Wurf 8–9'],
  ['out', 'Verletzt', 'Wurf 10–12'],
];
const Track = ({ name, n, look }: { name: string; n: number; look: (i: number) => string }) => (
  <div class="spur">
    <span>{name}</span>
    {Array.from({ length: n }, (_, i) => (
      <i key={i} class={look(i + 1)}>
        {i + 1}
      </i>
    ))}
  </div>
);
export function Dugout({ b, side, tap, tv }: { b: Bowl; side: Side; tap?: (m: Man) => void; tv?: boolean }) {
  const { turns } = pitchOf(b);
  return (
    <div class="bank">
      <div class="titel">
        <Crest side={side} />
        <span class="slab">{tv ? TEAM[side].short : TEAM[side].name}</span>
      </div>
      <div
        class={`grube ${side}${b.stone ? ' stein' : ''}${b.men.some((m) => m.side === side && (m.box === 'ko' || m.box === 'out')) ? '' : ' voll'}`}
      >
        {PLACES.map(([box, name, text]) => (
          <div key={box}>
            <h4>
              {name}
              <small>{text}</small>
            </h4>
            {b.men
              .filter((m) => m.side === side && m.box === box)
              .map((m) =>
                tap ? (
                  <button key={m.id} aria-label={nameOf(m)} onClick={() => tap(m)}>
                    <Token m={m} class="" />
                  </button>
                ) : (
                  <Token key={m.id} m={m} class="" />
                ),
              )}
          </div>
        ))}
      </div>
      <Track name="Zug" n={turns} look={(i) => (i === b.turn[side] ? 'an' : '')} />
      <Track name="Re-rolls" n={turns} look={(i) => (i === rerollsOf(b, side) ? 'an' : i > b.most[side] + b.extra[side] ? 'leer' : '')} />
    </div>
  );
}
