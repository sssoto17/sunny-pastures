# Playtest results

Copy this to `docs/playtests/results.md` once the 3 participants have returned
([protocol](playtest.md)). Use participant IDs only. The spare (S1) goes in its own column or row,
marked as not one of the 3.

## Sessions and metrics window (MUST-19)

<!-- prettier-ignore -->
| ID | Session 1 start–end | Session 2 start–end | Hours away | Played in between? |
| --- | --- | --- | --- | --- |
| P1 | | | | |
| P2 | | | | |
| P3 | | | | |

- **Metrics window:** `from` = **\_\_\_\_** to `to` = **\_\_\_\_** (the rule is in the protocol,
  "After each session"), exported with `supabase/snippets/metrics-export.sql` on **\_\_\_\_**.
- **Other traffic on staging in the window:** (the admin's own play, deploys, anything else)
- **Staging commits under test:**

## Per participant

For each of P1–P3: the tasks done and where they got stuck, the A1 answer and its rating, the C5
answer, the D1–D4 answers, and the quotes that matter. Link the typed-up notes.

## Scores

<!-- prettier-ignore -->
| ID | A1 rating | U1 | U2 | F1 | F2 | SUS | C1 | C2 | C3 | C4 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | | | | | | | | | | |
| P2 | | | | | | | | | | |
| P3 | | | | | | | | | | |
| Median / range | | | | | | | | | | |

## Issues found

Severity, after Nielsen's ratings: **4** catastrophe (stops the player), **3** major (costs real
time or leads to a wrong belief, such as about what happened while away), **2** minor (slows them
down), **1** cosmetic. Count how many of the 3 met each issue.

<!-- prettier-ignore -->
| # | Issue | Seen by | Severity | Requirement | Follow-up issue |
| --- | --- | --- | --- | --- | --- |
| 1 | | | | | |

## What it means

- **MUST-07.3:** could they tell from the farm itself what happened while away, and did it feel
  fair?
- **MUST-20:** how many opened the same farm in another browser, where they found the option, and
  where they thought the farm was saved?
- **The farm loop and responsiveness:** from the tasks and C1–C4.
- **Limits:** 3 participants find the frequent problems, not the rare ones (MUST-18 in `spec.md`),
  and the scores describe these 3 people, not players in general. The client sends its
  reconciliation counts with its next request, so a participant's last actions may be missing from
  the rate.

Source for the severity scale: J. Nielsen, "Severity Ratings for Usability Problems", Nielsen Norman
Group, 1994.
