# Trade Lab

Pick two teams, choose the players and future draft picks that move, and see rest-of-season value, lineup fit, category rank changes and the chance each side comes out ahead.

## How it works
- **Projection:** a per-game rate that blends this season (weighted by games played) with last season (worth `k = 4` games), times games left on the schedule and an availability estimate. In a backtest on 2026-27 it cut squared error 43% compared with last season's stats alone.
- **Uncertainty:** the backtest's typical relative error, combined across the players in the deal. The "chance A's side is worth more" is the normal CDF of the value difference over that uncertainty.
- **Fit:** only each team's best ten players count toward lineup value. In 9-category mode, ranks compare team per-game category totals.
- **Draft picks:** priced like the rest-of-season value of the Nth-ranked player (by round) above a replacement-level player, discounted per season of waiting, with wide uncertainty. These are assumptions you can edit on the page. Picks count toward market value only.

## Limits
Positions, waivers and streaming are ignored. Injuries to specific players are not known. Pick values are assumptions, not fitted.

Tests: `tests/trade.test.mjs`. Data: ESPN box scores via hoopR, built by `pipeline/`. Built with Claude Code.
