merge after fixes: PR #801 at 1a2b3c4, full

Findings

1. [Required, confirmed] The cap lets a third round start. Evidence: review-merge.sh:40, `--round 3`
   exits 0. Fix: refuse a round past 2.
2. [Optional] Name the persona in the log line.
3. [Required, unverified] No test reads a report without a verdict. Fix: add one.

Follow-ups: none
