# Nytårsquiz 2026 · Kunstige Kurt

An interactive New Year's Eve show for **3 parents vs 4 kids (7–11)**, in Danish, hosted by
*Kunstige Kurt*, an AI robot. It starts out as a boring grey 2023-style slideshow. Then Kurt
climbs out through the picture and into 3D, and takes everybody along to his arcade hall. It ends
with an award show, and with fireworks that the family lights themselves.

**Every category is a game**: 5 arcade games in round 1 and 5 big 3D games in round 2, with three
fields each, and always two against two. Between the rounds there's a break for dessert. On top of
that there's a monster nobody has been told about, a finale in a stadium and an award show.

> **Playing along yourself?** Stop reading at [Curveballs](#curveballs-spoilers). It gives away all
> the surprises.

Everything is made in code: the music, the sound effects, the 3D models and the fireworks. The
only ready-made files are the voices and seven open fonts.

**Contents:** [Run it](#run-it) · [Before the night](#before-the-night) ·
[When will we be done?](#when-will-we-be-done) · [The show](#the-show) ·
[Controllers](#controllers) · [Host keys](#host-keys) · [Your phone](#your-phone) ·
[If something goes wrong](#if-something-goes-wrong) · [The games](#the-games) · [Curveballs](#curveballs-spoilers) · [Making it yours](#making-it-yours) ·
[Voices](#voices) · [Address options](#address-options) · [Tech](#tech)

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer. On Windows, type the two commands in the
**Command Prompt** (cmd): PowerShell often refuses to run `npm`.

```bash
npm install
```

```bash
npm run dev
```

Open the address it prints (for example http://localhost:5173) in **Chrome**, on the computer
that is connected to the TV. Press **Space** on the start screen. That goes full screen and
turns the sound on (browsers only allow sound after a key press).

Points and progress are saved in the browser, so if something goes wrong, just reload the page
and press Space: you're back where you were (see [If something goes wrong](#if-something-goes-wrong)).
**N** twice on the start screen starts from scratch.

## Before the night

- **Do a test run on the real TV**, with the real computer and the real controllers. Add
  `?reset` to the address to start clean. In the games you can press Next twice quickly to get on.
- **Four controllers** is best, two per team. Two work fine as well: then two players share one
  (see [Controllers](#controllers)). Charge them.
- **Start by 20.30.** The whole show takes just under 2½ hours, half an hour of dessert included. The start
  screen tells you when you'll be done if you start now. The show doesn't care when midnight is: it ends
  when you do.
- **Dessert** comes halfway, after round 1. The break lasts until you say stop.
- **Your phone**: scan the code on the start screen, and try it on the Wi-Fi you'll use that night.
  It's the best way to host, and it can do tricks.
- Turn off the computer's sleep mode, screen saver and notifications. On Windows, also stop controllers
  from opening the Game Bar (Settings → Gaming → Game Bar), or it lands on top of the show.
- Keep a keyboard nearby as a backup.

The first time the show runs on a computer, it measures the graphics card while the boring grey
slides are on, and picks its own [picture quality](#picture-quality).

## When will we be done?

The show keeps an eye on the time for you, and only tells you, not the players:

- **On the phone** there's a card with the time you'll be done, and what to do about it. If you're
  late, one button (**✂️ Gør runderne kortere, så det passer**) makes the rounds exactly as short
  as they need to be. You can also take away or add one field at a time.
- **On the TV**, press **G** for the same times, and **−** and **+** on a board to make the round a
  field shorter or longer. The start screen shows when you'll be done if you start now.

Kurt announces the last three fields and the last one himself, and the surprises are moved closer
together, so nobody notices that anything was cut. The plan learns your own pace during the evening.

It aims to be done by **23.30**, so that there's time to find the champagne. Change `schedule.doneBy` in
`src/config.ts` if you want another time (or `''` if it doesn't matter), and `schedule.breakMinutes` if
your dessert takes more or less than half an hour. How long each part usually takes is in
`src/running-order.ts`.

## The show

| Part | What happens |
| --- | --- |
| The grey slides | *Det kedelige diasshow*. Play it straight! Read them out as boringly as you can. |
| Kurt takes over | The slides crash. Kurt finds out that the picture on one of them is really a window, breaks through it and out into a whole town, and makes an arcade hall shoot up from the snow. |
| Mød holdene | Controllers are paired, and everyone makes their own figure: a hat, some clothes and a colour. It plays along all evening. Team photo. |
| Fair play | Kurt's five rules, with the whole family on a seesaw. |
| **Round 1: Spillepladen** | Five arcade machines × 200, 300 and 400 points. The winners get their faces on the field. |
| Filmtraileren | Dessert! Almost. First, Kurt has made a film about what comes afterwards, and the family is in it. |
| **Pause: dessert** | The TV is an aquarium with a slightly offended cod. Pick up a controller, and you're a fish. |
| **Round 2: Nytårstivoli** | A New Year's fair on the ice in the middle of town, with the family on skates. 5 big 3D games × 600, 800 and 1000 points, each in its own world. After every game something new moves in. |
| **Finalerunden** | Kurt's shop, where the teams spend their points, and then *Bumperbold* in a stadium. |
| **Kurt-Prisen** | An award show. Everyone gets a prize, and only here do you find out who won the evening. |
| **Fyrværkeri og godnat** | Everybody holds A to light the fuse together, and the fireworks are about the family. Afterwards you can fire rockets for as long as you like. |

**The break** ends when you say so: *Pausen er slut* on the phone, or Next twice. You can put a countdown on
the screen from the phone (or let it be), but round 2 never starts by itself.

To reorder, remove or add parts, edit `src/running-order.ts`.

**Points.** The winner of a field gets its points. Each team has a **joker**: press **X** (or Y) on a
field before you pick it, and it's worth double if that team wins. You get the joker back if there's
no result. A team that is far behind when a round begins gets one more. And somewhere on each board
there's a hidden field that counts double.

From the finale on, the total score is secret until the award show.

**The goodnight** begins when the poster of the evening has been up for as long as you like: press Next once.

## Controllers

Xbox, PlayStation or Nintendo Switch, by USB or Bluetooth: up to **two per team**. They are paired in
*Mød holdene*, and Kurt says how. The screen always shows whose turn it is and the right button names.
Kurt picks who plays, and keeps count, so everyone gets the same number of turns.

- **PlayStation:** when Kurt says A, it's ✕, and B is ○. He explains that too.
- **Nintendo:** A is the button marked A. A pair of Joy-Cons counts as one controller, so two players can hold
  one each, upright.
- **Close Steam** (and DS4Windows) before you start. They turn controllers into a keyboard and a mouse, or make
  a copy of each one. If you forget, the show notices, says so, and ignores the keys they press.
- **Other controllers** usually work as well. If the browser doesn't know one, the show learns which button is A
  the first time you press it in *Mød holdene*. Did it learn the wrong one? Press the right one twice in a row
  there. Later in the evening: **P** and then **B**, and press it on the card before the next game.

**Two players on one controller:** hold it together, one hand each.

| | Steer | A | B |
| --- | --- | --- | --- |
| Left player | Left stick or d-pad | LB or LT | Press the left stick |
| Right player | Right stick | A, RB or RT | B, or press the right stick |

Every game can be played with one stick, A and B.

**On the wrong team?** Controllers that have been asleep can wake up in another order, so that the kids
suddenly steer the parents. When a controller has come or gone, the card before each game says what to do:
push the stick towards your own side of the screen (kids left, parents right) and press A.

**A controller drops out during a game?** The TV says whose it is. Press a button on it, and they're back.
If it stays away for 15 seconds, the two on the team share the other one until it returns.

Without controllers, the keyboard stands in:

| Player | A B X Y | Steer | Joker |
| --- | --- | --- | --- |
| Kids 1 | 1 2 3 4 | W A S D | Q |
| Kids 2 | 5 6 (A B) | Z X C V | |
| Parents 1 | 7 8 9 0 | I J K L | U |
| Parents 2 | Num 0, Num , (A B) | Num 8 4 5 6 | |

## Host keys

Press **H** during the show to see these on screen.

| Key | Does |
| --- | --- |
| Space / → / Enter / PageDown | Next |
| ← / Backspace / PageUp | Back. Twice, if that means leaving the part you're in |
| T | Skip Kurt's current line |
| Next twice quickly | Stop a game early, or skip the rest of a film or a surprise |
| Arrows | Move around the board, then Space to pick |
| − and + | On a board: one field less or more in the round |
| E twice | On a board: end the round now |
| P | Score panel (fix points, give jokers, let somebody else choose, sort out swapped controllers) |
| G | Time plan, and jump to any part of the show |
| B | Bumperbold: a new ball, if it's stuck |
| D | Save the poster of the evening. Once more: all the evening's pictures (from the award show on) |
| M | Sound on/off |
| Shift+F | Full screen. To leave it, hold Esc for a moment |

In every part with a story, **Next once** jumps over what's being said and shown right now, and
**twice quickly** skips the rest. Nothing important is ever lost by skipping: points, prizes and
upgrades arrive anyway. In *Mød holdene*, twice quickly goes on to the next thing the players do. And
Kurt's big entrance takes three quick ones, so nobody jumps over the evening's first surprise by accident.

## Your phone

The best way to host is from your phone, on the sofa. It's also a magic wand. It works when the
show runs from the computer with `npm run dev`. The phone talks to the computer over your own
Wi-Fi, and nothing goes over the internet.

1. Put the computer and the phone on the **same Wi-Fi**.
2. Start the show. The start screen on the TV shows a QR code (so does **H**, and the terminal).
3. Scan it with the phone's camera. The remote opens in the browser and remembers its secret code.
4. Press **Space on the computer's keyboard** to start: browsers only allow sound and full screen
   after a real key press on the computer. From then on, the phone can do the rest.

### 🎬 Styr

A big **Næste** button, back, skip a line, pause, and the [time plan](#when-will-we-be-done).
Below that: points, jokers, passing the controller, [who gets a little help](#fair-play), and jumping to
any part. On the boards it says who is choosing. Is that one in the bathroom? **🎮 Lad en anden vælge**
hands the turn to the next one on the team. While a game is running, Næste is locked, so two quick taps can't end it by accident; a stop
button asks first. Now and then Kurt whispers something that only shows on the phone. During dessert there are
buttons for a countdown to round 2 (5 or 10 minutes, on the TV) and for *Pausen er slut*.

**Åbn et bestemt spil** goes straight into any of the games, in any of its worlds or levels:

- **While a team is choosing a field on the board**, the games with points on them count. The game is played as
  if they had chosen that field themselves.
- **At any other time** it's just for fun: a rehearsal before the guests come, a rematch, or a quick race during
  dessert. Nobody gets any points, the board isn't touched, and afterwards the show goes back to where it was.
  (*Mød holdene*, the boards and the break carry on. Any other part begins again from its start.)

You can go from one game straight into the next. The phone always asks first, and says which of the two it's going to be.

**⏸️ Pause** is a break with a show of its own: Kurt tucks himself up in his armchair and mumbles in his
sleep while robot vacuum cleaners tidy up. The phone has buttons for vacuum cleaners, jokes and calling
everybody back.

### 📸 Kamera

Take a picture (or choose one), say who's in it if you like, and pick what happens to it:

| | |
| --- | --- |
| 📰 Nyhedsflash | The front page of *Kurt-Posten*, still warm from the press |
| 🤠 Efterlyst | A wanted poster in the wild west |
| 🃏 Samlekort | An ultra-rare trading card |
| 🤖 Kurts ansigt | Kurt gets the face on his screen, until you give him his own back |
| 🎆 Fyrværkeri | The picture in fireworks, now and again at the very end |
| 🏟️ Storskærmen | The big screen in the stadium (during the finale and the award show) |
| 📖 Kun albummet | Nothing now, but it turns up later in the evening |

**🎬 Replay:** film something funny and see it again on the TV in slow motion, with Kurt as the
referee. Film it with the phone's own camera app and pick it with **🎞️ Vælg et klip**: a film made with
**🎥 Film herfra** is quicker to send, but an iPhone makes it small and blurry. On an iPhone, choose
*Settings → Camera → Formats → Most Compatible* first, or the computer may not be able to play the film.

**🏛️ Statueleg:** both teams make a statue together, you photograph them, and the statues are shown
in Kurt's museum. You are the judge (200 points, until the shop opens).

### 😈 Kaos

Everything happens on the TV while you do it on the phone.

- **Kurvebolde.** While a game is running, you can throw a curveball into it: turn the picture upside down, let
  partners steer each other, put out the light, start the screen saver, let Kurt lean in front … It lasts 11–17
  seconds. The games never do this by themselves: it's up to you. (*🎲 Kurt vælger* leaves the choice to Kurt.)
- **Grafik.** The show starts in the best graphics it has. Here you can make another computer draw it: PowerPoint,
  black and white, green handheld, 8-bit, 16-bit on an old television, neon, a comic, toy bricks, a pencil
  drawing, letters, a heat camera. It stays until you pick *💎 Ultra*, or until the next part of the show.
- **Draw** with your finger, **throw** snowballs, water balloons, cream pies, eggs, socks and rubber ducks, put
  **stickers** on people, and use the **laser dot** (the cat can't leave it alone).
- **Lydbord** with 18 sounds, and effects for the whole picture: freeze the screen so they have to scratch the ice
  off, snow, slow motion, an old television, and more.

### 🤖 Kurt

- **Kurt svarer.** Let the children ask Kurt something out loud, and pick his answer in secret. They
  will think he can hear them.
- **Få Kurt til at sige noget.** Type it, and he says it. See [Voices](#voices) for which voice he uses.
- **Lodtrækning.** A claw machine picks somebody, "100 % ærligt". Only you know that you chose who.

### Good to know

- **Windows** asks once whether Node.js may use the network. Say yes, with a tick at both private and
  public networks (Windows calls a new Wi-Fi public until you change it). If nobody said yes the first
  time, it never asks again: open *Windows Security → Firewall → Allow an app through firewall*, and
  tick both boxes at Node.js. On a Mac, allow incoming connections for node if it asks. Without that,
  the code scans, but the page never loads.
- Guest Wi-Fi networks often keep devices apart. Use your main network. Turn off VPN on both devices.
- If an iPhone says that the page isn't secure and won't open it, turn off *Settings → Apps → Safari →
  Not Secure Connection Warning* for the evening. (The page comes from your own computer over your own
  Wi-Fi, so there's no certificate.)
- Only a phone with the code can control the show. The code stays the same between restarts. To
  change it, delete `node_modules/.cache/phone-remote.key`.
- Pictures and films stay on your own network. They are kept in the computer's memory and in the
  evening's album in the browser.
- When something from the phone is on the TV, Næste ends it nicely, and twice quickly removes it at once.
- Turn off the phone's auto-lock for the evening, and keep it charged: in low power mode it locks after
  30 seconds whatever you've chosen. (It doesn't matter much. It finds the show again when you unlock it.)
- `npm run preview` has the remote too. The GitHub Pages version doesn't (there's no server to talk to).

## If something goes wrong

| What happens | What to do |
| --- | --- |
| Anything strange | Reload the page (F5) and press Space. You're back in the same part with the same points. A game that was under way starts over from the board |
| A controller plays for the wrong team | On the card before the next game: push its stick towards your own side, and press A. If the card doesn't mention it, press **P** and then **B**, or *🎮 Controllerne er byttet om* on the phone |
| A controller does nothing | Press one of its buttons to wake it. Otherwise use a cable, share the other one, or use the keyboard |
| *Port 5173 is already in use* | The show is already running in another terminal window. Use that one, or close it and try again |
| Parts are skipped, the mouse moves by itself, or one controller counts as two | Close Steam and DS4Windows completely |
| A game is stuck, or nobody wants to play it | Next twice quickly. Nobody gets the points, and a joker is given back |
| The TV says *Noget gik i stykker* | Press Next once more, and the show goes on. The points are safe |
| Kurt shuts his eyes and says *Øjeblik!* | The graphics card has restarted. The game waits, and goes on after a few seconds. If it doesn't, Kurt asks you to press Space |
| The picture stutters | Plug the computer into the wall, and close other programs. If that's not enough, turn down the [picture quality](#picture-quality) |
| No sound | Press M. Then check the volume on the TV, and that the computer sends its sound there. If the TV has been off, or the speaker ran out of battery, the show starts its sound again by itself, in the right place in the music |
| *Showet kører i et andet vindue* | The show is open twice, and only the newest one plays. Close this window, or press Space to have the show here |
| The points are wrong | Press P. ← and → take away and add 100 |
| The phone has lost the show | Is it on the same Wi-Fi? Press H and scan the code again. If the page never loads, see [Good to know](#good-to-know) |
| You're late | Press **✂️** on the phone, or − on a board (see [When will we be done?](#when-will-we-be-done)) |

## The games

### Round 1: five arcade games

Always two against two, and the more points, the wilder.

| Game | What you do | 200 | 300 | 400 |
| --- | --- | --- | --- | --- |
| 🏓 **Pong-krigen** | Shoot the ball into the others' goal. A at the right moment = smash. 48 s | Kurt takes a stroll in the middle | A storm of balls. Gold = 3 goals | The court wraps round, and there are power-ups |
| 🐍 **Ormefesten** | Eat sweets inside a giant layer cake and grow. A = sprint, but it costs tail. 52 s | Chilli and scissors | Kurt wants to taste, with a fork | A hungry metal worm |
| 🧨 **Kanonslag** | A = drop a firecracker, and run! Blow up the boxes and the others. 60 s | Boots and shields in the boxes | Giant firecrackers: hide behind a kransekage | Kurt flies past and drops extra |
| 🤪 **Hurlumhej** | Tiny games of a few seconds, one after another. Watch the big screen, and do what it says! 50 s | A bonus if both manage it | Golden rounds count double, and "don't press" | Kurt's New Year speech: only do what *Kurt says* |
| 🕺 **Diskodysten** | Press along with the arrows. Many in a row = more points. 50 s | A bonus for perfect sync | Sabotage: gold arrows confuse the others | Don't touch the notes with Kurt's face |

Is it too quiet on the sofa? You can throw a *KURVEBOLD* into any game from [your phone](#-kaos).

### Round 2: five big games, two against two

| | 600 | 800 | 1000 |
| --- | --- | --- | --- |
| 🔍 Skattejagt | Stuen | Skoven | Månen |
| 🏎️ Racerløbet | Slikland | Havet | Skoven |
| 🎯 Kastekampen | Stuen | Havet | Skoven |
| 🎨 Farvekampen | Havet | Slikland | Månen |
| ⚡ Lynduellen | Stuen | Havet | Månen |

Somebody lives in each world, and they all interfere: **Misser** the cat (Stuen), **Viggo** the jelly
bear (Slikland), **Børge** the snow troll (Skoven), **Birthe** the octopus (Havet) and **Zorp** in his
flying saucer (Månen).

**Which picture is mine?** Skattejagt and Racerløbet split the screen: four pictures, or two when it's one
against one. Before the countdown everybody meets their own figure with their name and their own button on it,
and presses. If somebody doesn't, the TV says who after 12 seconds, and Next starts without waiting. The name
stays in the corner of the picture for the whole game.

**🔍 Skattejagt.** Two treasures are buried at a time. The detector goes from cold to BRÆNDER (the kids'
also points the way), and after 10 seconds a pillar of light helps. Hammer A to dig (partners share the
work), and carry the chest home to your tent: two carry almost as fast as you can run. B throws the chest
to your partner. Tackle the others with A. Some chests have legs (worth 2), some are a jack-in-the-box,
and at the end a giant gold chest falls from the sky (worth 2, and it takes two). 5 treasures win at once,
otherwise the most after 95 seconds. Someone carrying a chest may always finish.

**🏎️ Racerløbet.** You drive a bathtub, a clog, an armchair and a hot dog, 3 laps, four screens in one.
**The first team with both vehicles home wins**, so wait for each other. Hold B in the bends to drift, and
let go for a turbo. A uses what was in the box: a champagne cork that chases, cracker traps, rockets,
a shooting star, whipped cream on the others' screen, glitter, a table bomb. Drive close to your partner to
light the *lyskæde*: when all the bulbs are on, it slings the one at the back forward. The team that's far
behind may melt together into one giant kart. On the last lap there's a champagne bottle to be fired out
of, and whoever is home first helps from a balloon.

**🎯 Kastekampen.** A pillow fight, water balloons or snowballs. A throws (hold for a harder throw), and
you aim by yourselves. B rolls away, and if you roll just as you're hit, you **catch** it. In the forest a
hit makes you a snowman until your partner frees you. In the last seconds everything is gigantic. 48 s.

**🎨 Farvekampen.** What you run on turns your colour, and the team with the most wins. A throws paint (hold
for a big splash). You're fast on your own colour and slow on theirs. Waves wash the beach clean, a rolling
pin flattens Slikland, and on the Moon B is a huge jump that splashes. The percentages are hidden at the
end. 48 s.

**⚡ Lynduellen.** One from each team steps forward. When the sign says NU, press first. Everything else is a
trick (NUDEL, NUMSE …), and pressing too early counts against you. In between there are other tests: arrows,
counting hens, exactly five seconds in the dark. The partners tease with A, and can save their friend by
diving in front when the ring turns green. First to 3.

If a game is level, the next point decides it, or the teams share.

### The finale

**Kurts butik.** Both teams shop at the same time: A buys, B undoes, and the bell at the bottom means
"done". There's room for three things. The points are gone when you spend them, but the finale gives more.
A team that is 1.000 points behind gets the first one free.

| | Price | Does |
| --- | --- | --- |
| 🚀 Turbo | 1.000 | Rockets on both cars |
| 🐘 Kæmpebiler | 1.000 | Huge, heavy cars |
| 💥 Snekanon | 750 | B shoots a giant snowball |
| ❄️ Frysestråle | 750 | B freezes the others |
| 🧲 Boldmagnet | 750 | B: the ball sticks to your car for a moment |
| ⛄ Snemand | 500 | Guards your goal, standing still |
| 🚜 Sneplov | 500 | The ball stays in front of the car |
| 🐧 Pingvin på mål | 1.000 | Saves almost everything, then has to bow |
| 🥅 Kæmpemål | 1.500 | The *others'* goal gets much bigger |
| 🎩 Guldhatte | 100 | Do nothing. Look great. |

**Bumperbold.** Four bumper cars, two against two, push the old year into the others' goal. The stick
drives. A bumps, and holding A charges a super-bump (hold it too long and it goes off by itself). B is
your special thing from the shop, or the horn. Hit the ball right after your partner and it catches fire.
There are as many rounds as the bigger team has members (36 s each), and the drivers change every time, so
everyone plays. The last round counts double. If it's level, there's a golden goal. Every goal is 500
points, and winning is 2.000 more. If one team is more than 3.000 ahead by then, Kurt makes every goal worth
more, for both teams: whoever is behind can still turn the whole evening by winning clearly.

## Curveballs (spoilers)

<details>
<summary><b>Only for the host. Click to see what the others don't know yet.</b></summary>

Kurt never announces any of this, and neither should you.

**On the first board:** a commercial break for a spray that makes grown-ups quiet · the power goes, and
everybody hunts a mouse with torches · a question from 2023 comes back and won't be deleted · the fields
turn into playing cards, and Kurt hides points under one.

**On the second board:** a grey slide flies in and sucks the colour out of a field · a wheel of fortune
falls from the sky · Kurt's mother calls, with the family album · midnight comes much too early (only when
the real one is far away) · something very big walks past behind Kurt's back.

They come a field earlier or later than planned, so nobody can work out when. **Next** twice skips one.
If the wheel stops on *UDFORDRING*, the team has to do something in the living room, and Next says that
it's done. `surprises: false` in `src/config.ts` turns them all off. Texts and challenges:
`src/content/spil/kurve.ts`.

**The shop isn't a shop.** When everyone thinks they're about to spend their points, **Kedezilla**
rises over the roofs of the town: a giant made of old PowerPoint slides, who wants the evening back to
2023. Kids and parents play *together*, four at a time, and everybody gets a turn. It takes about 7
minutes, and Next twice jumps to the next part. Both teams get 1.000 points, and Lille Kedezilla can be
bought for the finale.

**In the finale** the ball is the old year itself, and in the end it's fired out over the city.

**The secret pictures.** All evening, the show takes pictures of the best moments: who got the cake in the
face, who won by a hair. Nobody is told until the award show, where they are handed out with the prizes.
Everybody gets a different one. The pictures only exist in this browser, and are deleted when you start
from scratch.

**The last fireworks** are about the family: the whole family lights the fuse together, everybody's face is drawn
in the sky, and the pictures of the evening (yours from the phone as well) rise in sky lanterns.

</details>

## Making it yours

All the texts are in Danish and easy to edit.

| What | Where |
| --- | --- |
| Names, colours, everything that makes it fair, points, times, sound volumes | `src/config.ts` |
| Which games are on the boards, and what they're worth | `src/content/boards.ts` |
| The order of the show, and how long each part takes | `src/running-order.ts` |
| Kurt's lines in general | `src/content/lines.ts` |
| Kurt's lines in each game, the surprises and the monster | `src/content/spil/` |
| Meeting the teams, and the five rules | `src/content/holdene.ts` |
| The way into 3D · the film trailer · the break · the upgrades | `dybde.ts` · `trailer.ts` · `pause.ts` · `upgrades.ts` in `src/content/` |
| The shop · the award show and its prizes · the goodnight | `shop.ts` · `kaaring.ts` · `farvel.ts` in `src/content/` |
| The curveballs and the graphics on the phone | `src/content/kaos.ts` |
| The hats, clothes and colours to choose between | `src/figures/looks.ts` |
| What the phone can do: Kurt's answers, jokes, headlines, draws | `src/content/magi.ts` |
| Who speaks how | `src/content/stemmer.ts` |

A line that Kurt says has a recording. When you change one, he says it with the browser's voice until you
[record it again](#voices).

Most used settings in `src/config.ts`:

- `teams`: names, colours and members. Any number from 1 to 6 per team works.
- `fairness`: the small help that makes 7-year-olds and grown-ups an even match, game by game.
- `games`: how long each game takes, and what it takes to win.
- `finale`: length and number of rounds, points for goals, the shop.
- `schedule`: when you want to be done, and how long the dessert takes.
- `look.shake` and `look.flash`: how much the picture shakes and flashes when something goes bang (0 = not at all).
- `surprises`, and `look.quality` (see below).

### Fair play

The kids get a little help in every game, and Kurt watches the score. If the kids run away with it, their
help shrinks from field to field, and far enough ahead it's the parents who get it. If the kids fall far
behind, they get more. So the evening stays close for longer, and Kurt keeps quiet about it. On your phone,
under *Styr → Fair play*, you can see who is being helped and give it a nudge. With `followScore: false` the
kids get exactly this much all evening:

| Game | Kids | Parents |
| --- | --- | --- |
| Pong-krigen | Bats 12 % longer | |
| Ormefesten | A little faster, and they turn more sharply | |
| Kanonslag | A little faster, harder to hit, and safe for longer after a hit | |
| Hurlumhej | Easier versions of many of the tiny games | |
| Diskodysten | Fewer and easier arrows, and more room for error | |
| Skattejagt | Run 5 % faster, and their detector points the way | A detector that only says warm or cold |
| Racerløbet | Steering help, 2 % faster, and more extra speed when behind | A little extra speed when behind |
| Kastekampen | Throw more often, and are harder to hit | |
| Farvekampen | Run 6 % faster and paint a wider stripe | |
| Lynduellen | More time to save each other | 0.15 seconds are added to their reactions |
| Bumperbold | Faster cars, a smaller goal, and shots that bend towards the goal | A little bend |

On top of that, whoever is behind gets a discreet hand in most games, an extra joker, and the first thing
free in the shop.

The numbers for round 2 and the finale are under `fairness` in `src/config.ts`. They're set for children who
are a bit slower than the grown-ups. To feel the difference, add `?help=0` (nobody gets any), `?help=1` (as
in the table) or `?help=-1` (the parents get it) to the address.

### Picture quality

This is how many pixels and shadows the graphics card has to draw (what the picture *looks* like is up to you, under
[Kaos](#-kaos)). The show measures the card during the first grey slides and picks one of four levels: *lav, mellem,
høj, ultra*. If a game stutters anyway, that game is turned down a notch by itself. **H** shows the level.
To lock it, set `look.quality` in `src/config.ts`, or add `?quality=mellem` to the address.

## Voices

Every line has a recording in the repository, so the show needs no internet and no keys on the night.
Kurt's voice is *Noam* from [ElevenLabs](https://elevenlabs.io), and six guests have voices of their own.
`src/content/stemmer.ts` says who speaks, and how: whispering, shouting, sneezing. To hear every line, and
see who says it, open http://localhost:5173/voices.html while the show runs.

**After changing a text**, record the new lines:

1. Create an API key at https://elevenlabs.io/app/settings/api-keys (it needs access to *Text to Speech*).
2. Put it in a file called `.env` next to `package.json`. Git ignores that file, and the key never reaches
   the browser.

   ```bash
   ELEVENLABS_API_KEY=sk_...
   ```

3. Run it, and commit the changes in `public/voice-elevenlabs/`:

   ```bash
   npm run voice -- --elevenlabs --prune
   ```

It only records lines that are new, or that have got another voice or direction. If your credits run out in
the middle, it stops nicely and continues next time.

| Option | Does |
| --- | --- |
| `--dry-run` | Shows what would be recorded, and what it costs. Free |
| `--only "word"` | Only lines with that word in the text, the direction or the guest's name |
| `--force` | Records them again, even if they exist. Handy together with `--only` for another take |
| `--prune` | Deletes recordings of lines that are gone |
| `--sample 6` | Only six lines, spread over the show: a taste of a new voice |
| `--voices` | Lists the voices on your account |

One character costs about 0.45 credits, so all of the roughly 1,000 lines come to about 26,500 credits, and a
single line to 25 or so. To give Kurt another voice, put `ELEVENLABS_VOICE=<voice id>` in `.env` and add
`--force`: the old files go as soon as the new voice works, so he never changes voice halfway through the show.

The guests' voices are ElevenLabs' standard voices, and ElevenLabs has announced that those
[expire on 31 December 2026](https://help.elevenlabs.io/hc/en-us/articles/26942950589969-What-are-Default-voices).
The recordings keep working, but new ones may need another voice id in `stemmer.ts`. If a guest's voice is gone,
Kurt says the line himself.

`public/voice/` has an older set from OpenAI, made with `npm run voice` and `OPENAI_API_KEY`. It's used for
lines that are missing in the other folder. `voiceFiles` in `src/config.ts` or `?voices=openai` picks it
for everything. If a line has no recording at all, the browser's Danish voice says it (Edge has the best
ones), and if there isn't one, there's the text on screen.

**What you type on the phone.** The computer's Danish voice says it, and nothing is sent anywhere. If there's
an ElevenLabs key in `.env`, the phone also has a switch, *Kurts egen stemme*. While it's on, the text you type is
sent to ElevenLabs, so that Kurt can say it with his real voice.

## Address options

Handy for testing. Combine them with `&`, for example `http://localhost:5173/?scene=board2&bots`.

| Option | Does |
| --- | --- |
| `?reset` | Clears saved scores and progress (once: a reload afterwards keeps them) |
| `?scene=boss` | Starts at a part (the ids are in `src/running-order.ts`) |
| `?bots` | The computer plays for everybody |
| `?surprise=hjul` | That surprise comes straight away on the board (`reklame strøm gammel gemme` · `dias hjul mor midnat skygge`) |
| `?twist=mirror` · `?look=eightbit` | A certain KURVEBOLD in the games, or a certain graphics (the ids are in `src/content/kaos.ts`) |
| `?world=slik` | Another world for the big games (`stue slik skov hav maane`) |
| `?quality=lav` | Locks the picture quality |
| `?voices=openai` | The other set of voices |
| `?laps=1` | Racerløbet with one lap |
| `?fast` | Keeps the speed up on a computer that can't draw fast enough (for testing) |

## Put it online (GitHub Pages)

https://lasseastrup.github.io/new-years-quiz/

Every push to the repository's default branch, `claude/pensive-feynman-tfhg0u`, builds the quiz and publishes
it there (and so does a push to `main`, if you make one: see `.github/workflows/pages.yml`). Work on other
branches only gets there when it's merged. One-time setup: **Settings → Pages → Build and deployment →
Source: GitHub Actions**.

- For the best picture and sound, and for the phone, run it from the computer at the TV on the night. The online
  version is a good backup, and it needs the internet to load.
- Anyone with the link can open the page, even if the repository is private. It shows the names of everyone on
  the teams.

## Tech

Vite, TypeScript and [three.js](https://threejs.org), with no backend. `npm run build` checks the types and
builds, and `npm run preview` serves the result. The phone remote is a small Vite plugin
(`scripts/phone-remote.mjs`) that only runs on your computer.

- `src/engine/` – the show itself: scenes, input for four players, the score, the time plan, the phone
- `src/engine/gfx/` – the renderer: HDR with MSAA, ambient occlusion, bloom, light shafts, depth of field, grading,
  mirrors, and the measuring of the graphics card
- `src/engine/audio.ts` – every sound and 19 pieces of music, synthesised while they play
- `src/figures/` – the family's figures
- `src/games/arcade/`, `src/games/big/`, `src/games/worlds/` – round 1, round 2, and the five worlds
- `src/games/boss/`, `src/games/final/` – the parts nobody expects, and the finale
- `src/scenes/` – everything between the games (`tivoli/` is the old town, with the fair and without it)
- `src/magi/`, `src/remote/` – what the phone conjures up on the TV, and the phone's own pages

The fonts and their licences are in `src/assets/fonts/`.
