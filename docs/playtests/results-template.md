# Playtest results

Copy this to `docs/playtests/results.md` after the deadline ([protocol](playtest.md)). Use the
participants' codes only.

## Visits and metrics window (MUST-19)

<!-- prettier-ignore -->
| Code | First visit start–end | Second visit start–end | Hours away | Other visits |
| --- | --- | --- | --- | --- |
| P1 | | | | |
| P2 | | | | |
| P3 | | | | |

- **Metrics window:** `from` = **\_\_\_\_** to `to` = **\_\_\_\_** (the rule is in the protocol,
  "After the deadline"), exported with `supabase/snippets/metrics-export.sql` on **\_\_\_\_**.
- **Other traffic on production in the window:** (the admin's own play, deploys, anything else)
- **Production commits under test:**

## Per participant

For each of P1–P3: the goals reached and where they got stuck (the log and C7), the A1 answer and
its rating, the C5–C8 and D1–D4 answers, and the quotes that matter. Link the typed-up notes.

## Scores

<!-- prettier-ignore -->
| Code | A1 rating | U1 | U2 | F1 | F2 | SUS | C1 | C2 | C3 | C4 |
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
- **The farm loop and responsiveness:** from the goals reached, C1–C4 and C6–C8.
- **Limits:** nobody watched, so what they thought while playing and presses that did nothing are
  missing, and problems come from what they remembered and what the log shows. 3 participants find
  the frequent problems, not the rare ones (MUST-18 in `spec.md`), and the scores describe these 3
  people, not players in general. The client sends its reconciliation counts with its next request,
  so a participant's last actions may be missing from the rate.

Source for the severity scale: J. Nielsen, "Severity Ratings for Usability Problems", Nielsen Norman
Group, 1994.
