# Nytårsquiz 2026 · Kunstige Kurt

An interactive New Year's Eve quiz for **3 parents vs 4 kids (7–11)**, in Danish, hosted by
*Kunstige Kurt*, an AI robot. It starts out as a boring grey 2023-style slideshow. Kurt then
takes over and installs "updates": colour, then motion and music, then a third dimension,
then games. By the end it is a full 3D world with fireworks, a gold trophy and a
countdown to midnight.

Everything is made in code: the music, the sound effects, the 3D models and the fireworks.
No images or sound files are needed. AI voice and pictures are an optional extra (see below).

## Run it

```bash
npm install
```

```bash
npm run dev
```

Open the address it prints (for example http://localhost:5173) in **Chrome**, on the computer
that is connected to the TV. Press **Space** on the start screen. That goes full screen and
turns the sound on (browsers only allow sound after a key press).

Progress and points are saved in the browser. Reloading continues where you were. On the start
screen, **N** starts from scratch.

Want to host from your phone instead of the keyboard? See [Phone remote](#phone-remote) below.

### Or try it online (GitHub Pages)

Every push is built and published to **https://lasseastrup.github.io/new-years-quiz/** by
`.github/workflows/pages.yml`. This needs a one-time setup: in the repository, go to
**Settings → Pages → Build and deployment** and set **Source** to **GitHub Actions**. After that,
re-run the workflow from the **Actions** tab (or push again).

The repository is public, so the site is too. Anything you put in `config.ts`, like the
players' names, will be visible to anyone with the link.

## The show (`src/running-order.ts`)

| Act | What happens |
| --- | --- |
| 0 | *Det kedelige diasshow*: grey 2023 slides. Kurt glitches in and takes over. Update 1: colour. |
| 1 | Meet the teams and pair the controllers. Kurt's fair-play rules. |
| 2 | **Round 1: Spillepladen**, a Jeopardy board in 2D (5 categories × 100–400 points: *Sandt eller AI-sludder?*, *Emoji-gåden*, *Dyr*, *Verden rundt*, *Film og spil*). It starts as a grey 2023 slide and upgrades itself with every field played. Update 3: the third dimension. |
| 3 | The slide shatters into a 3D world and Kurt gets a body. Update 4: games. |
| 4 | **Round 2: Kube-pladen**, a 6×3 board of 3D cubes (600, 800 and 1000 points: 18 games). Every field is a 3D game where the two teams play against each other, and the winner gets the field's points. The six columns are *Skattejagt*, *Racerløbet*, *Kastekampen*, *Farvekampen*, *Lynduellen* and *Keglekampen*, and each field in a column happens in its own world. After every game the KAOS-PAKKEN puts a new prop around the board, and when the round is over, everyone counts down and the giant rocket behind the board takes off. |
| 5 | **Finalerunden**, where everyone plays. First **Kurts opgraderings-butik**: both teams spend their points on upgrades at the same time. Then **Bumperbold**: two bumper cars on mirror ice push a giant "2026" ball into the other team's goal. Four rounds of 40 seconds (one for each member of the bigger team), and the controller is passed after every round, so everyone plays. |
| 6 | **Kåringen** (the scores rain down as blocks and a trophy lands on the winner). **Rulletekster** (credits). **Nedtælling til midnat** (a real-time countdown with a clock tower, bells and "2027" in fireworks). |

### Kube-pladen (round 2)

| | 600 | 800 | 1000 |
| --- | --- | --- | --- |
| Skattejagt | Stuen | Skoven | Månen |
| Racerløbet | Slikland | Havet | Skoven |
| Kastekampen | Stuen | Havet | Skoven |
| Farvekampen | Havet | Slikland | Månen |
| Lynduellen | Stuen | Havet | Månen |
| Keglekampen | Slikland | Skoven | Månen |

Every game works in all five worlds (Stuen, Slikland, Skoven, Havet and Månen). To swap one,
change its `game(…)` in `BOARD2` in `src/content/questions.ts`.

**KAOS-PAKKEN.** After each game the camera flies off to meet a new prop, and Kurt says what it is:
⛄ a giant snowman, 🎄 a New Year's tree, 🐧 penguins doing the conga, 🎁 a mountain of presents,
🎈 a hot-air balloon, 🌕 a giant moon, 🎡 a Ferris wheel, 🚂 a train round the tree, 🍾 a bottle of
children's bubbly (mind the cork), 💎 crystal cubes, 🐋 space whales, 🎠 a carousel, 🕛 a clock tower
that shows the real time, 🛸 a UFO, 🐉 a dragon chasing the moon, 🪐 planets, 🤖 a giant hologram
of Kurt and 🚀 the giant rocket. They are props, not light shows, so the board stays easy to read
as it fills up. Their names and Kurt's jokes are in `src/content/upgrades.ts`.

### Finalerunden in detail

**The shop.** Each team has 3 slots. Buying takes the points off the score straight away, and B gives
them back. Y (or START) means "done". The shop closes when both teams are done.

| Upgrade | Price | Does |
| --- | --- | --- |
| 🚀 Turbo | 1.000 | 25 % faster car, quicker dash |
| 🐘 Kæmpe-bil | 1.000 | A huge, heavy car |
| 💥 Kanonskud | 750 | A dash into the ball shoots it twice as hard |
| ❄️ Frysestråle | 750 | X freezes the other car for 3 seconds (once per round) |
| ⛄ Snemand | 500 | A snowman guards your goal |
| 🤖 Mini-Kurt på mål | 1.500 | A small robot keeper |
| 🥅 Kæmpe-mål | 1.500 | The other team's goal gets much wider |
| 🎩 Guldhat | 100 | Does nothing. Looks great. |

**Bumperbold.** Steer with the left stick. A, B, RB or RT is a dash. There is no parking in front of
your own goal: a car that stays in its own half-circle for more than a second blinks red and then
gets towed out, spinning. Each goal is worth 500 points, and the team with the most goals gets 2.000 bonus points. If it is level after four rounds, a
30-second *gyldent mål* round follows, where the first goal wins. If nobody scores, the bonus is split.
Lengths, points and the mirror ice are set under `finale` in `config.ts` (turn `mirrorIce` off on a slow computer).

### Racerløbet and Skattejagt in detail

Both are played on one TV with the screen split in two: the kids on the left, the parents on the
right. Each of the five fields in a column happens in a different world.

**Racerløbet** (a go-kart race, 3 laps). The kart drives by itself: steer with the left stick, hold B
to brake, and hold B in a turn to drift and charge a mini-turbo. Boost pads and ramps are on the
track. Driving through a present gives an item; A (or X, RB, RT) uses it:

| Item | Does |
| --- | --- |
| 🚀 Turbo / Tredobbelt turbo | A burst of speed (three of them) |
| 🎉 Konfettibombe | Drops a confetti mine behind you |
| 🍾 Champagneprop | Flies after the kart in front and spins it out |
| ⭐ Stjerneskud | A few seconds of top speed, and nothing can stop you |

The team that is behind gets better presents. The first team over the line after the last lap wins.
After 4 minutes the team in front wins.

**Skattejagt** (a treasure hunt, first person). Walk with the left stick: up goes forward, left and
right turn (the right stick turns too). A or B jumps (very high on the Moon). Seven treasure chests
are hidden behind the scenery. Walk into one to open it. The first team to find four wins. After
2½ minutes, the team with the most chests wins. Each team has a hot/cold meter at the bottom of its
screen. The kids also get a compass that points to the nearest chest; the parents' compass is
"broken". If nobody finds anything for 25 seconds, Kurt points out a chest with a beam of light,
the one nearest the team that is behind.

### Kastekampen, Farvekampen, Lynduellen and Keglekampen in detail

These four are played on one shared screen, without the split: the kids on the left, the parents
on the right.

**Kastekampen** (a throwing fight). Each team has its own half of the court. Run with the left
stick, and press any button (A, B, X, Y or a shoulder button) to throw. The throw aims by itself.
Hide behind the cover. The first team to hit the other player 7 times wins. After a minute, the team
with the most hits wins. If it is level, the next hit wins, and if nobody hits in 20 seconds, the
teams share the points.

| World | Twist |
| --- | --- |
| Stuen | Pillow fight: big, slow pillows, easier to hit with |
| Slikland | Marshmallows: a hit makes you sticky and slow for a moment |
| Skoven | Snowballs, and the snow walls fall apart after three hits |
| Havet | Water balloons splash, so a near miss also counts |
| Månen | The stones fly in high, slow arcs. A red ring shows where each one lands |

**Farvekampen** (paint the floor). Everything you walk on turns your team's colour, and you can
paint over the other team's colour. Pick up 💣 paint bombs (a big splash) and ⚡ turbo. After
45 seconds, the team with the most of the floor wins.

| World | Twist |
| --- | --- |
| Stuen | None: just paint |
| Slikland | Gumdrops stand in the way |
| Skoven | Mud slows you down, and flowers grow where you paint |
| Havet | Every 10 seconds a wave washes the back of the court clean (with a warning first) |
| Månen | Any button jumps, and the landing splashes paint all around |

**Lynduellen** (a reaction duel). Both players press a button to say they're ready. Then "KLAR …",
and a wait. When the signal comes, the fastest press wins the round. Pressing too early gives the
round to the other team. The first team to win 3 rounds wins, and the controllers are passed on
after every round.

| World | The signal |
| --- | --- |
| Stuen | The lamp turns on |
| Slikland | Sweets come out one at a time. Press only for the lollipop |
| Skoven | The owl opens its eyes. Press the button with the same colour as the eyes |
| Havet | The float goes under. Small nibbles don't count |
| Månen | The rocket counts down from 8, and the screen goes dark at 4. Press exactly at zero: closest wins |

**Keglekampen** (bowling). Two lanes side by side, and both teams bowl at the same time, at all ten
pins every roll. Walk along the line with the left stick, and press a button when the swinging
arrow points the right way (after 15 seconds the ball goes by itself). While the ball rolls, the
stick puts a little spin on it. The controller is passed on after every roll. After four rolls
each, the team with the most pins down wins. If it is level, the teams share the points.

| World | Twist |
| --- | --- |
| Stuen | Two wooden lanes across the living-room floor |
| Slikland | Candy pins and a giant gumball |
| Skoven | An ice lane, snowman pins and a snowball |
| Havet | A lane of planks from an old pirate ship, and a beach ball |
| Månen | Low gravity: the pins fly high and take their time coming down |

Laps, time limits, the number of chests, how many hits or rounds win and the number of rolls are under `games` in `config.ts`.

*Kransekage-kampen* and *Champagne-proppen* are no longer on the board, but they still work. To bring
one back, give a round-2 field `game('stack')` or `game('mash')` in `src/content/questions.ts`.

To reorder or remove parts, edit `src/running-order.ts`.

## Controllers

Connect two gamepads before the show (Xbox, PlayStation or Switch Pro; USB or Bluetooth).
In *Mød holdene*, the kids' team presses A first, then the parents' team. Kurt says when.
The controller is passed around the team. The screen shows whose turn it is.

Without controllers, the keyboard stands in:

| Team | A B X Y | Move | Joker (LB) |
| --- | --- | --- | --- |
| Børnene | 1 2 3 4 | W A S D | Q |
| Forældrene | 7 8 9 0 | I J K L | U |

## Host keys

Press **H** during the show to see these on screen.

| Key | Does |
| --- | --- |
| Space / → / Enter / PageDown | Next |
| ← / Backspace / PageUp | Back |
| R / F | Right / wrong (buzzer round) |
| Arrows | Move around the board (rounds 1 and 2), then Space to pick |
| T | Skip Kurt's current line |
| E twice | End a board round early (the fields left are skipped) |
| Next twice quickly | Stop a game early (in Bumperbold: end the current round) |
| B | Bumperbold: drop a new ball (if it gets stuck) |
| P | Score panel (fix points, give jokers, change who holds the controller) |
| G | Jump to any part of the show |
| S | In the midnight countdown: rehearse with midnight 15 seconds away |
| M | Sound on/off |
| Shift+F | Full screen |

## Phone remote

You can host the show from your phone instead of the keyboard. It works when the show runs from
the computer with `npm run dev`. Nothing goes over the internet; the phone talks to the computer
over your home Wi-Fi.

1. Put the computer and the phone on the **same Wi-Fi**.
2. Start the show with `npm run dev`. The start screen on the TV shows a QR code. The terminal
   prints the same QR code.
3. Scan it with the phone's camera. The remote opens in the phone's browser and remembers the
   secret code in the QR code, so it reconnects by itself later. If scanning doesn't work, type
   the address shown under the QR code (like `http://192.168.1.20:5173/remote`), then the code.
4. Press **Space on the computer's keyboard** to start. Browsers only allow sound and full screen
   after a real key press on the computer itself. From then on, the phone can do the rest.

On the phone:

- A big **Næste** button, plus **Tilbage** and **Spring replik over**.
- Which part of the show it is, both scores, and whose turn it is.
- During a question, **the right answer**. It is only on your phone, never on the TV.
- In the emoji round, **Rigtigt / Forkert** when a team buzzes in. On Android the phone also
  vibrates when someone buzzes.
- While a game, a Bumperbold round or the shop is running, Næste is paused, so two quick taps
  can't end it by accident. A separate stop button asks first. Bumperbold also has **Ny bold**.
- Below that: points ±100, jokers, passing the controller, ending the board round, and jumping to
  any part of the show. Anything you can't undo asks first.
- Sound on/off. In the midnight countdown, a rehearsal with midnight 15 seconds away.

The keyboard keeps working alongside the phone. **H** shows the QR code again.

Good to know:

- **Windows** asks once whether Node.js may use the network. Allow it on **private networks**.
  On a Mac, allow incoming connections for node if it asks. Without that, the phone can't connect.
- Guest Wi-Fi networks often keep devices apart. Use your main network.
- Only a phone with the code from the TV or the terminal can control the show. The code stays the
  same between restarts. To change it, delete `node_modules/.cache/phone-remote-key`.
- `npm run preview` (after `npm run build`) has the remote too. The GitHub Pages version doesn't:
  there's no server to talk to, so it shows no QR code.
- If the phone's screen locks, the remote reconnects when you unlock it. A longer auto-lock time
  for the evening helps.

## Making it yours

| File | What is in it |
| --- | --- |
| `src/config.ts` | Team names, **members' names** (shown when the controller is passed), colours, fairness numbers, game points, how much things glow (`look.bloom`), sound settings (the fireworks have their own `fireworksVolume`) |
| `src/content/lines.ts` | Everything Kurt says, plus the end credits |
| `src/content/questions.ts` | All questions and both boards |
| `src/content/shop.ts` | The upgrades in Kurt's shop (names, prices, texts) |
| `src/content/upgrades.ts` | What the boards add as you play: round 1's upgrades and round 2's KAOS-PAKKEN props (names and Kurt's jokes) |
| `src/running-order.ts` | The order of the show |

### Fair play: 3 parents vs 4 kids

These are all set in `config.ts`:

- The parents' buzzer opens 1.5 seconds later ("gammel-hjerne-forsinkelse").
- The kids get 10 extra seconds to answer.
- In round 1 the kids get kids' questions, and Kurt reads their answer options aloud.
- A team that falls 200 points behind gets a joker, which removes two wrong answers.
- In Kastekampen, the kids are harder to hit and throw a little faster.
- In Farvekampen, the kids run 10 % faster and paint a wider stripe.
- In Lynduellen, the parents get 0.15 seconds added to their reaction time (on the Moon, half of
  that on their distance from zero).
- In Keglekampen, the kids' lane has bumpers, so their ball can't end up in the gutter, and their
  aim arrow swings 20 % slower.
- In Racerløbet, the kids' kart is 6 % faster, catches up more when behind, and gets a little
  steering help.
- In Skattejagt, the kids walk 10 % faster and have the only working compass.
- In Bumperbold, the kids' car is 15 % faster and their goal is 15 % narrower.
- A team that is 1.000 points behind when the shop opens gets its first upgrade free.

Kurt explains a game's fair-play rule the first time that game is played, not every time.

## AI voice and pictures (optional)

Without these, Kurt uses the browser's Danish voice (or just subtitles), and round 1 shows emoji.
The built-in voices in Chrome sound robotic. Microsoft Edge has natural-sounding Danish voices
(Christel and Jeppe, which need internet), and the show picks one of those by itself.
With an OpenAI API key (and a few dollars of credit), two scripts make the real thing. Both need
Node 22.6 or newer.

```bash
OPENAI_API_KEY=sk-... npm run voice
```

```bash
OPENAI_API_KEY=sk-... npm run images
```

- `npm run voice` makes one mp3 per line Kurt can say (about 400 lines, roughly $0.42).
  The files go in `public/voice/`. The show plays Kurt's ElevenLabs voice (below) first, and
  these files for any line that voice doesn't have yet.
- `npm run images` makes a picture for every claim in round 1 (13 images, roughly $0.55),
  in `public/img/`. The prompt for each picture is shown on screen, just like in 2023.
- Add `-- --dry-run` to see what would be made and the cost, without spending anything.
  Both scripts skip files that already exist, so run them again after editing the texts.
- Instead of typing a key every time, put it in a file called `.env` next to `package.json`, one
  per line: `OPENAI_API_KEY=sk-...` and `ELEVENLABS_API_KEY=...`. Git ignores that file, so the
  keys never end up on GitHub. A key given on the command line wins over the file.
- Every line Kurt says is in `src/content/lines.ts` (plus the questions and upgrade jokes).
  Write the way Kurt talks, not the way a manual reads, and read a line aloud before you save it.

### Kurt's voice with ElevenLabs

[ElevenLabs](https://elevenlabs.io) has very natural voices, Danish ones too. The same script
makes them with `--elevenlabs`, through ElevenLabs' own SDK (`@elevenlabs/elevenlabs-js`, which
`npm install` adds). They go in their own folder, `public/voice-elevenlabs/`, so the OpenAI voice
stays and you can compare the two.

Kurt's voice in the show is made this way, with Noam ("Noam - Engaging and Clear", a Danish
voice from the Voice Library, voice ID `V34B5u5UbLdNJVEkcgXp`), and every line is already made.
After you edit or add lines, make the new ones with the same voice (the rest are skipped):

```bash
ELEVENLABS_VOICE=V34B5u5UbLdNJVEkcgXp npm run voice -- --elevenlabs
```

Add `--prune` to delete the files of lines that no longer exist. The steps below are for setting
it up from scratch, or trying another voice.

The show evens out the loudness of every line as it plays it (`levelVoice` in
`src/engine/util.ts`), so soft and loud lines, and both voices, come out at about the same level
without crackling. `voices.html` plays the files as they are.

1. Make an account and an API key (Developers → API Keys). Give the key access to Text to Speech,
   and let it read Voices and User so the script can check the voice and your credits first.
2. Pick a voice: in the Voice Library, filter on Danish, listen, and add the one you like to
   My Voices. Copy its voice ID. On the free plan, Voice Library voices don't work through the API.
   Use one of ElevenLabs' own voices instead (`npm run voice -- --elevenlabs --voices` lists them).
3. Make six sample lines, spread over the show (about 450 credits):

   ```bash
   ELEVENLABS_API_KEY=... ELEVENLABS_VOICE=<voice id> npm run voice -- --elevenlabs --sample 6
   ```

   In Windows PowerShell:

   ```powershell
   $env:ELEVENLABS_API_KEY="..."; $env:ELEVENLABS_VOICE="<voice id>"; npm run voice -- --elevenlabs --sample 6
   ```

4. Listen: with `npm run dev` running, <http://localhost:5173/voices.html> plays every line with
   both voices side by side. <http://localhost:5173/?voices=elevenlabs> plays the show with it,
   and <http://localhost:5173/?voices=openai> with the OpenAI voice.
5. Make the rest with the same command without `--sample`, then commit `public/voice-elevenlabs/`.
   The whole show is about 24,000 characters. That's 24,000 credits with the default model,
   `eleven_v4`; `ELEVENLABS_MODEL=eleven_v4_turbo` costs half. The free plan's 10,000 credits a
   month cover samples, not the whole show. The script shows your credits before it starts, and
   if they run out, it carries on where it stopped next time.
6. The show uses these files because `voiceFiles` under `audio` in `src/config.ts` is
   `'elevenlabs'` (set it to `'openai'` to go back). A line that has no ElevenLabs file yet uses
   the OpenAI one, then the browser's voice.

- To try another voice, add `--force`. The old files are deleted once the new voice works, so
  Kurt never changes voice halfway through the show.
- `ELEVENLABS_STABILITY`, `ELEVENLABS_SIMILARITY`, `ELEVENLABS_STYLE` and `ELEVENLABS_SPEED`
  change the voice's own settings, if you want him calmer, livelier or slower.
- In a cloud session, start the command with `NODE_USE_ENV_PROXY=1`. If the key is saved as the
  environment's network secret, the proxy adds it, so give `ELEVENLABS_API_KEY` any placeholder.
  ElevenLabs may block free accounts from cloud servers ("unusual activity"). Then run it on your
  own computer.

## Handy URL options

| URL | Does |
| --- | --- |
| `?scene=finale` | Jump straight to a part (ids are in `running-order.ts`) |
| `?reset` | Clear saved points and progress |
| `?midnight=60` | Rehearse the countdown with midnight 60 seconds away |
| `?fast` | Keep animations in real time on slow computers |
| `?bots` | The round-2 games play themselves (for testing) |
| `?voices=openai` | Kurt uses the OpenAI voice files instead of ElevenLabs' (`?voices=elevenlabs`: back again) |
| `?laps=1` | A one-lap Racerløbet (for testing) |

## Before the night

- Do a full test run on the actual TV with `?reset`. Check the sound, and that both controllers pair.
- The countdown uses the computer's clock, so make sure it is correct.
- Charge the controllers. Have the keyboard nearby as a backup.
- Using the phone remote? Test it on the same Wi-Fi you'll use on the night, and charge the phone.

## Tech

Vite, TypeScript and three.js (WebGL, bloom post-processing). Synthesized Web Audio for music and
sound effects. No backend: the phone remote is a small relay inside the local Vite server
(`scripts/phone-remote.mjs`, event stream + POST). `npm run build` makes a static site in `dist/`.

The music is six procedural tracks that layer up with the show: every board upgrade, every race lap,
every treasure chest and every Bumperbold round adds percussion, a counter-melody, fills and finally a
riser, and the countdown builds towards midnight.
