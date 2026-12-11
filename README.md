# murder-mystery-game

[![CI](https://github.com/KRISH123no/murder-mystery-game/actions/workflows/ci.yml/badge.svg)](https://github.com/KRISH123no/murder-mystery-game/actions/workflows/ci.yml)

**A new murder every morning, written by a program, with a proof that it has exactly one answer.**

![a case open: five suspects' statements, the notebook grid, the house plan and the accusation box](assets/case.png)

Play it: **https://krish123no.github.io/murder-mystery-game/**

You get three files. *Statements* is what each suspect says. *Logs* is what the house recorded —
cameras and door cards. *Forensics* is what the body shows. One rule holds the whole thing up:

> Innocent people never lie. The killer lies at least once.

Find the killer, the room and the weapon. You accuse once.

Nobody wrote these cases. There is no list of puzzles in the repository and no model is asked for
one. Each case comes out of a seed, the seed comes out of the date, and before a case is shown it
has been solved twice by two programs that do not share any logic. It is a static site: no server,
no account, no network call after the page loads.

## How a case is made

Backwards. The generator first decides what really happened — who was in which room at every hour,
who killed, where, when, with what. Then it writes down every true thing that could be said about
that night: each camera sighting, each door-card entry, what every innocent person could honestly
say, and the killer's alibi, which is false. That pool is several times bigger than any case needs.

Then it hands over as few as it can. Clues are added in a seeded order until the solver says the
only answer left is the true one, and then removed one at a time for as long as that stays so.
What survives is rated for difficulty, and if the rating is not the one asked for, the seed is
thrown away and the next one tried.

A case that small is a thin thing to read — one log line, and it is the one that matters. So true
clues are added back until the files look like files: a time of death, a second line from each
suspect, a few sightings that lead nowhere. Each one is only kept if it changes nothing: not the
answer, not the difficulty, and not the need for any clue that was already holding the answer up.
Those extra clues are marked `flavour` in the data, and the tests hold the two kinds to opposite
standards — take away any unmarked clue and the case breaks; take away any marked one and it does
not.

## Two solvers that have to agree

**The exact one does not search.** I expected to write backtracking. Then the shape of the problem
showed itself: once you fix who the killer is and when and where the murder happened, every
remaining constraint is about *one person*. "I saw Tara in the kitchen at ten", from someone
honest, pins the speaker and pins Tara, separately. Nothing ties two people's whole evenings
together. So each suspect is checked alone, as a walk through the house hour by hour, and the only
place two people meet is the killer's lie, which is a short list of "which one person would have
had to be somewhere else". It is exact and it is polynomial, and a case takes it a few
microseconds.

I did not trust that argument on its own, so there is a third solver in the tests that does it the
slow way — builds every night that could possibly have happened in a small house and asks of each
whether the clues allow it. The fast one gives the same answers on 600 random clue sets with lies
planted in them. Breaking the fast one on purpose, three different ways, fails that test every
time.

**The other one reasons like a player, and it is the one that explains.** It keeps a notebook of
who could have been where and applies steps in three strengths:

| Tier | What it takes | Example |
|---|---|---|
| 1 · easy | One statement against one piece of evidence | "I was in the garden with Arjun" — the camera has Arjun in the dining room |
| 2 · medium | A chain | The cellar door log puts Harish in the kitchen an hour earlier, where Leela says she was alone |
| 3 · hard | A supposition | Suppose Tara is innocent. Then she was in the conservatory at nine and the cellar at eleven, and there is no way to walk it |

A case is rated by the weakest set of steps that cracks it, and then by how far that reasoning
has to go. Hard and Impossible both need suppositions; what separates them is depth:

| Level | Reasoning | Steps, counting the working |
|---|---|---|
| Easy | one direct catch | about 5 |
| Medium | a chain | about 11 |
| Hard | suppositions | 25 to 45 |
| Impossible | suppositions, followed a long way | 50 to 90 |

Long chains are rare — about one hard case in eighty needs fifty steps — so for Hard and Impossible
the generator keeps trying seeds until the explanation lands in range. Impossible opens after a
player has solved three hard cases, so nobody's first case is a sixty-step one.

The steps it took are the "How it unravels" list you see after accusing — that list is not written
for the case, it *is* the solve. Two ideas from Bogaerts, Gamba and Guns's work on explaining logic
puzzles ([*Artificial Intelligence*, 2021](https://arxiv.org/abs/2006.06343)) shape it. The engine
takes the cheapest kind of step first and, when it has to suppose something, keeps the supposition
whose chain is shortest. And each supposition is told as one line — "Could Leela have done it? Each
of the four hours open to her leads to a contradiction" — with its working folded underneath, the
paper's nested explanations. An Impossible case of 54 steps reads as about thirty lines.

On Easy, Medium and Hard this second solver is as strong as the first. Over the run below it was
given 343,535 clue sets the exact solver had already called unique, and solved every one. On
Impossible it is not: the secret leaves it stuck on some, as the numbers below say, and the
generator throws those away.

## Story from the papers, logic from this repo

The murder-mystery papers this draws on — Mohr, Eger and Martens's
[*Eliminating the Impossible*](https://ceur-ws.org/Vol-2282/EXAG_113.pdf) (EXAG 2018) and
[*Mysterious Murder*](https://github.com/corinnaj/mysterious-murder) (IEEE CoG 2019) — are good at
story: characters with reasons, who act on them and hide things. They do not prove that a case has
one answer, grade its difficulty or explain it. This keeps their story and puts the proof under it.

**Everyone has a motive, and it does not decide anything.** Each suspect is dealt a motive — weak,
real or strong — with the house, before the killer is chosen. The innocent person with the strongest
one is placed in the next room at the hour of the murder: close enough to look guilty. The
explanation ends by saying whose reason mattered and whose did not. A test checks that accusing
whoever has the strongest motive does no better than a blind guess.

**On Impossible, someone innocent has a secret.** Something went missing that night, taken by one
innocent person alone in one room at one hour. They lie about that hour — so a caught lie is no
longer proof of murder until you know who the thief was. Both solvers carry the rule: the exact one
tries every way of handing the secret out, and agrees with a brute-force check on 600 random cases,
over a hundred of them with secrets; the reasoning one will not trust or accuse anyone over a
statement about a secret hour until it can show who the thief was, and says how it knows.

**Every case opens with a story, and the story is never evidence.** Who the victim was, why
everyone was in the house, the weather, how the evening went, and who found the body in the
morning. It is drawn from its own seed, apart from the one that builds the murder, so it cannot
move a clue, and a test checks it never names a suspect, a room or an hour. Each part walks round
its own list in a fixed shuffled order, one entry a day: a victim comes back after 64 days, never
sooner, and since the lists are all different lengths, never with the same story. Lines that
belong to a time of year (Diwali, the monsoon, the first cold) only turn up in their months.

## Three things that were not obvious

**More clues can mean more answers.** Normally a clue can only narrow things. But a statement is
also something its speaker might have lied in, so giving a suspect a new line can make them a
possible killer again — and a suspect who says nothing cannot be the killer at all. My first
generator found this out by producing "minimal" cases in which the killer was simply the only
person who had spoken. Every suspect now gets one line before anything else happens, and it never
leaves.

**"Still has one answer" is the wrong test for removing a clue.** Take away the killer's lie and
the true answer can disappear while a wrong one becomes the only survivor. One answer, and it is
the wrong one. Every check in the generator is "the answer is exactly the truth".

**A camera line is a sighting, not a head-count.** Because clues are handed out sparingly, "the
library camera has Kabir at ten" does not mean the library was otherwise empty. The game says so in
the rules and under the log, because the natural reading is the other one and a player who takes it
will be wrong through no fault of their own.

## The numbers

`npm run verify` generates 10,000 cases per difficulty (500 for Impossible, which is slow to
search) and re-checks each one from scratch. Last run 9 December 2026:

| | Easy | Medium | Hard | Impossible |
|---|---:|---:|---:|---:|
| Cases checked | 10,000 | 10,000 | 10,000 | 500 |
| Exactly one answer, the true one | 10,000 | 10,000 | 10,000 | 500 |
| Rated at the level asked for | 10,000 | 10,000 | 10,000 | 500 |
| Seeds tried per case, average | 7.77 | 6.10 | 22.29 | 100.96 |
| Seeds tried per case, worst | 92 | 83 | 279 | 674 |
| Time per case, average | 2.7 ms | 7.3 ms | 139 ms | 1.9 s |
| Time per case, worst | 111 ms | 76 ms | 1.8 s | 13.4 s |
| Clues in a case | 14.4 | 16.9 | 21.3 | 25.7 |
| …of which the answer depends on | 4.7 | 7.2 | 11.4 | 13.2 |

The seeds-per-case row is the one I would watch. Easy and medium throw away about six seeds in
seven because a pared-down clue set rarely leaves a direct contradiction lying around. Hard and
Impossible throw away far more, mostly for being too shallow: a case has to need 25 steps of
reasoning, or 50, and most seeds give fewer. That is why the site does not search on the
player's phone. `npm run precompute` finds every Hard and Impossible case through 2027 ahead of
time, and the phone builds only the seed that works.

Impossible seeds are also thrown away as *unrated*: 3,636 of the 50,480 tried. The exact solver
found one answer, but the step-by-step reasoner could not reach it. It supposes that a suspect is
innocent or guilty and follows that through, but it never supposes who the secret's thief is, so
a case that only opens once the thief is guessed is beyond it. Those cases are dropped, so every
Impossible case a player gets comes with an explanation they can follow. Without a secret, an
unrated case would mean the two solvers disagree, and the run fails. Times are from one laptop
and are there for scale, not as a benchmark.

## What the tests check

```bash
npm test
```

Over 1,000 seeds per difficulty: the answer is unique and true; every unmarked clue is needed and
no marked one is; the same seed gives a deep-equal case; the rating matches the tier; no innocent
statement is false, no evidence is false, and the killer has lied at least once.

Then the shortcuts. Over 150 real daily cases per difficulty, no simple rule of thumb may find the
killer much more often than a blind guess. Two used to: "whoever says the least" was right 85% of
the time on easy, and "whoever mentions the time of death" about twice as often as chance. The
generator now levels how much each suspect says and has the innocent ones talk about the murder
hour too.

Four more turned up later, and they were quieter. On its own each was only a little better than
chance: the killer was less often on camera, less often mentioned by the others, more often claimed
a room to themselves, and on hard was the one everyone mentioned. But a player who never reasoned
and just added them up was right 48% of the time on easy, against 25% blind, and 35% on impossible,
against 17%. They came from the extra true lines added to make a case read well: those lines kept
landing on the innocent. Now they are aimed at whoever is short, the killer included, and only up
to the middle, since a killer everyone mentions is as easy to spot as one nobody does. Added up
again: 27% against 25% on easy, 19% against 20% on medium, 19% against 17% on hard, 22% against
17% on impossible. The opposite of each rule of thumb is tested too.

`npm run shortcuts` prints the numbers for a whole year. `npm run leaks` checks the story: no name,
job, motive or sentence pattern turns up on the killer more often than on anyone else. Then the solver
on three hand-built cases — one unique, one ambiguous, one contradictory — and against brute force.

## Where it departs from the plan

I wrote a spec before writing code. Four things in it did not survive.

- **The solver has no backtracking.** The spec asked for backtracking with propagation. The
  per-person decomposition above is simpler and still exact.
- **The alibi is not always a bare "I was in R".** It also comes as "I was in R with Kabir" or "I
  was alone in R". A bare claim about a room with no camera cannot be caught by any single piece of
  evidence, which made tier 1 nearly impossible to generate.
- **A case does not start from nothing.** It starts from one line per suspect, for the reason under
  "more clues can mean more answers".
- **"Minimal" is tested as "breaks", not "gives more than one answer".** Removing the killer's lie
  can give zero answers, or one wrong one.

## What it does not do

- **The precomputed table has to be rebuilt when the generator changes.** Hard and Impossible
  cases are searched for, so each date's answer to the search is worked out ahead of time and
  shipped with the site. If the generator changes, `npm run precompute` must be run again; a test
  fails until it is. Dates past the end of the table still work, but are searched for on the
  player's phone, which can take several seconds on Impossible.
- **One attempt is a promise, not a lock.** The answer is in the page's memory and your result is
  in your own browser's storage. Clearing it gives you another go. For a daily puzzle I think that
  is the right trade against having a server, but it is not enforcement.
- **Explanations are long on purpose at the top.** Folding the suppositions keeps them readable,
  but an Impossible explanation is still a proof, and reads like one.
- **The statements are templates.** Three or four ways of saying each kind of thing. After a week
  you will recognise them. The openings last longer — 64 victims, 40 portraits, 34 occasions,
  34 evenings — but they are written lines, not generated ones, and a daily player will meet each
  of them again within a year or so.
- **The archive goes back to 1 January 2026, before the game existed.** Those dates have cases
  because every date does; nobody played them on the day.
- **Streaks and stats live in one browser.** A different device starts from zero.
- **I have not tested it with a screen reader.** The notebook and the tabs are buttons with labels
  and work from the keyboard, which is necessary and not the same thing.

## Run it

```bash
npm install
npm run dev                  # the game, on localhost
npm test                     # the properties, over 3,000 cases
npm run verify               # 10,000 cases per difficulty, a few minutes
npm run case -- 42 hard      # print one case and its solution in the terminal
```

## Layout

| Path | What is in it |
|---|---|
| `src/engine/solver.ts` | the exact solver |
| `src/engine/difficulty.ts` | the reasoning solver, the tiers, and the explained solution |
| `src/engine/generator.ts` | truth, pool, add, minimise, fill out |
| `src/engine/setting.ts` | the house, the cast, the weapons — one per date, shared by all four levels |
| `src/engine/render.ts` | clues and deductions into sentences |
| `src/engine/daily.ts` | date to seed, date to case number |
| `src/data/` | names, rooms and doors, weapons, sentence templates |
| `src/ui/` | the React app |
| `scripts/verify.ts` | the bulk check behind the table above |
| `tests/bruteforce.ts` | the slow solver the fast one is checked against |

The engine imports nothing from the browser and nothing from React, so it runs in Node for the
tests and the scripts. It never calls `Math.random`.

## Licence

Copyright © 2026 Krish Saxena. All rights reserved. Play it as much as you like; please do not copy
or republish the code.
