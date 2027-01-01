# Roll with It

Live help for game masters. A player says something absurd, you type it (or let the microphone write it down), and the
page tells you at once what to ask back, what to roll and against which number. Tap the number on the die and read the
scene aloud. The interface is German.

- **Works without AI.** Every outcome has a ready text. Helpers only add a second version that you can switch to; the
  text on the screen never changes by itself, and nothing ever waits. If a helper is done before the die is entered, its
  text comes first and the ready one is one tap away.
- **Players join with a code** and get their sheet, their hit points and dice on the phone. They never see the game
  master page: it has its own code, and all secrets stay on the server.
- **Microphone as an option.** It listens only while it is switched on. The speech is recognised on your own server and
  the sound is dropped right away.
- **House rules:** up to 4 below the target works with a catch; the same trick again is 5 harder.

## Run it

```bash
docker run -d --restart unless-stopped -p 8080:8080 -v roll-with-it:/data ghcr.io/axelcypher/roll-with-it:v0.6.0
```

Open `/leitung`, enter the setup code from the log (`docker logs`) and choose your game master code. The same setup code resets it later. Players
open `/`. Browsers allow the microphone only over https (or on localhost), so put a proxy with a certificate in front.

| Variable               | Meaning                                                                                                                                                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SETUP_CODE`           | at least 8 letters or digits, allows to set the game master code; without it one is generated once and written to the log until the game master code is set                                                     |
| `API_KEY`              | key of the MCP endpoint `/mcp`, at least 20 characters; empty switches it off                                                                                                                                   |
| `PUBLIC_URL`           | address for the QR code and the link to join                                                                                                                                                                    |
| `TRUST_PROXY`          | `1` behind a reverse proxy, so that wrong codes are counted per visitor. The port must then be reachable through the proxy only                                                                                 |
| `DATABASE_PATH`        | SQLite file, default `/data/table.db` in the image                                                                                                                                                              |
| `SPEECH_MODEL_DIR`     | directory for the speech model (490 MB, fetched once); empty hides the microphone                                                                                                                               |
| `SPEECH_THREADS`       | processor threads for the speech recognition, default 4                                                                                                                                                         |
| `HEROQUEST_FIGURES`    | directory with photos of your figures for HeroQuest, names written below them; up to four JPEGs go to the AI with every photo of the board, up to four named `dinge….jpg` when it looks for doors and furniture |
| `EVENT_HELPER_NAME`    | how the helper behind the MCP event is called at the table                                                                                                                                                      |
| `PAID_ANTHROPIC_KEY`   | key of the Claude API, which can then be chosen as the last way out                                                                                                                                             |
| `PAID_OPENAI_KEY`      | key of the OpenAI API, which can then be chosen as the last way out                                                                                                                                             |
| `PAID_LIMIT`           | the most both may cost together per evening (noon to noon UTC) in dollars, default 5                                                                                                                            |
| `PAID_MEMORY`          | `1`: a paid API also gets what happened before on this evening, which makes every question dearer                                                                                                               |
| `PAID_ANTHROPIC_MODEL` | `claude-opus-5-6` (default) or `claude-sonnet-5-6`                                                                                                                                                              |
| `PAID_OPENAI_MODEL`    | `gpt-6.3-astra` (default, no other one is accepted)                                                                                                                                                             |
| `GUEST_URL`            | address under which friends reach HeroQuest online from outside, with https; empty = nobody does                                                                                                                |
| `GUEST_PORT`           | port of the listener for them, 8081                                                                                                                                                                             |
| `OIDC_ISSUER`          | issuer of an OpenID Connect provider, for example `https://auth.example.org/application/o/roll-with-it/`; switches on the sign-in with an account. Needs `PUBLIC_URL` with https                                |
| `OIDC_CLIENT_ID`       | client at this provider, callback `PUBLIC_URL/api/lead/oidc/callback`                                                                                                                                           |
| `OIDC_CLIENT_SECRET`   | its secret; empty for a public client                                                                                                                                                                           |
| `OIDC_ALLOWED`         | accounts that may sign in, separated by commas: user name, confirmed email or, best because it never changes, `sub:…`; `*` for all. Must be set                                                                 |
| `OIDC_OPERATOR`        | the one account, written like in `OIDC_ALLOWED`, that may use the helpers, the MCP endpoint and the paid APIs of the installation in all of its games                                                           |
| `OIDC_LABEL`           | how the button names the provider: "Mit … anmelden"                                                                                                                                                             |
| `CLIENT_HEADER`        | header in which a gateway names the calling client, default `x-mcp-agent`                                                                                                                                       |

