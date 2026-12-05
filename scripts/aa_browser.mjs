// Full Artificial Analysis dataset through a headless browser.
//
// AA's pages embed only ~27 models per chart in their HTML; the browser then loads the complete dataset (every model, every
// evaluation) and renders the charts from it. This opens the public pages in headless Chromium exactly like a visitor, and
// keeps the JSON the page itself parses: the model catalogue (all ~780 models, ~120 fields each: every index and benchmark,
// prices, speed), the Coding Agent results and the Decision Index contestants. Output: data/cache/aa_browser.json.
//
// Usage: node scripts/aa_browser.mjs   (env: AAW_CHROMIUM = path to a Chromium binary; default: newest ~/.cache/ms-playwright)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, 'browser', 'package.json'));
const { chromium } = require('playwright-core');
const OUT = path.join(here, '..', 'data', 'cache', 'aa_browser.json');
const BASE = 'https://artificialanalysis.ai';
const PAGES = ['/evaluations/artificial-analysis-cyber-index', '/agents/coding-agents', '/evaluations/artificial-analysis-decision-index'];

function chromiumPath() {
  if (process.env.AAW_CHROMIUM) return process.env.AAW_CHROMIUM;
  const root = path.join(os.homedir(), '.cache', 'ms-playwright');
  const dirs = fs.existsSync(root) ? fs.readdirSync(root).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => +b.split('-')[1] - +a.split('-')[1]) : [];
  for (const d of dirs) { const p = path.join(root, d, 'chrome-linux64', 'chrome'); if (fs.existsSync(p)) return p; }
  return undefined;  // let playwright try its own default
}

// walk any JSON value, calling fn on every object
function walk(v, fn, depth = 0) {
  if (!v || typeof v !== 'object' || depth > 12) return;
  if (Array.isArray(v)) { for (const x of v) walk(x, fn, depth + 1); return; }
  fn(v);
  for (const k in v) walk(v[k], fn, depth + 1);
}

const browser = await chromium.launch({ executablePath: chromiumPath() });
const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 (aa-weights data refresh)' });
await ctx.addInitScript(() => {
  window.__aaw = [];
  const parse = JSON.parse;
  JSON.parse = function (text, reviver) { const v = parse.call(this, text, reviver); if (typeof text === 'string' && text.length > 20000) window.__aaw.push(text); return v; };
});
const models = new Map(), agents = new Map(), decision = new Map();
for (const p of PAGES) {
  const page = await ctx.newPage();
  try {
    await page.goto(BASE + p, { waitUntil: 'networkidle', timeout: 120000 });
    await page.waitForTimeout(3000);
    const texts = await page.evaluate(() => window.__aaw);
    for (const t of texts) {
      let v; try { v = JSON.parse(t); } catch { continue; }
      walk(v, o => {
        if (typeof o.id === 'string' && typeof o.slug === 'string' && o.creator && 'isOpenWeights' in o) {
          const prev = models.get(o.id);
          if (!prev || Object.keys(o).length > Object.keys(prev).length) models.set(o.id, o);
        } else if (o.agentName && 'indexScore' in o) agents.set(o.id || o.displayLabel, o);
        else if (o.contestantSlug && 'indexScore' in o) decision.set(o.contestantSlug, o);
      });
    }
    console.error(`${p}: ${models.size} models, ${agents.size} agent runs, ${decision.size} decision contestants so far`);
  } catch (e) {
    console.error(`${p} failed: ${e.message}`);
  } finally {
    await page.close();
  }
}
await browser.close();
if (models.size < 100) { console.error(`only ${models.size} models captured; not writing`); process.exit(1); }
// drop the heaviest per-question breakdowns we never display
const slim = [...models.values()].map(m => {
  const o = { ...m };
  for (const k of Object.keys(o)) if (/(Breakdown|ByPartition|ByDomain|ByLanguage|TokenCounts|RefusalSources)$/.test(k) && k !== 'personalityBenchBreakdown') delete o[k];
  return o;
});
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const tmp = OUT + '.tmp';
fs.writeFileSync(tmp, JSON.stringify({ fetched: new Date().toISOString(), models: slim, codingAgents: [...agents.values()], decision: [...decision.values()] }));
fs.renameSync(tmp, OUT);
console.error(`aa_browser.json: ${slim.length} models, ${agents.size} agent runs, ${decision.size} decision contestants`);
