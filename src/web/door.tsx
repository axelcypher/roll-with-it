/** The way into a board game for somebody who is not signed in yet. Every page dresses it in its own look. */
import { useEffect, useState } from 'preact/hooks';
import { BOARD_NAMES, type Board } from '../shared/doors.ts';
import { api, sayError } from './common.ts';

export function Door({ game, done, warn, open }: { game: Board; done: () => void; warn: string; open: string }) {
  const fromLink = new URLSearchParams(location.search).get('code') ?? '';
  const [code, setCode] = useState(fromLink);
  const [error, setError] = useState('');
  const send = async () => {
    setError('');
    try {
      await api(`/api/${game}/join`, { code });
      if (fromLink) history.replaceState(null, '', location.pathname);
      done();
    } catch (e) {
      setError(sayError(e));
    }
  };
  useEffect(() => {
    if (fromLink) void send();
  }, []);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <label>
        Beitrittscode für {BOARD_NAMES[game]}
        <input
          value={code}
          onInput={(e) => setCode(e.currentTarget.value)}
          autocomplete="off"
          autocapitalize="characters"
          maxLength={12}
          required
        />
      </label>
      {error && (
        <p class={warn} role="alert">
          {error}
        </p>
      )}
      <button class={open}>Öffnen</button>
    </form>
  );
}