`SETUP_CODE`, `API_KEY`, the `PAID_…_KEY`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_ALLOWED` and `OIDC_OPERATOR` can also come from a file:
`SETUP_CODE_FILE` and so on.

With an account no setup code is needed, not even on a new installation. The codes go on working beside it, also when the
provider is down. A sign-in with an account lasts seven days and ends at the next start when the `OIDC_…` settings have
changed.

## Several games

Everybody who may sign in with an account can have up to ten games and sees only these (a server holds 100). Each one has its own adventure,
notes, join code and helpers and lies in a database file of its own, below `games/` beside `DATABASE_PATH`. Keep that
folder in the backup too. Players need no account, their join code leads into the right game. "Tisch einrichten",
"Andere Spiele" goes from one to another, and one browser leads one game at a time.

The first game is the one of the installation. It has the game master code, the MCP endpoint with `API_KEY`, its event and
the paid APIs. Other games run with the prepared texts, or with the helper that their game master connects on an own
computer.

**With `OIDC_OPERATOR`** the first game belongs to this account as soon as it signs in, without any code, and all of its games
use the helpers, the MCP endpoint and the paid APIs with one common limit. Helpers are in one game at a time: they come
along when the operator opens another game, unless a game master page of the game they are in is still open somewhere.
"Tisch einrichten" says where they are and brings them over. A computer that was connected by somebody who only signed in
with the game master code stays in the first game, and so does a helper from before 0.6.0 until its computer is connected again.
Games of other accounts never get any of this. The operator signs in once after the setting was made or changed.

Nothing goes along from one game to the other: every request belongs to one game, an answer that comes after the change is
dropped, and the helper starts a new conversation. `notiere` and `lade_abenteuer` need the mark `abend` of the evening they are
meant for.

**Without it** the first game belongs to the first account that signs in, so with `OIDC_ALLOWED=*` sign in yourself before you
share the address; if it already has a game master code, to the first one that also enters this code. The installation's
helpers stay with this game alone.

"Tisch einrichten", "Leitungscode ändern" signs out who came in with the old code, and in the game of an account also the
computers they connected (and helpers from before 0.6.0); the rest stays as it is.
Setting it anew with the setup code signs everybody out of the first game and lets go of its account.

## A door for every game

Dungeons & Dragons, HeroQuest, Kill Team and Blood Bowl each have their own join code and their own page of the game master:
`/leitung`, `/heroquest/leitung`, `/killteam/leitung` and `/bloodbowl/leitung`. There you find the QR code of that game, make a new join
code (which signs out the players of that game only), connect a computer where the game can use one, and sign out. A join code opens
nothing but its own game; the cards at `/karten` belong to HeroQuest.

The game master code or the account that owns the app leads every game. On the page of a board game you can also set a code that
leads only this game, for somebody else; it can not connect a computer, because a helper also reads the secrets of the role-playing game.

Until 0.26 one code opened everything. That code, and whoever joined with it, goes on opening each board game until you make a
new join code there. The code is in `src/server/doors.ts` and `src/web/host.tsx`.

## Helpers

**On a computer:** "Tisch einrichten", "Rechner verbinden" shows one command for Windows, macOS and Linux. The helper keeps Claude Code warm and
falls back to Codex. It uses the sign-in of these programs, never an API key, and gives them no tools and no files.
`node helfer.mjs --probe` measures how fast they answer.

Where Claude Code or Codex on that computer can reach `/mcp`, one sentence is enough: "Verbinde diesen Rechner mit
Roll with It." The tool `verbinde_laptop` hands over the command with a fresh code, and the helper goes on in the background
(`--stopp` ends it). A helper that is already connected is left alone. If a session that has just started does not know the
tool yet, its MCP servers are still connecting: wait a moment and say the sentence again.

**Over MCP:** `/mcp` offers `antworte`, `lies_tisch`, `warte_auf_anfrage` and more, and the event `tisch.anfrage` for
clients that can receive one. A helper on the computer is asked first; after 20 seconds of silence the event goes out.

**Paid, as the last way out:** with a `PAID_…_KEY` the game master can choose a paid API under "Tisch einrichten". At
first none is chosen. It is asked when nobody else answered or nobody else is connected, 35 seconds after the question
at the latest, and never replaced by the other one. The highest possible price of a call is booked before it starts and
corrected afterwards, so an evening never costs more than `PAID_LIMIT`. At the limit, with an empty credit or on any
error the table simply goes on without it.

## What the helpers remember

Everything that happens is written down in the database of its game: plans, numbers, outcomes with every word that was
read aloud, scenes, notes, and the talk of a rehearsal. A helper gets the whole evening with every question, the newest in
full and older things shorter, in at most 12,000 characters, and in a rehearsal also what was said in the chat; the event carries only the end of it, `lies_tisch` shows all.
A paid API gets it only with `PAID_MEMORY=1`. "Von vorn", another adventure, another game and a rehearsal each have a
history of their own, and what is taken back with "Rückgängig" is no longer told.

## Practise with models as players

`/uebung` is a chat room for a second screen. Models from the subscriptions on a connected computer (Claude Code and
Codex, never an API key) play the heroes: they talk without being asked, interrupt each other, try absurd things and
roll in the player app when it asks them. They get exactly what a phone shows and what was said in the chat, from the
first message on: the newest 40 to 80 messages word for word, everything before as notes that Haiku takes in between. The game
master types, speaks into the microphone or sends the text of the other page.

The real evening is put aside at the start and comes back unchanged at the end. Three brakes protect the subscriptions:
at most 300 answers per hour (everybody talks less when half of them are used) and 600 (Claude) or 250 (Codex) per day, silence after 8 minutes without the game master,
and nobody says anything while the page is closed. The paid API is never asked during a rehearsal.

## HeroQuest

`/heroquest` is a page of its own for the board game, made for the phone and independent of the table above. Everybody who
joined it shares one board: body points, figures on the printed board, open doors
and blocked squares. Both sides of the board are there, the front and the caves on its back: choose one for the game or for an
adventure (`brett`). When a photo shows the other side, nothing changes and the page offers to switch and read it again. Either you move the monsters yourselves and take a photo before and after each round, or Claude or
Codex does it through the helper on your computer. The app works out which squares a monster may reach and replaces
moves that break the rules; without a helper simple rules move the monsters. With a photo the helper first reads where the
figures stand; it also does that when you move the monsters yourselves. A second look then finds doors, furniture, chests,
traps and rubble: doors snap to the nearest wall, unsure finds carry a question mark until somebody confirms, moves or removes them,
nothing disappears because a photo misses it, and what you took away by hand stays away. A game can be saved and loaded again, and is
saved by itself before another one replaces it. Photos stay in the database of the server. Over MCP the same goes with `heroquest_lies` and
`heroquest_antworte`.

Everybody takes back their own last step, ticks off the moves of the monsters, sees whose turn it is and keeps states, spells,
gold and gear of their hero, which stay for the next quest. A plan can be read aloud with the voice of the device.
`/heroquest?tv` is a view for a big screen, only to look at.

Everybody, the DM too, can point at a square: one tap on the button with the pin at the board, one on the square, and all pages and the
big screen show a turquoise mark with the name of whoever pointed for six seconds. Nothing in the game changes and nothing is kept. If
the DM points at a square that is still covered, only the DM sees the mark.

Everybody can roll the dice of the game on their own phone: white ones for a fight, red ones for the way. The server rolls, and
all pages and the big screen show it. Pick who attacks whom, and the page suggests the dice, counts skulls against shields, takes
the body points and writes it down; one tap takes it back. Real dice and values by hand still work.

New monsters start with the values of the rules in use: `Original` as printed, `Fünf Helden` for five players, or a set of your
own, copied and changed on the page. Changing the rules shows what differs first, can be taken back, and leaves monsters on the
board alone. The built-in sets are in `src/shared/quest-rules.ts`.

Heroes of the official expansions can join, and every hero shows what they can do, for the player and for the DM; what is used up
is ticked off and comes back with the next quest. Values, abilities in our own words, sources and what is not certain are in
`src/shared/quest-heroes.ts`. A hero can sit out, also for whole quests, and comes back with everything they had. The page only reminds you: it rolls and counts nothing because of an ability.

Monsters of other boxes and people who fight for gold are in `src/shared/quest-monsters.ts`. The page and the helpers know how to
shoot, to attack across a corner and to attack twice; every other ability is only shown as a note.

One person can be the DM, with a code of their own that has nothing to do with the game master above. The DM covers the board,
uncovers rooms and corridors, prepares monsters, doors, furniture, traps and notes, changes everything while you play and sees
what happened. Their page shows the board, every figure and the buttons at once: tap a heart to take a point away, drag a figure to
move it or onto an enemy to attack, tap a square, a wall or a thing to change it, pull at a corner to resize furniture, and step
through the turn of the monsters with one button. Undo replaces questions. What is rarely needed is under "Mehr". The drawings
around it come from `scripts/trim.py`. The server sends covered things to nobody else: not to players, not to a helper. The one exception is
`heroquest_verlauf` over MCP: for looking at a game afterwards it gives every step with its time, round and changed values, secrets included, and
needs the `API_KEY` like every tool there. An adventure
comes in as JSON on the page of the DM or with `heroquest_abenteuer` over MCP. No quest is part of this repository.

A monster whose values are not the usual ones gets a ring of gold on the page of the DM, and a crown as a boss: with three or more
points above the usual ones in body, attack and defence together. Under "Werte" the DM can choose otherwise. Players and the big screen see the ring too, until the DM hides it under "Mehr".

An adventure can bring texts to read aloud, events and displays of its own. A display (`anzeigen`) counts something, with every round
or by hand, such as strokes of a bell; the DM decides who sees it. An event (`ereignisse`) comes at a round, at a value of a display,
when a room is uncovered, a door opens, a hero stands on a square, a monster falls, or only when the DM wants it. The page says when
one is due and what comes next. Nothing happens by itself: the DM reads the text, changes how many monsters come, lets it happen or
passes it over, and one step back undoes all of it. An event can repeat, bring more monsters every time up to a limit, change values,
doors and squares, and move a display. A thing on the board can belong to a display (`anzeige`): taking it away, opening the chest or
setting off the trap counts there. Open chests and traps that went off look like it for everybody. `gegenstaende` are things to hand
out: the DM taps one and then the hero who gets it, and everybody sees it for a moment on phone and television. An event can show such
a moment as well (`zeigen`). Heroes can carry and use things in every game, with or without an adventure. Texts and events can be
fetched into a game that is under way. The fields are described at `heroquest_abenteuer` in `src/server/mcp.ts`. `raeume` holds texts for a room or a
stretch of corridor: when it is uncovered, for searching for traps, secret doors and treasure, each with and without a find, and for
special things such as a well. With "Umsehen" the DM picks what somebody looks for and what comes to light, and uncovers all of it with
one tap. An adventure without such texts gets general ones.

The DM can show pictures on the big screen (`/heroquest?tv`), such as a riddle: put them in under "Mehr", "Abenteuer", or let the
adventure bring them (`bilder`, each with `name`, `notiz` for the DM and `daten`, a PNG, JPEG or WebP in Base64). One tap shows a picture
over the board, another takes it off. Before that neither its name nor its address leaves the server for anybody else, and the address
works only as long as the picture is shown. Pictures put in by hand stay for the next adventure until the DM takes them out.

On the page of the DM every text says whom it is for, by colour, sign and word: to be read aloud (`text`, `aufdecken`, `fund`, `leer`;
players only hear it), for the DM only (`hinweis`, `notiz`), or seen by everybody (`zeigen`, a public display, the `text` of a thing somebody
carries). So a text to read aloud holds only what is said word for word, and rules, secrets and directions go into `hinweis` or `notiz`.

Every adventure in the list of the DM shows how long it may take: `dauer` in minutes from the adventure, else a guess from its monsters and rooms,
and the DM's own number wins over both. Behind "Verwalten" the DM renames an adventure or takes it off the list; what is deleted can be fetched back,
and a game under way holds a copy of its own.

A small example:

```json
{
  "name": "Probe",
  "anzeigen": [{ "id": "flut", "name": "Wasserstand", "zeichen": "uhr", "von": 8, "je_runde": 1, "alle": true }],
  "ereignisse": [
    { "id": "auftrag", "name": "Auftrag", "wann": { "start": true }, "text": "Das Wasser steigt." },
    {
      "id": "welle",
      "name": "Die Welle",
      "wann": { "anzeige": "flut", "ab": 4 },
      "jede": 2,
      "monster": [{ "art": "Zombie", "felder": ["A5", "A9"], "anzahl": 1, "mehr": 1, "hoechstens": 4 }]
    }
  ]
}
```

A camera above the board can send its pictures itself: create a key under "Mehr" and send the JPEG as the body of
`POST /api/heroquest/cam` with `Authorization: Bearer <key>`. With `?wann=zwischendurch`, `vorher`, `nachher` (ends the round) or `zug` it is used at once,
otherwise it waits for the button on the phone.

### HeroQuest online

`/heroquest/online` is a second board for people who talk over Discord or the like and have no real board in front of them. It keeps a
game of its own in `online.db`, beside `DATABASE_PATH`, so the board in the room and the one online never touch. Adventures, pictures,
rule sets of your own and the code of the DM are the same for both.

Everybody takes a hero and gives a name; only that person, and the DM, moves it. Turns are kept: the heroes in order, then the monsters. In a
turn the player rolls the red dice, walks, opens doors and has one action, which is an attack, a search, a spell or disarming a trap.
Whoever has walked and then acts has finished walking. Players roll their own defence, nothing is ever rolled for them. What the page
cannot decide, like the effect of a spell or what a treasure is, goes to the DM as a short line to tick off.

The DM can change all of it at any time: whose turn it is, the order for this round or for all, an extra turn, action or square,
skipping somebody, a pause, or no order at all. The DM also plays the monsters, by hand or from a suggestion of the simple rules.
Photos, the camera and the helpers belong to the board in the room.

The cards made at `/karten` are played here, and only here. Treasure lies in a pile: whoever searches a room for treasure draws the
next card, once per hero and room, after what the adventure has hidden there. New cards join the pile when it is shuffled. While the DM keeps the shop open, players buy equipment for
the price on the card. Weapons and armour change the dice while they are worn. The DM hands out artifacts and piles of spells.
For every card the DM says once what it does (gold, damage, a potion, a weapon and so on); the app proposes that from the words on the
card, and until the DM has agreed a card is only read out. Nobody is sent what lies in the pile, and a player only gets the cards that
lie open. What the cards do is kept in `online.db` (`heroquest_card_rules`); the words and pictures stay with the cards.

#### Friends from outside

With `GUEST_URL` set, a second listener on `GUEST_PORT` serves the page of the players and nothing else: no page of the DM, no editor of
cards, no helpers, no other game. Point the public address at this port only, never at 8080, with TLS in front and the `Host` header
left as it is. The live view is a stream that must not be buffered.

- The DM opens the evening (Zugfolge, "Freunde von außen"). It closes by itself after twelve hours; until then and afterwards there is
  only a page that says so.
- Every friend gets a link for one hero. Whoever has the link plays this hero and no other; the DM can end every link by itself, and a new
  one for the same hero ends the old one.
- The secret in the link has 256 bits and comes after the `#`, so it is in no log of a server. It is shown once; only its hash is kept. The
  browser then holds it in a cookie that no script can read.
