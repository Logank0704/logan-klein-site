# Injury Ripple

Pick an NBA game and who is sitting. The tool shows which teammates pick up minutes and production, how the opponent is affected, and what the shift is worth in fantasy points.

## How it works
- **Minutes:** the minutes a missing player normally plays are handed to teammates in proportion to a softmax over four features (baseline minutes, starter, same position group, deep bench), scaled by a fitted factor.
- **Other stats:** each stat follows from the minutes a player gains and his usual production per minute, with a fitted share per stat. For points, rebounds, assists and minutes the player's own with/without history is blended in, weighted by sample size.
- **Opponents:** a small opponent effect is added.
- `pipeline/fit.py` fits the parameters in Python. `pipeline/reference.py` is a plain reference implementation, and `src/injury-ripple/model.js` is the browser port. `tests/ripple_parity.test.mjs` checks that the two agree.

## Validation
Fit on 2025-26 box scores, tested on 227 held-out 2026-27 games (1,963 player rows), on games with at least 15 missing rotation minutes. Using "baseline plus predicted change" instead of baseline alone cut the squared error on minutes by 17.4%, with smaller gains on points (5.6%), rebounds (3.6%) and assists (2.8%). Predicted minute shifts correlated 0.24 with actual shifts. That is a modest signal, not a crystal ball, and the page says so.

## Data
ESPN box scores via the [hoopR / sportsdataverse](https://github.com/sportsdataverse/hoopR-nba-data) parquet files. `pipeline/` downloads and compacts them at build time, so the files the page loads (`core.json`, `base.json`, `pairs.json`) are not stored in git.

## Limits
Injuries to specific players are not predicted, only what happens if they sit. Lineup context such as back-to-backs and trades is not modelled.

Built with Claude Code.
