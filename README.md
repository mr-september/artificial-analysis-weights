<div align="center">

# Open-weights: intelligence vs size

[Artificial Analysis](https://artificialanalysis.ai/) scores open-weights models on its Intelligence Index, but plots it against price and speed, not size. This site plots the index against **parameter count** for every open-weights model it scores, then shows which ones your GPU, RAM or unified memory can run. Unofficial: not affiliated with Artificial Analysis or Hugging Face.

[![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Live Demo](https://img.shields.io/badge/Demo-Live-brightgreen.svg)](https://mr-september.github.io/artificial-analysis-weights/)
[![Deploy](https://github.com/mr-september/artificial-analysis-weights/actions/workflows/pages.yml/badge.svg)](https://github.com/mr-september/artificial-analysis-weights/actions/workflows/pages.yml)
[![Data: Artificial Analysis](https://img.shields.io/badge/Data-Artificial%20Analysis-7c3aed.svg)](https://artificialanalysis.ai/)

**Intelligence vs size** · **What fits your hardware** · **Refreshed every 3 days**

### [Try it live](https://mr-september.github.io/artificial-analysis-weights/)

<a href="https://mr-september.github.io/artificial-analysis-weights/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/chart-dark.png">
    <img src="docs/screenshots/chart-light.png" alt="Artificial Analysis Intelligence Index against parameter count for open-weights models, with Claude Opus and GPT Astra as dashed reference lines" width="900">
  </picture>
</a>

</div>

---

## This fork: every index, every model

This fork (kroryan/artificial-analysis-weights) turns the site into a self-hosted hub for every Artificial Analysis index:

- **`index.html` – dashboard, organised like artificialanalysis.ai.** Vertical bar charts for the selected models: Intelligence, time and cost per task (headline trio); Intelligence Index; cost per task stacked by token type (with time and output-token tabs); intelligence vs cost / time / price / speed / release date with the attractive quadrant and Pareto frontier; Progress Index over time per lab; Omniscience, Openness, Progress, Index v1; Coding Agent Index (index, cost, run time); Safety Index (and vs intelligence, refusals vs compliance); Cyber Index (components, vs price); Decision Index (accuracy, vs cost per 1M tasks); capability-index rank table; one chart per benchmark; AA-PersonalityBench scores; speed and price. The default selection is always the **latest models of Anthropic, OpenAI, Google, Alibaba (Qwen), Kimi, Z AI (GLM) and DeepSeek**, recomputed from the data on every load (newest family per product tier). `?models=slug,slug` links work like AA's.
- **`indexes.html` – explorer:** any metric for any set of models, small multiples, free scatter, and a sortable table of all ~780 models (current and deprecated) with CSV export.
- **`weights.html` – the original open-weights intelligence-vs-size chart and "What should I run?"** (it was `index.html` upstream).
- **Scraper fix.** AA changed its leaderboard layout in November 2026 and the original `scrape_aa.py` returned no rows. `scripts/scrape_all.py` reads the new leaderboard, every model family listed in AA's sitemap (cached in `data/cache/`, refetched when a family changes or after 7 days, 30 for deprecated ones, 1.5 s between requests) and the Progress, Openness, Cyber, Safety, Decision, Coding Agent and Search API pages, and writes `data/all_models.json` plus the `aa_open.json` / `aa_closed.json` rows `update.py` still uses.
- **Old models, all sources.** Artificial Analysis drops old evaluations when it revises its indexes, so this fork rebuilds them: `scripts/archive_aa.py` parses the monthly Wayback Machine copies of AA's leaderboard and models pages since January 2024 (AA's own numbers for GPT-3.5, GPT-4, Claude 3, Llama 2… and every index version as published, shown in the dashboard's *time machine*); `scripts/epoch.py` imports Epoch AI's benchmarking hub (≈60 benchmarks back to GPT-2 and the Epoch Capabilities Index; CC BY 4.0, credit *Epoch AI, "Capabilities & benchmarking", epoch.ai/benchmarks*); `scripts/openllm.py` imports the Hugging Face Open LLM Leaderboard for official open-weights models. `scripts/external.py` merges them (AA archive by AA's model UUID, Open LLM by Hugging Face repo, Epoch by lab + normalised name + nearest release date) and records the source of every filled value.
- **Complete Artificial Analysis data.** AA's pages embed only ~27 models per chart in their HTML and load the complete dataset in the browser. `scripts/aa_browser.mjs` opens the public pages in headless Chromium (playwright-core, `cd scripts/browser && npm ci`) and keeps that dataset: all ~780 models with every index and evaluation (Cyber, Safety, GPQA, HLE, MMLU-Pro, MMMU-Pro, personality…). `scripts/aa_api.py` adds the official Data API when an API key is configured (`AA_API_KEY`; free tier: intelligence, capability indexes, prices, speed). Set the key from the **⚙ Settings** button of any page (accepted only from the local network; the key is stored server-side in `~/.config/aa-weights/aa.env`, mode 0600, never sent back to the browser), from Server Panel's config editor, or with `aa-weights set-api-key`. Attribution: data from Artificial Analysis.
- **Open catalogs and community leaderboards (no keys needed).** `scripts/catalogs.py` downloads [models.dev](https://models.dev) (first-party provider entries only: knowledge cutoff, context and output limits, modalities, list prices), [OpenRouter's public model list](https://openrouter.ai/api/v1/models) (context, modalities, Hugging Face repo of open models, prices), the official [LMArena leaderboard dataset](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset) (text, webdev, vision, search and document Elo; licenses), [LiveBench](https://livebench.ai) (no documented API: the site's own published CSV/JSON files; latest LiveBench 2.0 release with overall and category scores, plus the last release of the original suite for older models) and the [Aider polyglot leaderboard](https://aider.chat/docs/leaderboards/). `external.py` matches them by lab + normalised name and only fills values that are missing; arena scores go to the exact effort level, dated version and thinking mode they measured (an undated entry for a model with several dated versions is skipped rather than guessed). An optional Hugging Face token (`HF_TOKEN` in `~/.config/aa-weights/aa.env`, set from **⚙ Settings**, Server Panel's config editor or `aa-weights set-hf-token`) raises Hugging Face's rate limits.
- **Nothing is ever deleted.** A model that disappears from a source keeps its last data (flagged `gone`), a value a source stops publishing keeps its last value (marked in the charts), the archive file only grows, and a failed download keeps the previous files.
- **Self-hosting.** `python3 scripts/serve.py` serves only the site files on `0.0.0.0:8765` (`AAW_HOST` / `AAW_PORT`). `python3 scripts/update.py` refreshes everything; on the author's server a systemd timer runs it daily and Server Panel exposes start/stop, "Sync data now" and "Update code".

## What it shows

- **Intelligence vs parameters.** The Intelligence Index against total or active parameters, log or linear. The dashed line is the frontier: no smaller model scores higher. Frontier models are always shown, whichever model set you pick. A MoE's *active* parameters set its speed, its *total* parameters set its memory.
- **Lookup-table models** (n-gram or per-layer embedding tables, such as Qwen3.8-Flash-Next) appear as two linked points: the ring is the size without the tables, the filled dot the full size. The tables take memory but almost no bandwidth, so they can sit on SSD. The frontier uses the ring.
- **Closed models.** They publish no sizes, so the optional "Closed models" switch draws the latest model of each product tier at the leading closed labs as dashed score lines.
- **Two Intelligence Index versions.** Artificial Analysis replaced its index in late October 2026 (different components, roughly 0.5–0.7× the old scale) and has scored only a minority of older models on the new one. The default view is the old index, a frozen snapshot of 2026-10-25 (`data/models_v1.json`, never regenerated); the toggle switches to the new index (`data/models.json`, refreshed every 3 days, far fewer models). The scales are not comparable. On the v2 side, an "Estimate unscored" button adds the models Artificial Analysis has not scored on v2, with a score projected from their v1 score (least-squares v2 ≈ a·v1 + b·v1² over the models scored on both; residual SD about 1.2 index points, refitted on every refresh). Projected points are faint and dashed, frontier segments that rest on one are drawn fainter, they are never offered as a "what should I run" pick, and they are replaced by the real score as soon as Artificial Analysis publishes one.
- **Model sets.** Featured (hand-curated), Recent, Artificial Analysis's own picks, All, or choose models one by one.

## What should I run?

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/run-dark.png">
  <img src="docs/screenshots/run-light.png" alt="Hardware picker, a quadrant of coding versus knowledge strength against speed, and top picks for the chosen hardware" width="700">
</picture>
</div>

- **Pick your hardware:** GPU only, GPU plus system RAM, or unified memory; total VRAM, RAM size and precision. Weights fill VRAM, then RAM, then SSD if you allow it. A model counts as usable if a bandwidth estimate gives it a few tokens per second; the estimate is rough and not shown.
- **Precision.** On RTX 5000 / Blackwell, "4-bit" means NVFP4, elsewhere GGUF Q4_K_M. Artificial Analysis scored hosted endpoints, so quantized local copies will score lower.
- **Quadrant.** Horizontal: coding and agentic percentile minus knowledge and instruction-following percentile (Artificial Analysis has no creative-writing eval). Vertical: speed, approximated by fewer active parameters. Dot size: Intelligence Index. A ring marks models that nothing beats on both speed and intelligence.

## Where the data comes from

| What | Source |
|---|---|
| Scores, release dates, total and active parameters, model-picker defaults | Artificial Analysis leaderboard and model pages |
| Exact total sizes, stored sizes, repos, licenses | Hugging Face (safetensors headers); AA's figure is kept where the two differ by more than 8%, with a note |
| Lookup-table sizes, the Featured set | Hand-curated: `data/overrides.json`, `data/curated.json` |
| Hardware capacities and bandwidths | Rough representative values in `assets/hardware.js` |

A GitHub Action refreshes `data/` every three days and redeploys. It refuses to publish if a scrape returns under 80% of the previous model count, and its log lists recent open models that are not in the Featured set.

## Getting started

No build step: a static site, with stdlib-only Python for the data refresh.

```
python scripts/update.py        # refresh data (optional)
python -m http.server 8000      # then open http://localhost:8000
```

Open these via the local server; each prints PASS or FAIL:

- `tests/core.test.html`: fit and placement maths
- `tests/ui.test.html`: interactions
- `tests/responsive.test.html`: no overflow from 320 to 2560 px

```
index.html, assets/          the site (core.js: fit logic, hardware.js: presets, app.js: UI)
data/                        models.json (generated), curated.json and overrides.json (hand-edited), caches
docs/screenshots/            README images
scripts/                     scrape_aa.py, hf.py, update.py
.github/workflows/pages.yml  refresh and deploy
```

## Corrections and curation

- Wrong parameter count or missing lookup-table size: edit `data/overrides.json` (keyed by Artificial Analysis family id, for example `qwen3-8-flash-next`).
- Featured set and picker order: edit `data/curated.json`.
- Hardware numbers: `assets/hardware.js`. Fit logic: `assets/core.js`.

Pull requests welcome.

<div align="center">

## Support

Free and open source. If it saved you time, you can chip in toward its upkeep.

<a href="https://ko-fi.com/Q5Q11I49GI"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Ko-fi" height="32"></a>
<a href="https://liberapay.com/mr-september/donate"><img src="https://liberapay.com/assets/widgets/donate.svg" alt="Liberapay" height="32"></a>
<a href="https://www.paypal.com/donate/?hosted_button_id=WFXL2T42BBCRN"><img src="https://raw.githubusercontent.com/mr-september/central_automation_hub/refs/heads/main/bluePayPalbutton.svg" alt="PayPal" height="32"></a>
<a href="https://nowpayments.io/donation?api_key=5b5fabd5-2c33-4525-99a3-bf27f587780c"><img src="https://nowpayments.io/images/embeds/donation-button-black.svg" alt="Crypto donation button by NOWPayments" height="32"></a>

Stars, bug reports (wrong sizes, missing models) and suggestions for the Featured list help just as much.

</div>

## License and credits

The code and hand-curated files in this repository are [MIT](LICENSE) licensed. Benchmark data belongs to [Artificial Analysis](https://artificialanalysis.ai/); sizes and model metadata come from [Hugging Face](https://huggingface.co/). Please credit them if you reuse it, and follow their terms.
