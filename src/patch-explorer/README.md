# Patch Budget Explorer

You can't patch everything. Set an effort budget and compare three strategies for choosing what to fix.


## What it does
- **Severity first:** patch the highest score until the hours run out (a CVSS-only policy).
- **Best value per hour:** rank by risk removed per hour of effort.
- **Optimal:** solve the 0/1 knapsack exactly with dynamic programming.

Drag the budget slider and the chart, the comparison cards and the list of chosen patches update live. A second slider changes how much extra weight known-exploited (KEV) findings carry.

## The data
The fleet is **synthetic**: 70 findings generated from a seed. The 14 tagged KEV use real CVE IDs and vendors from CISA's Known Exploited Vulnerabilities catalog (`data/kev_sample.json`); their hosts, effort and exposure are made up.

Risk = severity ÷ 10 × exposure (internet-facing 1.0, internal 0.5) × asset criticality (1–3) × KEV weight if known exploited.

## Code
- `model.js`: pure functions (no DOM): findings generator, three strategies, curves.
- `app.js`: rendering with plain SVG.
- `tests/patch-explorer/model.test.js`: checks that every strategy stays within budget, that optimal never loses to the others, and that the optimum curve matches `optimal()`.

```bash
npm run test:patch   # run the unit tests (from the repository root)
npm start            # serve the whole site on http://localhost:8000
```

This is the browser version of my Python Vulnerability Remediation Optimizer. Built by Logan Klein.

## How it was built
Built with Claude Code. The model, tests and (for KEV) the Python analysis are in this repository so you can read and run every step.
