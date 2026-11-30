# Cyber-Risk ROI Simulator

Which security controls pay for themselves? Switch controls on and off and see how a fictional company's yearly losses change.


## What it does
- Simulates 10,000 years of losses from four scenarios: phishing account takeover, ransomware, breach via an unpatched vulnerability, and insider or misdirected data.
- Shows the loss-exceedance curve (the chance that yearly losses exceed each amount) with and without the selected controls.
- Reports expected yearly loss, the 1-in-20 bad year, spend, and net benefit for any combination of five controls.
- Ranks each control on its own and finds the best bundle by checking all 32 combinations.

## Model
Events per year are Poisson; the cost of each event is lognormal. Controls multiply event frequency and/or event cost. Every run reuses the same random draws (common random numbers), so differences between runs come from the controls, not sampling noise.

**All inputs are illustrative assumptions for a fictional company, not measured data.** The scenario table in the page is editable.

## Code
- `sim.js`: pure model (no DOM). `app.js`: plain SVG rendering.
- `tests/risk-simulator/sim.test.js`: baseline mean vs the analytic expectation, deterministic output, controls never raise loss, all controls beat any single one, and best bundle really is best.

```bash
npm run test:risk   # run the unit tests (from the repository root)
npm start           # serve the whole site on http://localhost:8000
```

Built by Logan Klein.

## How it was built
Built with Claude Code. The model, tests and (for KEV) the Python analysis are in this repository so you can read and run every step.
