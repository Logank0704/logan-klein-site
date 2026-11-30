# Logan Klein: portfolio and interactive projects

Source for my personal site and the six interactive projects on it. Everything is plain JavaScript and SVG in the browser, backed by a small Python data pipeline. No framework, no tracking.

| Project | What it does | Folder |
|---|---|---|
| Patch Budget Explorer | Drag a patching budget and compare three strategies for choosing what to fix | [`src/patch-explorer`](src/patch-explorer) |
| KEV time-to-listing | How fast do exploited CVEs reach CISA's KEV catalog? Python analysis with bootstrap intervals | [`src/kev`](src/kev), [`analysis/kev`](analysis/kev) |
| Cyber-Risk ROI Simulator | Monte Carlo model of yearly losses with security controls switched on and off | [`src/risk-simulator`](src/risk-simulator) |
| Injury Ripple | Who gains minutes and fantasy points when an NBA player sits | [`src/injury-ripple`](src/injury-ripple) |
| Draft Autopsy | Grade every pick of a fantasy basketball draft against its slot | [`src/draft-autopsy`](src/draft-autopsy) |
| Trade Lab | Fairness and lineup fit of a fantasy trade, with uncertainty | [`src/trade-lab`](src/trade-lab) |

Each folder has its own README with the method and its limits. Other repositories: [VigilAI](https://github.com/Logank0704/vigil-ai) and [Encrypted File Manager](https://github.com/Logank0704/encrypted-file-manager).

## Layout
```
src/          the static site (homepage, one folder per project, shared lab/ code)
pipeline/     Python build step: downloads NBA box scores, fits the models, writes the JSON the pages load
analysis/kev/ the KEV fetch and analysis scripts and data
tests/        unit tests (Node) for the models
```

## Run it
```bash
npm test      # unit tests for the standalone models (patch explorer, risk simulator)
npm start     # serve src/ on http://localhost:8000
```
The three NBA tools need their data files, which are generated rather than committed:
```bash
pip install numpy pandas pyarrow scipy
npm run build    # installs the Python packages, downloads hoopR box scores, builds src/lab and src/injury-ripple JSON, then updates the homepage
npm run test:lab # tests that use the generated data
```
Deployed on Vercel with the same build command (see `vercel.json` and the project settings).

## Data and honesty
The patch and risk tools use synthetic or assumed inputs and say so on the page. The NBA tools use real ESPN box scores via [hoopR](https://github.com/sportsdataverse/hoopR-nba-data). Every project states its limits. Built with Claude Code; I wrote the questions, checked the results and own the conclusions.