- Nothing counts addresses, because behind a proxy all friends may have the same one.

### Cards of your own

`/karten` makes cards in the look of the game, for the same people as the board: heroes with front and
back, monsters, equipment, spells, artifacts, treasure and an overview of rules.
The frames are drawn for this app; nothing of the original is part of it. The page gives you a request to copy into an image
generator, takes the picture (PNG, JPEG or WebP, also with a transparent background) and saves while you type. "PDF erstellen"
puts the cards on A4 at 600 dpi with marks to cut along; the backs come on the page after them, turned over the long side.
The size of a card is a setting on the page and starts at 63 × 88 mm: measure one of yours before you print.

Cards of one pile (`fields.back`, for example "Feuerzauber") share the picture on their back, so that nobody can tell them
apart; it is kept per pile in the setting `card_backs`.

A card is `{ kind, fields, picture, view }`, and `picture` is the SHA-256 of its file. So cards and pictures can go to another
server together, for example beside an adventure. A card that was removed stays in the database. A new kind of card is an entry
in `src/shared/cards.ts` and a painter in `src/web/card-art.ts`.

## Kill Team

`/killteam` is a page of its own for the Tomb World: a team of five Deathwatch against the tomb, mission "Recover Transponder" on
map 3. Everybody who joined it shares one game. The app places the Necrons, moves them by
the fixed list of the mission pack, measures ways in inches, works out sight and cover, rolls on the server and keeps wounds, orders,
threat and reinforcements. Real dice work as well: tap a die until it shows the number on the table. `/killteam?tv` is the view for a
big screen.

