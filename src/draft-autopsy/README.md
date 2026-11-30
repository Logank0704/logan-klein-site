# Draft Autopsy

Paste a fantasy basketball draft (a CSV of `pick,team,player`) and every pick is graded against what its slot should have returned.

## How it works
- Each player gets a season value: fantasy points under a scoring preset you can edit, or summed z-scores in 9-category leagues.
- The **expected value of a slot** is the value of the player who finished at that rank among everyone drafted. A pick's **value over expected** is its player's value minus that, and team totals add them up.
- A team's score is its best ten players. **Grades** come from each team's total value over expected as a z-score across the league (A above +1.3, down to D below -1.2).
- **Left on the table** is a hindsight redraft: at each of a team's slots, take the best player still on the board at that point, then compare the two teams of ten.
- Name matching normalises accents, suffixes and punctuation. Players with no 2025-26 or 2026-27 box score are listed as not matched and left out.

## Run it
Open the page and press "Use demo league", or paste your own CSV. The Trade Lab can reuse the same rosters.

## Limits
Grades reflect results so far, so they move a lot early in a season. They measure production, not injuries or keepers.

Tests: `tests/autopsy.test.mjs`. Data: ESPN box scores via hoopR, built by `pipeline/`. Built with Claude Code.
