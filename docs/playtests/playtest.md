# Playtest protocol

One unattended, open playtest (MUST-18; admin, 27 Dec 2026). Anyone aged 15 or older with the link
can take part: the admin sends it to people they know and posts it on social media. Participants
play on production, <https://sunny-pastures.vercel.app>, in their own time, by a deadline. Nobody
watches, and nobody has promised to come back. Two visits are asked for, at least 2 h apart, and
each has its own form, so a person who never returns still counts for the first visit.

- **When:** from the day the release is live on production until Sun 3 Jan 2027 at 20:00. The
  results are written on Mon 4 Jan.
- **Build:** the production release v0.6.4, with the 15 Levels (#1533), built from `release` on the
  production Supabase project (#1354). A merge to `main` reaches staging only, so it can't change
  the testers' game.
- **Files:** [consent](consent.md) and [questionnaire](questionnaire.md) (the text of both forms),
  [notes template](notes-template.md) and [results template](results-template.md).

## The two forms

<!-- prettier-ignore -->
| Form | When | Time | What it asks |
| --- | --- | --- | --- |
| 1 | After the first visit | 5 min | Farm name, age and consent, device, whether they know the admin, where they got stuck, C1–C4, SUS, and the other-browser questions (MUST-20) |
| 2 | On return, opened before the game | 2 min | Farm name, what the farm shows about the time away (MUST-07.3), U1–U2, F1–F2, and what would bring them back |

**Matching.** Participants make up a farm name with a number, such as BlueCow47, type it as their
display name in the game, and give it in both forms. If two farms share a name, use the one whose
last action comes shortly before form 1 was sent. If that doesn't settle it, use only the form
answers. A name that matches no farm keeps its form answers too, without a log.

**Whose data is used.** A farm's own log is read only if form 1 gives its name and agrees. Everyone
else who plays counts only in the totals the privacy policy describes (MUST-19). An answer to form 2
without a form 1 is left out.

## Before the link goes out

1. Walk through the flow on staging, release, and wait for the release checks (#1354). Note the
   production commit.
2. Check the Google sign-in on production (#1251).
3. Make the two forms, and open both links in a private window.
4. Do a trial run on production with the farm name `TEST`: play, fill in both forms, run the export
   for `TEST`, and check that `game.latency_samples` has new rows.
5. Note the time, then send the personal messages and the public post.

## The messages

The personal message and the public post, also sent in Danish. The two links are filled in.

```text
Hi! My bachelor project, the farm game Sunny Pastures, is ready to test. Would you play it twice before Sunday 3 January at 20:00? The first visit takes about 25 minutes, the second about 10. You need to be 15 or older.

1. First visit
- Open https://sunny-pastures.vercel.app in Safari, Chrome or another normal browser, not a private window. If the link opens inside Messenger or Instagram, choose "Open in browser" first.
- When the game asks for your name, make one up with a number at the end, such as BlueCow47. Don't use your real name, and write it down.
- Play for about 20 minutes. Try to harvest something, feed an animal, make something in a building, fill an order and level up twice.
- After your second level-up, keep your farm and open it on your phone or another browser. (Optional. It needs a Google account.)
- Before you leave, start as much as you can.
- Answer this, even if you stopped early (5 min): [form 1]

2. Wait at least 2 hours
2 to 6 hours is fine, and the next day works too. Please don't look at the farm in between.

3. Second visit
- Open this form BEFORE the game: [form 2]
- Use the same browser as last time.

I'm testing the game, not you. If you get stuck, please don't ask me how: write it in the form instead. If something really breaks, do message me. The game stores what you do on your farm, and I only use it in the project if you say yes in the form. Thank you!
```

```text
I made a cosy farm game for my bachelor project, and I'm looking for people to try it 🐄🌾🍞

Sunny Pastures runs in your browser, is free and needs no account. Grow wheat, feed animals, bake bread, then come back later and see what your farm made while you were away.

How to join (15 or older, by Sunday 3 January at 20:00, Danish time):
1. Play for about 20 minutes: https://sunny-pastures.vercel.app
   Open the link in Safari or Chrome, not inside this app. Make up a name with a number, such as BlueCow47, and write it down.
   After your second level-up, keep your farm and open it on your phone or another browser (optional, needs a Google account).
2. Answer 5 minutes of questions: [form 1]
3. Come back after at least 2 hours (the next day is fine too), and open this form before the game: [form 2]

If you only have time for steps 1 and 2, that still helps a lot. The game stores what you do on your farm, and I only use it in the project if you say yes in the form. Please share!
```

## While it runs

- Release nothing, and don't move the address to another database: the farms would be gone.
- New art for the goods may be uploaded meanwhile, since it needs no release. Note when.
- Play on staging only, so production holds no farms of your own in the metrics window.
- Once a day, look at Supabase's and Vercel's usage pages. If something floods the game, take the
  post down first.
- Don't explain a rule, a button or what the farm shows on return. If a bug blocks someone, help
  them past it and note it.
- On Sat 2 Jan, remind people under the post of the second visit.

## After the deadline

- List the farm names from form 1, without spaces around the commas, and run `playtest-export.sql`
  with them. Run `metrics-export.sql` from the time the link was sent to the deadline. Both run
  before the hand-in release.
- Rate each A1 against the log: what they started before leaving, and what they collected first on
  return.
- Someone who was away for less than 2 h still counts for the first visit. Leave their away answers
  out of the MUST-07.3 finding.
- Take #1251's counts from the export: who linked Google, and in how many browsers they played.
- Once the project is graded, delete the forms' answers.

## What counts as a result

There is no required number. The test is formative: it looks for problems to fix, not for a score to
prove. By Nielsen's average, 5 people find about 85 % of the usability problems, so 5 first visits
is the aim, and more is welcome (MUST-18 in `spec.md`).

<!-- prettier-ignore -->
| Answers | What the results say |
| --- | --- |
| 5 or more first visits | The problems found and how many met each. C1–C4 as medians with the range |
| 1–4 first visits | Each person described on their own. Frequent problems may be missing |
| 12 or more SUS answers | A mean with its spread. Below 12, the single scores and the range only |
| 3 or more valid returns | The MUST-07.3 finding: how many could tell what happened, and whether it felt fair |
| 1–2 valid returns | Those returns as single cases, not a finding |
| No valid returns | MUST-07.3 was not tested with players. The report says so, and rests on the automated tests and the admin's own return on staging (#613) |
| No first visits | MUST-18 is not met. The report says so, and gives only the totals from MUST-19 |

Also report, whatever the numbers: how many farms were opened while the link was out, how many
people answered each form, and how many of the farms in form 1 came back after 2 h or more, answer
or not. Give the valid returns in two bands, 2–8 h and 8 h or more, so the longer ones can be looked
at on their own. The band comes from the log, not from what people say.

**Limits to state:** participants chose to take part, and some know the admin, so answers may be
kinder than a stranger's. Form 1 asks, so the two groups can be told apart. Nobody watched, so
problems come from what people remember and what the log shows. A return rate from people who were
asked to return says nothing about ordinary players.