Every step is kept (`kill_step` in the database): any of them can be taken back, and older games can be opened again. Weapons that hit
an area, shock and stun are only mentioned; set those wounds by hand. Under "Mehr" figures and doors can be put right when the table
shows something else. The rules are in `src/shared/kill/`, where numbers stand and everything else is in our own words; figures and board
are drawn for this app.

## Blood Bowl

`/bloodbowl` keeps a match beside the real pitch: Barons (knights) against Nightmares (undead), as Sevens on 20 by 11 or as the big game
on 26 by 15. Either side can be played by a person or by the app, and everybody shares one match. The app knows where everybody may go
and what it takes, rolls on the server and keeps turns, re-rolls, weather, kick-off events, injuries and the score. With real dice it
asks for every roll instead, and "App würfelt" is the way out. `/bloodbowl?tv` is the view for a big screen.

A step is a list of rolls and answers on top of the last quiet state (`bowl_step` in the database), so taking back goes to the last thing
somebody entered, and a restart goes on in the middle of a block. Everything can be put right by hand, or with a photo that a helper on a
computer reads, the same way as for HeroQuest; that has not been tried with real photos yet. Ranges are computed from square to square, at
the table the ruler decides. Values come from fan pages; the repository has numbers only, no rule texts, and everything is drawn for this app.

## The adventure

A small adventure to practise is built in. Your own one is a JSON file: save the current one under "Tisch einrichten"
as a pattern, change it and load it again. Mistakes are named with the field. Loading starts the evening from the
beginning; the last adventures are kept in the database.

## Development

Node 22.18 or newer. `npm ci`, `npm run check` (types, tests, build), `npm start`. `npm run dev` serves the pages with
the API of a server on port 8080. State lives in one SQLite file, the rules in `src/shared` run on both sides.
A new version in `package.json` on `main` creates the release and the image.

Speech recognition: [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) with NVIDIA Parakeet TDT 0.6b v3 (CC-BY-4.0).
Fonts: Fraunces and Figtree (OFL).
