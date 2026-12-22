# Playtest protocol

One combined playtest (MUST-18; admin, 13 Dec 2026, #968): 3 participants who aren't on the project,
each in two sessions. Session 1 is a think-aloud test in person, 20–30 min, that ends with
production running. After at least 8 h away, session 2 is the return, remote on the staging URL:
what the player can tell from the farm itself about what happened while they were away, and whether
it felt fair (MUST-07.3), then the questionnaire, then opening the same farm in another browser with
a Google account (MUST-20). The game shows no away summary (#1053): the farm shows it, with ripe
crops and goods waiting beside the building or pen that made them.

- **When:** session 1 on Wed 16 Dec 2026 at the admin's school (Thu 17 or Fri 18 Dec as a fallback);
  session 2 that evening or the next day, at least 8 h later. A spare participant on 25 Dec runs the
  same protocol but doesn't count toward the 3.
- **Build:** whatever is on staging on Tue 15 Dec evening, after the admin's walk-through.
- **Files:** [consent](consent.md), [questionnaire](questionnaire.md),
  [notes template](notes-template.md) (one copy per participant) and
  [results template](results-template.md).

## Before the day

1. Walk through the whole flow on staging (Tue 15 Dec), and check that after a few minutes away the
   farm shows what finished: ripe crops, and goods waiting beside their building or pen. Note the
   staging commit in each participant's notes.
2. Check that staging writes the metrics (`METRICS_ENABLED=true`, ADR-0007, "The playtest metrics"),
   so the export covers the sessions.
3. Check that the Google sign-in app is published ("In production"), not in Testing, where only the
   accounts on its test list can link, and that the end-to-end checks in #1251 pass on staging.
4. Give each participant an ID, P1 to P3 (S1 for the spare). Only the signed consent forms link the
   ID to a name, and they stay off the repo.
5. Print the consent form and one notes copy per participant; have a clock that shows the minutes.

## Setup, per participant

- **Their own device and browser.** The game signs in anonymously and keeps the farm in that browser
  only: a new browser, a private window or cleared site data starts a new farm, and unless the farm
  is linked to a Google account there is no way back to the old one. So session 1 runs in the
  browser they will use at home for session 2, in a normal window, never a private one.
- **A fresh farm.** If they have opened the staging URL before in that browser, clear its site data
  first, so the sign-in is new and anonymous.
- **For the last task of session 2:** a second device or browser, and a Google account they are
  willing to use. Ask when you book, and say that it's optional.
- Consent is signed before anything is recorded. Write every session's start and end time in the
  notes, to the minute, with the offset (`2026-12-16 10:05 +01:00`): the metrics window comes from
  them.

## Facilitator script

Say, in your own words but covering each point:

> Thanks for helping. I'm testing the game, not you: nothing you do can be wrong, and if something
> is hard, that's what I need to find. Please think aloud while you play: say what you're looking
> at, what you expect to happen and what surprises you. I won't help with the game itself, because I
> want to see what you'd do alone, but you can stop at any time.

**Think-aloud prompt** when they go quiet for about 10 seconds: "What are you thinking now?" or
"What are you looking for?". Nothing more leading.

Don't:

- name a button, a menu or where something is, or say whether an action was right;
- explain a rule of the game or what the farm shows on return, during either session;
- answer "what should I do?" with anything but "what would you try?"; after about 2 minutes stuck,
  note it, then move them to the next task with its goal only.

Do note: what they try, where they hesitate or misread, quotes, and errors or anything that jumped
back after they acted. Mark each issue with a severity later (results template).

## Session 1: think-aloud (20–30 min)

Read each task as a goal. The order follows the farm loop; skip a task that the build under test
doesn't offer yet, and note that it was skipped.

1. Start a farm and look around: "Tell me what you think this game is about."
2. Plant a crop and harvest it.
3. Feed an animal and collect what it makes.
4. Make something in a production building.
5. Fill an order for a customer.
6. Reach the next level, or get as close as you can.
7. **Last task:** "You're about to leave for the day. Start as much as you can that will keep going
   while you're away." Note what they started.

If the game offers to keep the farm (it asks once, after the second level-up) or they find the
Google button themselves, let them choose, and note where they found it and what they did. Don't
suggest linking in this session.

Write the end time once they close the game.

## The away instruction

Read it out, and hand it over in writing with the staging URL:

> Please don't open the game again for at least 8 hours, not even to peek. Then open it on the same
> device and in the same browser as today, at a time we agree. We'll talk for about 20 minutes while
> you play.

Agree the time of session 2 and how you'll talk (a call with screen sharing is best; a call without
it works). Note the earliest allowed start: session 1's end plus 8 h.

## Session 2: the return (remote, about 20 min)

1. Note the start time. Ask them to open the game and think aloud, as in session 1.
2. Once they have looked at the farm, ask the away questions (A1–A2 in the
   [questionnaire](questionnaire.md)) before they act on it. Compare their answer with the farm's
   actual state at return (what is ripe, what goods wait beside which building or pen), note that
   state, and note what they got right, partly right or wrong.
3. Let them play for 5 minutes: "Carry on as you would if you had just come back."
4. Ask them to fill in the questionnaire: the understanding and fairness scale, then SUS, then the
   custom questions. Read it out on a call without screen sharing.
5. **Another browser (MUST-20), after the questionnaire,** so that trouble with a sign-in doesn't
   colour those answers. Give the goal only: "You'd like to play this same farm on your phone, or in
   another browser. See if you can." Note where they looked, whether the same farm opened, and where
   they got stuck. Skip it if they have no Google account or would rather not use one, and note
   that. If they linked in session 1, they only open the farm in the other browser. Then ask part D
   of the questionnaire. Never write down their email address, and ask them not to share the screen
   while they sign in.
6. Close: "Is there anything else you want to tell me?" Note the end time.

If they played during the 8 h anyway, carry on, but note it: the farm then shows only what changed
since their last action on it.

## After each session

- Type up the notes within a day, under the participant ID only.
- Score SUS as the questionnaire says, and fill in the results template once all 3 have returned.
- Export the metrics for the window (MUST-19) with `supabase/snippets/metrics-export.sql`: `from` is
  the earliest session 1 start, `to` the latest session 2 end plus 1 minute. Note in the results
  anything else that played on staging in that window. The spare (S1) gets a window of its own.
- Take the counts #1251 asks for, read-only: Google identities per user, and sessions per user with
  their browser type. Copy numbers only, never an address, a name or an id.
