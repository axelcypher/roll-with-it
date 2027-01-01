/** Pictures for the big screen: the DM puts them in, shows one with a tap and takes it off again. */
import { useState } from 'preact/hooks';
import type { QuestView } from '../shared/quest.ts';
import { QUEST_API, api, sayError, shrink } from './common.ts';
import type { Act } from './quest-parts.tsx';
import { Mark } from './quest-words.tsx';
import './quest-pics.css';

const SIDE = 2560;
const srcOf = (id: string) => `${QUEST_API}/bild?id=${id}`;

/** On the big screen, over the board. The heroes beside it stay in sight. */
export const BigPicture = ({ q }: { q: QuestView }) =>
  q.shown && (
    <div class="grossbild">
      <img key={q.shown.key} src={`${QUEST_API}/bild?key=${q.shown.key}`} alt="Bild vom DM" />
    </div>
  );

/** On the page of the DM, always in sight: which one is on the big screen, and one tap to change that. */
export const PicBar = ({ q, act }: { q: QuestView; act: Act }) =>
  q.pics.length ? (
    <section class="bilder" aria-label="Bilder für den Fernseher">
      {q.pics.map((p) => {
        const on = q.shown?.id === p.id;
        return (
          <button
            key={p.id}
            aria-pressed={on}
            aria-label={`${p.name}: ${on ? 'vom Fernseher nehmen' : 'auf dem Fernseher zeigen'}`}
            onClick={() => act({ type: 'picshow', id: on ? '' : p.id })}
          >
            <img src={srcOf(p.id)} loading="lazy" alt="" />
            <span>
              {p.name}
              <small>{on ? <Mark to="alle">Auf dem Fernseher, tippen blendet aus</Mark> : 'Auf dem Fernseher zeigen'}</small>
            </span>
          </button>
        );
      })}
    </section>
  ) : null;

/** In the settings: put pictures in and take them out. */
export function PicList({ q, act }: { q: QuestView; act: Act }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const put = async (files: File[]) => {
    setBusy(true);
    setError('');
    for (const file of files)
      try {
        const small = file.size < 4 * 1024 * 1024 && /^image\/(png|jpeg|webp)$/.test(file.type);
        const name = encodeURIComponent(file.name.replace(/\.[^.]*$/, ''));
        await api(`${QUEST_API}/bild?name=${name}`, undefined, {
          method: 'POST',
          body: small ? file : await shrink(file, SIDE),
          signal: AbortSignal.timeout(60_000),
        });
      } catch (e) {
        setError(`${file.name}: ${sayError(e)}`);
      }
    setBusy(false);
  };
  return (
    <>
      <h2>Bilder für den Fernseher</h2>
      <p class="still">
        Nur du siehst sie, bis du eins zeigst. Dann liegt es groß auf dem Fernseher, die Handys der Spieler bleiben beim Spiel.
      </p>
      <PicBar q={q} act={act} />
      {q.pics.map((p) => (
        <div class="stand" key={p.id}>
          <div>
            {p.name}
            {p.note && (
              <small>
                {' '}
                <Mark to="gm">{p.note}</Mark>
              </small>
            )}
          </div>
          <button
            class="link"
            onClick={() => confirm(`„${p.name}“ entfernen? Mit Rückgängig holst du es zurück.`) && act({ type: 'picdrop', id: p.id })}
          >
            Entfernen
          </button>
        </div>
      ))}
      <label class="link hochladen">
        {busy ? 'Wird hochgeladen …' : 'Bilder hochladen'}
        <input
          type="file"
          accept="image/*"
          multiple
          disabled={busy}
          onChange={(e) => {
            const files = [...(e.currentTarget.files ?? [])];
            e.currentTarget.value = '';
            void put(files);
          }}
        />
      </label>
      {error && <p class="warn">{error}</p>}
    </>
  );
}
