# Playtest protocol

One unattended playtest (MUST-18; admin, 22 Dec 2026): 3 participants who aren't on the project play
on production, <https://sunny-pastures.vercel.app>, in their own time, by a deadline. Nobody
watches. Each plays twice, at least 8 h apart: a first visit with a short list of goals, and the
return, where they answer what the farm tells them about the time away and whether it felt fair
(MUST-07.3), then the questionnaire, then open the same farm in another browser with a Google
account (MUST-20). The game shows no away summary (#1053): the farm shows it, with ripe crops and
goods waiting beside the building or pen that made them.

- **When:** the link goes out as soon as the build is signed off, by Wed 30 Dec 2026 if possible;
  the deadline is Sun 3 Jan 2027 at 20:00 (admin, 22 Dec 2026). The results are written on Mon 4
  Jan.
- **Build:** the production release v0.6.0, with the 15 Levels (#1533), built from `release` on the
  production Supabase project (#1354), with the onboarding hints (#1294) and the frozen rules
  versions (#1191). A merge to `main` reaches staging only, so it can't change the testers' game. If
  production isn't ready by the evening of Tue 29 Dec, the test runs on today's staging setup, and
  every step below that names production means staging.
- **Files:** [consent](consent.md) (form 1), [questionnaire](questionnaire.md) (form 2),
  [notes template](notes-template.md) (one per participant) and
  [results template](results-template.md).

## What is collected, and how

<!-- prettier-ignore -->
| What | Where it comes from |
| --- | --- |
| What they did and when, how long each visit was, and the hours away | The game's action log, with `supabase/snippets/playtest-export.sql` |
| How far they came, whether they linked Google, and in how many browsers they played | The same export |
| Latency, reconciliation rate and unlock curves (MUST-19) | `supabase/snippets/metrics-export.sql` |
| Consent | Form 1 |
| What they saw, understood and felt | Form 2 |

Each participant has a code (P1, P2 or P3), which they type as their display name in the game and in
both forms. That is what joins a farm to its answers. The admin's list of who has which code stays
off the repo.

**Not collected:** what they thought while playing, presses that did nothing or were refused, and a
visit where they opened the farm but did nothing. Form 2 asks where they got stuck instead.

## Before the link goes out

1. Walk through the whole flow on staging before the release, and check that after a few minutes
   away the farm shows what finished. Then release, wait for the release checks (#1354) to pass, and
   note the production commit.
2. While the link is out, release nothing and don't move the URL to another database: the farms
   would be gone. The hand-in release waits until after the deadline and the exports.
3. Check that production writes the metrics (`METRICS_ENABLED=true`, ADR-0007, "The playtest
   metrics"): after the trial run, production's `game.latency_samples` has new rows.
4. Check that the Google sign-in app is published ("In production"), not in Testing, where only the
   accounts on its test list can link, and that the end-to-end checks in #1251 pass on production.
5. Make the two forms from [consent](consent.md) and [questionnaire](questionnaire.md). Turn off
   collecting email addresses and requiring a sign-in, and make the code a required question.
6. Do a trial run on production with the code `TEST`: fill in both forms, play, and run the export
   for `TEST`.
7. Give each participant a code and send them the instructions, with their code filled in.

## Instructions to the participant

> Thank you for testing Sunny Pastures. Your code is **[P1]**. Please finish by **Sunday 3 January
> at 20:00**. You play twice, at least 8 hours apart. I'm testing the game, not you, so nothing you
> do can be wrong, and you can stop at any time.
>
> **1. First visit, about 20–30 minutes**
>
> - Read and answer the consent form: [form 1]
> - Open the game: <https://sunny-pastures.vercel.app>. Use a normal window, not a private one, on a
>   device you'll have for both visits.
> - When the game asks for your name, type your code, not your own name. If it doesn't ask, stop and
>   write to me.
> - Try to: grow and harvest something, feed an animal and collect what it makes, make something in
>   a building, fill an order, and reach the next level. If you get stuck, try for a couple of
>   minutes, then move on. Please don't ask me how: where you get stuck is what I need to know.
> - Before you leave, start as much as you can that will keep going while you're away.
>
> **2. A break of at least 8 hours.** Please don't open the game, not even to peek.
>
> **3. Second visit, about 20 minutes**
>
> - Open the questionnaire first: [form 2]. It tells you when to open the game.
> - Use the same device and browser as before, and don't clear its data in between: your farm is
>   kept there.
> - The last part is optional. It needs a second device or browser and a Google account.
>
> If something breaks, send me a message with your code and what happened.

## While it runs

- Halfway to the deadline, check which codes have answered form 1, and remind the others once.
- Don't explain a rule, a button or what the farm shows on return. If someone is blocked by a bug,
  help them past it and note it.

## After the deadline

- Run both exports on the production database, before the hand-in release, for the window from the
  first link sent to the deadline. Note anything else that played on production in it.
- Export the forms, then fill in one notes copy per participant: first what the log shows, then
  their answers. A code with two farms means they started over: use the one they returned to, and
  note it.
- Rate A1 against the log: what they started before leaving, and what they collected first on
  return.
- A participant who was away for less than 8 h still counts for the first visit. Report their hours,
  and leave their away answers out of the MUST-07.3 finding.
- Take the count #1251 asks for from the export: who linked Google, and in how many browsers they
  played.
- Score SUS as the questionnaire says, and fill in the results template.
- Once the project is graded, delete the forms' answers and the list of codes.
