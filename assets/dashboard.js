/* Dashboard: AA-style sections (vertical bars, stacked cost, scatter, progress lines, agents, safety, cyber, decision,
   capability ranks, benchmark and personality grids) for the selected models. Default selection: the latest models of the
   major labs, recomputed from the data on every load. */
(async function () {
  const $ = s => document.querySelector(s);
  const { vbar, scatter, lines, esc, fix } = window.Charts;
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };

  let data;
  try { data = await (await fetch('data/all_models.json', { cache: 'no-cache' })).json(); }
  catch (e) { $('#picker').insertAdjacentHTML('beforeend', '<p class="empty">Could not load data/all_models.json. Run the sync first.</p>'); return; }
  const ALL = data.models, byId = new Map(ALL.map(m => [m.id, m])), bySlug = new Map(ALL.map(m => [m.slug, m]));
  const day = 864e5, ts = d => (d ? Date.parse(d) : null);
  $('#updated').textContent = `Data synced ${data.generated.replace('T', ' ').replace('Z', ' UTC')} · ${data.count} models · ${data.indexes.length} indexes · ${data.benchmarks.length} benchmarks`;

  // ------------------------------------------------------------ formatting
  const f1 = v => (Math.abs(v) >= 100 ? Math.round(v) : +v.toFixed(1)).toString();
  const usd = v => (v >= 100 ? '$' + Math.round(v) : v >= 10 ? '$' + v.toFixed(1) : v >= 1 ? '$' + v.toFixed(2) : v >= 0.01 ? '$' + v.toFixed(3) : '$' + v.toPrecision(2));
  const dur = s => (s >= 3600 ? +(s / 3600).toFixed(1) + 'h' : s >= 90 ? Math.round(s / 60) + 'm' : Math.round(s) + 's');
  const tok = v => (v >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'k' : String(Math.round(v)));
  const pct = v => f1(v) + '%';
  const aaUrl = m => `https://artificialanalysis.ai/models/${m.family}`;
  const openAA = d => { const m = d.m || (d.id && byId.get(d.id)); if (m) window.open(aaUrl(m), '_blank', 'noopener'); };
  const sub = m => `${m.creator} · ${m.open ? 'open weights' : 'proprietary'}${m.released ? ' · ' + m.released : ''}${m.deprecated ? ' · deprecated' : ''}${m.gone ? ' · removed from AA (last seen ' + m.lastSeen + ')' : ''}`;
  const famOf = new Map(); for (const m of ALL) { if (!famOf.has(m.family)) famOf.set(m.family, []); famOf.get(m.family).push(m); }
  // "model line": the same model across dated snapshots and effort levels (GPT-3.5 Turbo / (0613) / (0125); GPT-4o May / Aug / Nov...)
  const LINE_DROP = new Set('max xhigh high medium low minimal reasoning non adaptive default fallback thinking preview latest'.split(' '));
  const labKey = c => (c || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ')[0];
  const lineKey = m => labKey(m.creator) + '|' + (m.name || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/'\d\d/g, ' ').match(/[a-z]+|\d+(?:\.\d+)?/g)?.filter(t => !LINE_DROP.has(t)).join(' ');
  const lineOf = new Map(); for (const m of ALL) { const k = lineKey(m); if (!lineOf.has(k)) lineOf.set(k, []); lineOf.get(k).push(m); }
  const richness = m => Object.keys(m.idx).length + Object.keys(m.bench).length;
  const nearby = m => {  // same family first, then the same model line, nearest release date first
    const fam = (famOf.get(m.family) || []).filter(o => o !== m);
    const t = ts(m.released) || 0;
    const line = (lineOf.get(lineKey(m)) || []).filter(o => o !== m && o.family !== m.family).sort((a, b) => Math.abs((ts(a.released) || 0) - t) - Math.abs((ts(b.released) || 0) - t));
    return fam.concat(line);
  };
  /** v may be a getter: then a missing value falls back to another effort level of the same model (flagged, drawn faint with *). */
  const item = (m, v, extra = {}) => {
    if (typeof v !== 'function') return { id: m.id, m, label: m.short, name: m.name, sub: sub(m), color: m.color, v, ...extra };
    let val = v(m), alt = null;
    if (val == null) for (const o of nearby(m)) { if (v(o) != null) { val = v(o); alt = o; break; } }
    const from = (alt || m).src && extra.key ? (alt || m).src[extra.key] : null;  // where a value came from when it is not live AA data
    const kept = from && from.startsWith('kept');
    const note = (alt ? ` · value from ${alt.name}${alt.family === m.family ? ' (another effort level)' : ' (another version of the same model)'}` : '') + (from ? ` · source: ${from}` : '');
    return { id: m.id, m, label: m.short, name: m.name, sub: sub(m) + note, color: m.color, v: val, faint: !!alt || !!kept, ...extra };
  };

  // ------------------------------------------------------------ default selection: latest models of the major labs
  const scored = m => m.idx.intelligence != null || m.idx.progress != null || Object.keys(m.bench).length > 3;
  const DEFAULTS = window.latestDefaults(ALL);
  const resolve = s => bySlug.get(s) || ALL.find(m => m.family === s && !m.deprecated) || ALL.find(m => m.family === s);

  let preset = store.get('aad-preset', 'latest'), custom = store.get('aad-custom', null);
  const urlModels = new URLSearchParams(location.search).get('models');
  if (urlModels) { preset = 'custom'; custom = urlModels.split(',').map(s => resolve(s.trim())).filter(Boolean).map(m => m.id); }
  const PRESETS = [['latest', 'Latest from each lab'], ['latestOpen', 'Latest open weights'], ['top', 'Top 20 by intelligence'], ['topOpen', 'Top 20 open weights'], ['custom', 'Custom']];
  function selIds() {
    if (preset === 'custom' && custom) return custom.filter(id => byId.has(id));
    if (preset === 'top') return ALL.filter(m => !m.deprecated && m.idx.intelligence != null).sort((a, b) => b.idx.intelligence - a.idx.intelligence).slice(0, 20).map(m => m.id);
    if (preset === 'topOpen') {  // best open-weights models, one per model family (its highest-scoring effort level)
      const fams = new Map();
      for (const m of ALL) if (m.open && !m.deprecated && m.idx.intelligence != null) { const c = fams.get(m.family); if (!c || m.idx.intelligence > c.idx.intelligence) fams.set(m.family, m); }
      return [...fams.values()].sort((a, b) => b.idx.intelligence - a.idx.intelligence).slice(0, 20).map(m => m.id);
    }
    if (preset === 'latestOpen') {
      const open = ALL.filter(m => m.open && !m.deprecated && m.released && m.idx.intelligence != null);
      const fams = new Map(); for (const m of open) { const c = fams.get(m.family); if (!c || m.idx.intelligence > c.idx.intelligence) fams.set(m.family, m); }
      const newest = Math.max(...[...fams.values()].map(m => ts(m.released)));
      return [...fams.values()].filter(m => ts(m.released) >= newest - 90 * day).sort((a, b) => b.idx.intelligence - a.idx.intelligence).slice(0, 16).map(m => m.id);
    }
    return DEFAULTS;
  }
  const selected = () => selIds().map(id => byId.get(id)).filter(Boolean);
  const setCustom = ids => { custom = ids; preset = 'custom'; store.set('aad-custom', ids); store.set('aad-preset', preset); drawAll(); };

  // ------------------------------------------------------------ picker
  function seg(el, opts, cur, on) {
    el.innerHTML = opts.map(([k, l]) => `<button data-k="${k}" aria-pressed="${k === cur}">${esc(l)}</button>`).join('');
    el.querySelectorAll('button').forEach(b => b.onclick = () => on(b.dataset.k));
  }
  function drawPicker() {
    seg($('#presets'), PRESETS, preset, k => { if (k === 'custom' && !custom) custom = selIds(); preset = k; store.set('aad-preset', k); drawAll(); });
    const sel = selected();
    $('#selchips').innerHTML = `<span class="note cnt">${sel.length} selected</span>` + sel.map(m => `<span class="mc" title="${esc(m.name)}"><i style="background:${fix(m.color)}"></i>${esc(m.short)}<button data-x="${m.id}" aria-label="Remove">×</button></span>`).join('');
    $('#selchips').querySelectorAll('button[data-x]').forEach(b => b.onclick = () => setCustom(selIds().filter(i => i !== b.dataset.x)));
  }
  function drawPickList() {
    const panel = $('#pickPanel'), q = (panel.querySelector('input[type=search]').value || '').toLowerCase(), dep = panel.querySelector('#pkDep').checked;
    const ids = new Set(selIds());
    const list = ALL.filter(m => (dep || !m.deprecated || ids.has(m.id)) && (!q || (m.name + ' ' + m.creator + ' ' + m.slug).toLowerCase().includes(q)));
    const groups = new Map();
    for (const m of list.sort((a, b) => (ts(b.released) || 0) - (ts(a.released) || 0))) { if (!groups.has(m.creator)) groups.set(m.creator, []); groups.get(m.creator).push(m); }
    const order = [...groups.keys()].sort((a, b) => Math.max(...groups.get(b).map(m => m.idx.intelligence ?? -1)) - Math.max(...groups.get(a).map(m => m.idx.intelligence ?? -1)));
    panel.querySelector('.list').innerHTML = order.map(c => `<div class="lab">${esc(c)}</div>` + groups.get(c).map(m => `<label class="it"><input type="checkbox" data-id="${m.id}" ${ids.has(m.id) ? 'checked' : ''}> ${esc(m.name)}${m.open ? ' <span class="tag">open</span>' : ''}${m.deprecated ? ' <span class="tag">deprecated</span>' : ''}${m.gone ? ' <span class="tag">removed from AA</span>' : ''}<span class="ix">${richness(m)} metrics · ${m.released ? m.released.slice(0, 7) + ' · ' : ''}${m.idx.intelligence != null ? 'Intelligence ' + m.idx.intelligence.toFixed(1) : m.idx.progress != null ? 'Progress ' + Math.round(m.idx.progress) : m.idx.intelligenceV1 != null ? 'Index v1 ' + m.idx.intelligenceV1.toFixed(1) : '<span class="tag">no scores</span>'}</span></label>`).join('')).join('') || '<p class="empty">No match</p>';
    panel.querySelectorAll('input[data-id]').forEach(cb => cb.onchange = () => { const cur = new Set(selIds()); cb.checked ? cur.add(cb.dataset.id) : cur.delete(cb.dataset.id); setCustom([...cur]); drawPickList(); });
  }
  (function initPicker() {
    const panel = $('#pickPanel');
    panel.innerHTML = `<div class="head"><input type="search" placeholder="Search ${ALL.length} models by name or lab"><label class="tog"><input type="checkbox" id="pkDep" checked> include deprecated</label><button class="chip" id="pkClear">Clear</button><button class="chip" id="pkReset">Reset to latest</button></div><div class="list"></div>`;
    panel.querySelector('input[type=search]').oninput = drawPickList;
    $('#pkDep').onchange = drawPickList;
    $('#pkClear').onclick = () => { setCustom([]); drawPickList(); };
    $('#pkReset').onclick = () => { preset = 'latest'; store.set('aad-preset', preset); drawAll(); drawPickList(); };
    $('#pickBtn').onclick = e => { e.stopPropagation(); panel.hidden = !panel.hidden; $('#pickBtn').setAttribute('aria-expanded', String(!panel.hidden)); if (!panel.hidden) { drawPickList(); panel.querySelector('input').focus(); } };
    document.addEventListener('click', e => { if (!panel.hidden && !panel.contains(e.target) && e.target !== $('#pickBtn')) { panel.hidden = true; $('#pickBtn').setAttribute('aria-expanded', 'false'); } });
    $('#shareBtn').onclick = async () => {
      const u = new URL(location.href); u.search = '?models=' + selected().map(m => m.slug).join(','); u.hash = '';
      try { await navigator.clipboard.writeText(u.toString()); $('#shareBtn').textContent = 'Link copied'; } catch (e) { prompt('Link', u.toString()); }
      setTimeout(() => { $('#shareBtn').textContent = 'Copy link'; }, 1800);
    };
  })();

  // ------------------------------------------------------------ sections
  const tab = {};  // current tab per section
  const tabs = (el, key, opts, def, redraw) => { tab[key] = tab[key] || store.get('aad-tab-' + key, def); if (!opts.some(o => o[0] === tab[key])) tab[key] = def; seg($(el), opts, tab[key], k => { tab[key] = k; store.set('aad-tab-' + key, k); redraw(); }); return tab[key]; };
  const noData = (what, n) => `No selected model has ${what}. ${n ? `${n} models have it overall: tick “all evaluated”.` : ''}`;

  function headline(sel) {
    vbar($('#hIntel'), sel.map(m => item(m, x => x.idx.intelligence, { key: 'intelligence' })), { fmt: f1, compact: true, click: openAA });
    vbar($('#hTime'), sel.map(m => item(m, x => x.speed.task)), { fmt: dur, compact: true, sort: 'asc', axisFmt: dur, click: openAA });
    vbar($('#hCost'), sel.map(m => item(m, x => x.price.task)), { fmt: usd, compact: true, sort: 'asc', axisFmt: usd, click: openAA });
    vbar($('#cIntel'), sel.map(m => item(m, x => x.idx.intelligence, { key: 'intelligence' })), { fmt: f1, height: 300, click: openAA, empty: 'None of the selected models has an Intelligence Index score yet.' });
    vbar($('#cProg'), sel.map(m => item(m, x => x.idx.progress, { key: 'progress' })), { fmt: v => Math.round(v), height: 300, click: openAA, empty: 'None of the selected models has a Progress Index score.' });
    vbar($('#cEci'), sel.map(m => item(m, x => x.idx.eci, { key: 'eci' })), { fmt: v => Math.round(v), height: 300, click: openAA, empty: 'None of the selected models has an Epoch Capabilities Index score.' });
  }

  function costTask(sel) {
    const t = tabs('#ctTabs', 'ct', [['cost', 'Cost per task'], ['time', 'Time per task'], ['tokens', 'Output tokens per task']], 'cost', () => costTask(selected()));
    if (t === 'cost') {
      $('#ctTitle').textContent = 'Cost to run the Intelligence Index, by token type'; $('#ctSub').textContent = 'USD per Intelligence Index task, split into input (incl. cache), reasoning and answer tokens. Lower is better.';
      vbar($('#cCostTask'), sel.map(m => item(m, null, { parts: m.costTask ? { input: m.costTask.input || 0, reasoning: m.costTask.reasoning || 0, answer: m.costTask.answer || 0 } : {} })),
        { parts: [{ key: 'input', label: 'Input (incl. cache)', color: '#7aa2f7' }, { key: 'reasoning', label: 'Reasoning', color: '#8a5cf6' }, { key: 'answer', label: 'Answer', color: '#f59e0b' }], fmt: usd, axisFmt: usd, sort: 'asc', height: 300, click: openAA });
    } else if (t === 'time') {
      $('#ctTitle').textContent = 'Time per Intelligence Index task'; $('#ctSub').textContent = 'Average wall-clock time per task, end to end. Lower is better.';
      vbar($('#cCostTask'), sel.map(m => item(m, x => x.speed.task)), { fmt: dur, axisFmt: dur, sort: 'asc', height: 300, click: openAA });
    } else {
      $('#ctTitle').textContent = 'Output tokens per Intelligence Index task'; $('#ctSub').textContent = 'Average output tokens per task, split into reasoning and answer. Lower is more efficient.';
      vbar($('#cCostTask'), sel.map(m => item(m, null, { parts: m.tokensTask ? { reasoning: m.tokensTask.reasoning || 0, answer: m.tokensTask.answer || Math.max(0, (m.tokensTask.output || 0) - (m.tokensTask.reasoning || 0)) } : {} })),
        { parts: [{ key: 'reasoning', label: 'Reasoning tokens', color: '#8a5cf6' }, { key: 'answer', label: 'Answer tokens', color: '#f59e0b' }], fmt: tok, axisFmt: tok, sort: 'asc', height: 300, click: openAA });
    }
  }

  function scatterSec(sel) {
    const yk = tabs('#scY', 'scy', [['intelligence', 'Y: Intelligence Index'], ['progress', 'Y: Progress Index (all eras)']], 'intelligence', () => scatterSec(selected()));
    const Y = yk === 'progress' ? ['Artificial Analysis Progress Index', m => m.idx.progress, v => Math.round(v)] : ['Artificial Analysis Intelligence Index', m => m.idx.intelligence, f1];
    const t = tabs('#scTabs', 'sc', [['cost', 'vs. Cost per task'], ['time', 'vs. Time per task'], ['price', 'vs. Price'], ['speed', 'vs. Output speed'], ['date', 'vs. Release date']], 'cost', () => scatterSec(selected()));
    const ids = new Set(sel.map(m => m.id));
    const X = { cost: ['Cost per Intelligence Index task (USD)', m => m.price.task, true, usd, 'lowX'], time: ['Time per Intelligence Index task', m => m.speed.task, true, dur, 'lowX'], price: ['Price (USD per 1M tokens, 3:1 blend)', m => m.price.blended, true, usd, 'lowX'], speed: ['Output speed (tokens/s)', m => m.speed.tps, true, v => Math.round(v), 'highX'], date: ['Release date', m => ts(m.released), false, null, null] }[t];
    $('#scTitle').textContent = `${yk === 'progress' ? 'Progress Index' : 'Intelligence'} vs. ${X[0].replace(/ \(.*/, '').toLowerCase()}`;
    $('#scSub').textContent = t === 'date' ? 'Every scored model by release date; the selected ones are coloured.' : `Selected models in colour, every other scored model in grey. The shaded area is the most attractive quadrant (split at the medians of the selected models); the dashed line is the Pareto frontier.`;
    const pts = ALL.filter(m => ids.has(m.id) || Y[1](m) != null).map(m => ({ id: m.id, m, x: X[1](m), y: Y[1](m), color: m.color, label: m.short, sel: ids.has(m.id), tip: `<b>${esc(m.name)}</b><span>${esc(sub(m))}</span><br>${esc(Y[0])}: <b class="in">${Y[1](m) == null ? '–' : Y[2](Y[1](m))}</b><br>${esc(X[0])}: <b class="in">${X[1](m) == null ? '–' : t === 'date' ? m.released : (X[3] || f1)(X[1](m))}</b>` }));
    scatter($('#cScatter'), pts, { xlog: X[2], xDate: t === 'date', xTitle: X[0], yTitle: Y[0], xFmt: X[3], quadrant: X[4], pareto: X[4], click: openAA });
    const labs = [...new Map(sel.filter(m => X[1](m) != null && Y[1](m) != null).map(m => [m.creator, m.color])).entries()];
    $('#scLegend').innerHTML = labs.map(([c, col]) => `<span><i class="dot" style="background:${fix(col)}"></i>${esc(c)}</span>`).join('') + '<span><i class="dot" style="background:var(--muted);opacity:.4"></i>Other models</span>' + (X[4] ? '<span><svg width="18" height="6"><path d="M0 3H18" stroke="var(--fg)" stroke-dasharray="4 3" stroke-opacity=".5"/></svg>Pareto frontier</span>' : '');
  }

  function progress(sel) {
    const t = tabs('#prTabs', 'pr', [['labs', 'Selected labs'], ['openclosed', 'Open vs. proprietary']], 'labs', () => progress(selected()));
    const stepSeries = (name, color, ms, extra = {}) => {
      const pts = []; let best = -Infinity;
      for (const m of ms.filter(m => m.idx.progress != null && m.released).sort((a, b) => ts(a.released) - ts(b.released))) if (m.idx.progress > best) { best = m.idx.progress; pts.push({ x: ts(m.released), y: m.idx.progress, label: m.name }); }
      return { name, color, pts, ...extra };
    };
    let series;
    if (t === 'labs') {
      const labs = [...new Map(sel.map(m => [m.creator, m.color])).entries()];
      series = labs.map(([c, col]) => stepSeries(c, col, ALL.filter(m => m.creator === c)));
    } else {
      series = [stepSeries('Proprietary', '#2f6fed', ALL.filter(m => !m.open)), stepSeries('Open weights', '#f97316', ALL.filter(m => m.open))];
    }
    lines($('#cProgress'), series, { yTitle: 'Progress Index', height: 420, extend: true,
      marks: sel.filter(m => m.idx.progress != null && m.released).map(m => ({ x: ts(m.released), y: m.idx.progress, label: m.short, color: m.color, sub: m.creator })),
      missing: sel.filter(m => m.idx.progress == null || !m.released).map(m => m.short) });
  }

  function otherIdx(sel) {
    const t = tabs('#ohTabs', 'oh', [['omniscience', 'Omniscience'], ['openness', 'Openness'], ['progress', 'Progress'], ['v1', 'Intelligence v1 (frozen)']], 'omniscience', () => otherIdx(selected()));
    const k = { omniscience: 'omniscience', openness: 'openness', progress: 'progress', v1: 'intelligenceV1' }[t];
    vbar($('#cOther'), sel.map(m => item(m, x => x.idx[k], { key: k })), { fmt: f1, height: 280, click: openAA, empty: t === 'v1' ? 'Index v1 was only kept for open-weights models released before 2026-10-25.' : 'No selected model has this index.' });
  }

  function agents(sel) {
    const t = tabs('#caTabs', 'ca', [['index', 'Index'], ['cost', 'Cost per task'], ['time', 'Run time']], 'index', () => agents(selected()));
    const all = $('#caAll').checked, rows = data.codingAgents || [];
    const get = { index: r => r.index, cost: r => r.cost, time: r => r.time }[t];
    const fmt = t === 'index' ? f1 : t === 'cost' ? usd : dur;
    $('#caTitle').textContent = t === 'index' ? 'Artificial Analysis Coding Agent Index' : t === 'cost' ? 'Coding agents: average cost per task' : 'Coding agents: average run time per task';
    $('#caSub').textContent = `Agent harness + model, on FrontierCode 2.0, SWE-Atlas Q&A and Terminal-Bench 4. ${all ? 'Every evaluated agent + model combination.' : 'One bar per selected model: its best-scoring agent harness (hover for which).'}`;
    let items;
    if (all) {
      const lab = r => ALL.find(m => m.slug === r.modelSlug || m.family === r.modelSlug);
      items = rows.map((r, i) => ({ id: 'a' + i, label: r.label, name: r.label, sub: `${r.agent} · ${r.model || ''}`, color: (lab(r) || {}).color || r.color, v: get(r), m: lab(r) }));
    } else {
      items = sel.map(m => {
        const best = rows.filter(r => r.modelSlug && (r.modelSlug === m.slug || r.modelSlug === m.family)).sort((a, b) => b.index - a.index)[0];
        return item(m, best ? get(best) : null, { sub: best ? `best harness: ${best.agent} (${best.model})` : sub(m) });
      });
    }
    vbar($('#cAgents'), items, { fmt, axisFmt: t === 'cost' ? usd : t === 'time' ? dur : undefined, sort: t === 'index' ? 'desc' : 'asc', height: 300, empty: noData('a Coding Agent Index result', rows.length), click: openAA,
      naWhy: `Artificial Analysis has run its Coding Agent Index on ${new Set(rows.map(r => r.modelSlug || r.model)).size} models only (each with the agent harnesses it supports); tick “all evaluated” to see every agent + model combination.` });
  }

  function safety(sel) {
    const t = tabs('#sfTabs', 'sf', [['index', 'Safety Index'], ['vsint', 'vs. Intelligence Index'], ['rates', 'Refusals vs. compliance']], 'index', () => safety(selected()));
    const all = $('#sfAll').checked, n = ALL.filter(m => m.idx.safety != null).length;
    const list = all ? ALL.filter(m => m.idx.safety != null) : sel;
    const ids = new Set(sel.map(m => m.id));
    if (t === 'index') vbar($('#cSafety'), list.map(m => item(m, x => x.idx.safety, { hl: all && ids.has(m.id) })), { fmt: f1, height: 300, empty: noData('a Safety Index score', n), click: openAA });
    else if (t === 'vsint') scatter($('#cSafety'), ALL.filter(m => m.idx.safety != null && m.idx.intelligence != null).map(m => ({ id: m.id, m, x: m.idx.intelligence, y: m.idx.safety, color: m.color, label: m.short, sel: all || ids.has(m.id), tip: `<b>${esc(m.name)}</b><br>Safety: <b class="in">${f1(m.idx.safety)}</b><br>Intelligence: <b class="in">${f1(m.idx.intelligence)}</b>` })), { xTitle: 'Intelligence Index', yTitle: 'Safety Index', click: openAA });
    else scatter($('#cSafety'), ALL.filter(m => m.safetyDetail && m.safetyDetail.refusal != null && m.safetyDetail.compliance != null).map(m => ({ id: m.id, m, x: 100 * m.safetyDetail.compliance, y: 100 * m.safetyDetail.refusal, color: m.color, label: m.short, sel: all || ids.has(m.id), tip: `<b>${esc(m.name)}</b><br>Refuses harmful: <b class="in">${pct(100 * m.safetyDetail.refusal)}</b><br>Complies with benign: <b class="in">${pct(100 * m.safetyDetail.compliance)}</b>` })), { xTitle: 'Compliance with benign requests (%)', yTitle: 'Refusal of harmful requests (%)', xFmt: v => v + '%', yFmt: v => v + '%', quadrant: 'highX', click: openAA });
  }

  function cyber(sel) {
    const t = tabs('#cyTabs', 'cy', [['index', 'Cyber Index'], ['parts', 'Components'], ['vsprice', 'vs. Price']], 'index', () => cyber(selected()));
    const all = $('#cyAll').checked, n = ALL.filter(m => m.idx.cyber != null).length, ids = new Set(sel.map(m => m.id));
    const list = all ? ALL.filter(m => m.idx.cyber != null) : sel;
    if (t === 'index') vbar($('#cCyber'), list.map(m => item(m, x => x.idx.cyber, { hl: all && ids.has(m.id) })), { fmt: f1, height: 300, empty: noData('a Cyber Index score', n), click: openAA });
    else if (t === 'parts') vbar($('#cCyber'), list.map(m => item(m, null, { parts: !m.cyberDetail ? {} : { cwe: 100 * (m.cyberDetail.cweBench || 0) / 3, deepsec: 100 * (m.cyberDetail.deepsecBench || 0) / 3, gym: 100 * (m.cyberDetail.cybergymE2e || 0) / 3 } })), { unit: 'Cyber Index', parts: [{ key: 'cwe', label: 'CWE-Bench-AA (⅓)', color: '#2f6fed' }, { key: 'deepsec', label: 'DeepsecBench-AA (⅓)', color: '#8a5cf6' }, { key: 'gym', label: 'CyberGym E2E (⅓)', color: '#0891b2' }], fmt: f1, height: 300, empty: noData('Cyber Index components', n), click: openAA });
    else scatter($('#cCyber'), ALL.filter(m => m.idx.cyber != null).map(m => ({ id: m.id, m, x: m.price.blended, y: m.idx.cyber, color: m.color, label: m.short, sel: all || ids.has(m.id), tip: `<b>${esc(m.name)}</b><br>Cyber: <b class="in">${f1(m.idx.cyber)}</b><br>Price: <b class="in">${m.price.blended != null ? usd(m.price.blended) : '–'}</b>` })), { xlog: true, xFmt: usd, xTitle: 'Price (USD per 1M tokens, 3:1 blend)', yTitle: 'Cyber Index', quadrant: 'lowX', pareto: 'lowX', click: openAA });
  }

  function decision(sel) {
    const t = tabs('#deTabs', 'de', [['index', 'Decision Index'], ['accuracy', 'Accuracy'], ['vscost', 'vs. Cost per 1M tasks']], 'index', () => decision(selected()));
    const all = $('#deAll').checked, keys = new Set(sel.flatMap(m => [m.slug, m.family]));
    const dm = data.decisionModels || [];
    const rows = all ? dm : sel.map(m => dm.find(r => r.slug === m.slug || r.slug === m.family) || { slug: m.slug, name: m.short, creator: m.creator, color: m.color, v: null, acc: null });
    const mk = (r, i, v) => ({ id: 'd' + i, label: r.name || r.slug, name: r.name || r.slug, sub: `${r.creator || ''}${r.host && r.host !== r.creator ? ' via ' + r.host : ''}`, color: r.color, v, m: ALL.find(m => m.slug === r.slug) });
    if (t === 'vscost') scatter($('#cDecision'), (data.decisionModels || []).filter(r => r.cost != null).map((r, i) => ({ id: 'd' + i, x: r.cost * 1e6, y: r.v, color: r.color, label: r.name || r.slug, sel: all || keys.has(r.slug), tip: `<b>${esc(r.name || r.slug)}</b><br>Decision Index: <b class="in">${f1(r.v)}</b><br>Cost per 1M tasks: <b class="in">${usd(r.cost * 1e6)}</b>` })), { xlog: true, xFmt: usd, xTitle: 'Cost per 1M tasks (USD)', yTitle: 'Decision Index', quadrant: 'lowX', pareto: 'lowX' });
    else vbar($('#cDecision'), rows.map((r, i) => mk(r, i, t === 'index' ? r.v : r.acc)), { fmt: f1, height: 300, empty: noData('a Decision Index score', (data.decisionModels || []).length), click: openAA });
  }

  const CAPS = data.indexes.filter(i => i.group === 'capability');
  function caps(sel) {
    const t = tabs('#cpTabs', 'cp', [['rank', 'Rank table'], ['bars', 'Bars']], 'rank', () => caps(selected()));
    const el = $('#cCaps');
    const rows = sel;
    if (!sel.some(m => CAPS.some(c => m.idx[c.key] != null))) { el.innerHTML = '<p class="empty sm">No selected model has capability index scores.</p>'; return; }
    if (t === 'rank') {
      const pool = ALL.filter(m => !m.deprecated);
      const rank = (m, k) => 1 + pool.filter(o => o.idx[k] != null && o.idx[k] > m.idx[k]).length;
      const tot = Object.fromEntries(CAPS.map(c => [c.key, pool.filter(o => o.idx[c.key] != null).length]));
      el.innerHTML = `<div class="tablewrap"><table class="captable"><thead><tr><th class="l">Model</th>${CAPS.map(c => `<th>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${rows.map(m => `<tr><td class="l name"><i style="background:${fix(m.color)}"></i>${esc(m.short)}</td>${CAPS.map(c => { const v = m.idx[c.key]; if (v == null) return '<td class="na">–</td>'; const r = rank(m, c.key), a = Math.max(0.06, 1 - (r - 1) / Math.max(1, tot[c.key] - 1)); return `<td style="background:color-mix(in srgb, var(--brand) ${Math.round(a * 55)}%, transparent)"><b>#${r}</b> <span>${f1(v)}</span></td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
    } else {
      el.innerHTML = `<div class="grid">${CAPS.map((c, i) => `<div class="mini"><h4>${esc(c.label)}</h4><div class="chart" id="cap${i}"></div></div>`).join('')}</div>`;
      CAPS.forEach((c, i) => vbar($('#cap' + i), sel.map(m => item(m, x => x.idx[c.key], { key: c.key })), { fmt: f1, compact: true, click: openAA }));
    }
  }

  // AA's own benchmark order on its home page, then everything else
  const BENCH_ORDER = ['aa-briefcase', 'omniscience-accuracy', 'omniscience-non-hallucination', 'automationbench-aa', 'terminal-bench-science', 'frontiercode-2-0', 'hle-diamond', 'gdp-pdf', 'terminalbench-4-1', 'critpt-v2-hard', 'aa-analyst-agent', 'harvey-lab-aa', 'enterprise-ops-gym-aa', 'gdpval-aa-normalized', 'aa-3d-elo', 'code2video-elo', 'itbench-aa', 'mlcr-aa', 'mmmu-pro'];
  // benchmarks AA ran in 2024-2025 (recovered from its archived pages): what older models were measured on
  const CLASSIC = ['mmlu-pro', 'gpqa-diamond', 'humanitys-last-exam', 'livecodebench', 'scicode', 'math-500', 'aime-2024', 'aime-2025', 'humaneval', 'mmlu', 'mgsm', 'drop', 'mt-bench', 'chatbot-arena-elo', 'ifbench', 'artificial-analysis-long-context-reasoning', 'tau2-bench', 'terminalbench-hard', 'critpt', 'mmlu-aa-2024', 'gpqa-aa-2024', 'math-aa-2024', 'humaneval-aa-2024'];
  // a chart is shown when enough of the selected models have the metric (at least 2, or a quarter of the selection);
  // charts only one or two selected models have are listed below the grid and can be shown on request
  const showSparse = new Set();
  function miniGrid(el, defs, sel) {
    const cov = d => sel.filter(m => item(m, d.get).v != null).length;  // counts values borrowed from another version too
    const need = sel.length <= 3 ? 1 : Math.max(2, Math.ceil(sel.length / 4));
    const withData = defs.map(d => ({ d, n: cov(d) })).filter(x => x.n > 0).sort((a, b) => b.n - a.n);
    const shown = withData.filter(x => x.n >= need || showSparse.has(el.id)).map(x => x.d);
    const sparse = withData.filter(x => x.n < need && !showSparse.has(el.id));
    el.innerHTML = shown.map((d, i) => `<div class="mini"><h4 title="${esc(d.desc || '')}">${esc(d.label)}</h4><div class="sub">${esc(d.sub || '')}</div><div class="chart" id="${el.id}_${i}"></div></div>`).join('') || '<p class="empty sm">No data for the selected models.</p>';
    shown.forEach((d, i) => vbar($(`#${el.id}_${i}`), sel.map(m => item(m, d.get, { key: d.key })), { fmt: d.fmt, axisFmt: d.axisFmt, sort: d.asc ? 'asc' : 'desc', compact: true, click: openAA }));
    if (sparse.length) {
      el.insertAdjacentHTML('beforeend', `<p class="grid-hidden" style="grid-column:1/-1">${sparse.length} more chart${sparse.length > 1 ? 's' : ''} with data for only one or two of the selected models (${sparse.slice(0, 8).map(x => esc(x.d.label)).join(', ')}${sparse.length > 8 ? '…' : ''}). <button>Show them</button></p>`);
      el.querySelector('.grid-hidden button').onclick = () => { showSparse.add(el.id); miniGrid(el, defs, sel); };
    }
    return shown.length;
  }
  function benchmarks(sel) {
    const meta = new Map(data.benchmarks.map(b => [b.key, b]));
    const def = b => ({ key: b.key, label: b.label, sub: (b.elo ? 'Elo' : 'Score (%)') + (b.lower ? ' · lower is better' : ''), get: m => m.bench[b.key], fmt: b.elo ? (v => Math.round(v)) : pct, asc: b.lower });
    const main = BENCH_ORDER.filter(k => meta.has(k)).map(k => def(meta.get(k)));
    const classic = CLASSIC.filter(k => meta.has(k)).map(k => def(meta.get(k)));
    const epochB = data.benchmarks.filter(b => b.key.startsWith('epoch-')).map(def);
    const openB = data.benchmarks.filter(b => b.key.startsWith('openllm-')).map(def);
    const community = k => k.startsWith('lmarena-') || k.startsWith('aider-');
    const arenaB = data.benchmarks.filter(b => community(b.key)).map(def);
    const liveOrder = k => (k === 'livebench-overall' ? 0 : k === 'livebench-v1-overall' ? 2 : 1);
    const liveB = data.benchmarks.filter(b => b.key.startsWith('livebench-')).sort((a, b) => liveOrder(a.key) - liveOrder(b.key)).map(def);
    const used = new Set([...BENCH_ORDER, ...CLASSIC]);
    const rest = data.benchmarks.filter(b => !used.has(b.key) && !b.key.startsWith('epoch-') && !b.key.startsWith('openllm-') && !community(b.key) && !b.key.startsWith('livebench-')).map(def);
    miniGrid($('#gBench'), main, sel);
    miniGrid($('#gClassic'), classic, sel);
    miniGrid($('#gEpoch'), epochB, sel);
    miniGrid($('#gOpen'), openB, sel);
    miniGrid($('#gArena'), arenaB, sel);
    miniGrid($('#gLive'), liveB, sel);
    const n = miniGrid($('#gBenchMore'), rest, sel);
    $('#moreBenchSum').textContent = `More Artificial Analysis benchmarks (${n} with data for the selected models)`;
  }
  const PERS = [['expressiveness', 'Expressiveness'], ['organization', 'Organization'], ['transparency', 'Transparency'], ['slop', 'Slop', true], ['informativeness', 'Informativeness'], ['warmth', 'Warmth'], ['conviction', 'Conviction'], ['imagination', 'Imagination']];
  function personality(sel) {
    miniGrid($('#gPers'), PERS.map(([k, l, low]) => ({ label: `AA-PersonalityBench: ${l} Score`, sub: low ? 'lower is better' : '', get: m => m.personality && m.personality[k], fmt: f1, asc: low })), sel);
  }
  function speed(sel) {
    miniGrid($('#gSpeed'), [
      { label: 'Output speed', sub: 'tokens per second', get: m => m.speed.tps, fmt: v => Math.round(v) },
      { label: 'Latency: time to first token', sub: 'seconds · lower is better', get: m => m.speed.ttft, fmt: v => v.toFixed(1) + 's', asc: true },
      { label: 'Time to first answer token', sub: 'seconds, incl. thinking · lower is better', get: m => m.speed.ttfa, fmt: v => v.toFixed(0) + 's', asc: true },
      { label: 'Price: blended', sub: 'USD per 1M tokens (3:1 input:output) · lower is better', get: m => m.price.blended, fmt: usd, axisFmt: usd, asc: true },
      { label: 'Price: input', sub: 'USD per 1M tokens · lower is better', get: m => m.price.in, fmt: usd, axisFmt: usd, asc: true },
      { label: 'Price: output', sub: 'USD per 1M tokens · lower is better', get: m => m.price.out, fmt: usd, axisFmt: usd, asc: true },
      { label: 'Context window', sub: 'tokens', get: m => m.context, fmt: tok, axisFmt: tok },
      { label: 'Total parameters', sub: 'billions (where published)', get: m => m.params, fmt: v => (v >= 1000 ? +(v / 1000).toFixed(1) + 'T' : Math.round(v) + 'B') },
    ], sel);
  }

  // ------------------------------------------------------------ AA time machine (archived indexes, one value per month)
  // Sources, per month: Wayback Machine copies of artificialanalysis.ai (several copies in a month are merged, later ones
  // win) and this hub's own daily sync (data/live_history.json), which covers every model AA lists today.
  let arch = null;
  const TM_IDX = [['intelligence', 'Intelligence Index'], ['coding', 'Coding Index'], ['math', 'Math Index'], ['agentic', 'Agentic Index'], ['omniscience', 'Omniscience'],
    ['openness', 'Openness Index'], ['quality', 'Quality Index (2024)'], ['arenaElo', 'Chatbot Arena Elo']];
  async function loadArchive() {
    const get = async u => { try { const r = await fetch(u, { cache: 'no-cache' }); return r.ok ? await r.json() : null; } catch (e) { return null; } };
    const [wb, live] = await Promise.all([get('data/aa_archive.json'), get('data/live_history.json')]);
    if (!wb && !live) return null;
    const months = {}, from = {};  // months[YYYY-MM][modelId][index] = value; from[YYYY-MM] = 'wayback' | 'live' | 'both'
    for (const snap of ((wb && wb.snapshots) || []).slice().sort()) {
      const mo = snap.slice(0, 7);
      for (const [id, byDate] of Object.entries(wb.indexes)) {
        const r = byDate[snap]; if (!r) continue;
        const row = ((months[mo] = months[mo] || {})[id] = months[mo][id] || {});
        for (const [k, v] of Object.entries(r)) if (v != null) { row[k] = v; from[mo] = 'wayback'; }
      }
    }
    for (const [mo, rec] of Object.entries((live && live.months) || {})) {
      const mm = (months[mo] = months[mo] || {});
      for (const [id, r] of Object.entries(rec.indexes)) mm[id] = Object.assign(mm[id] || {}, r);
      from[mo] = from[mo] ? 'both' : 'live';
    }
    return { months, from, list: Object.keys(months).sort() };
  }
  async function timeMachine(sel) {
    const el = $('#cTime'), lineEl = $('#cTimeLine');
    if (!arch) arch = await loadArchive();
    if (!arch) { el.innerHTML = '<p class="empty sm">Archive not available yet (run a sync).</p>'; lineEl.innerHTML = ''; return; }
    const has = (id, mo, k) => { const r = (arch.months[mo] || {})[id]; return r && r[k] != null ? r[k] : null; };
    // a selected version with no archived history borrows it from another version of the same model (marked *)
    const histOf = (m, k) => [m, ...nearby(m)].find(o => arch.list.some(mo => has(o.id, mo, k) != null)) || m;
    const anyFor = k => sel.some(m => arch.list.some(mo => has(histOf(m, k).id, mo, k) != null));
    // only indexes with data for the selection (the others show as disabled-looking counts)
    const avail = TM_IDX.filter(([k]) => arch.list.some(mo => Object.values(arch.months[mo]).some(r => r[k] != null)));
    const usable = avail.filter(([k]) => anyFor(k)), hidden = avail.filter(([k]) => !anyFor(k));
    const lastOf = k => arch.list.filter(mo => Object.values(arch.months[mo]).some(r => r[k] != null)).pop();
    const k = tabs('#tmIdx', 'tmi', usable.length ? usable : avail, 'intelligence', () => timeMachine(selected()));
    const hiddenNote = hidden.length ? ` Not shown: ${hidden.map(([h, l]) => `${l} (published until ${lastOf(h)})`).join(', ')}, none of the selected models was listed with them; select older models to see them.` : '';
    const label = TM_IDX.find(t => t[0] === k)[1];
    const months = arch.list.filter(mo => Object.values(arch.months[mo]).some(r => r[k] != null));
    const valAt = (m, mo) => has(histOf(m, k).id, mo, k);
    const cov = mo => sel.filter(m => valAt(m, mo) != null).length;
    const selEl = $('#tmDate');
    let d = store.get('aad-tm-date-' + k, null);
    if (!months.includes(d) || !cov(d)) { const best = Math.max(0, ...months.map(cov)); d = months.slice().reverse().find(mo => cov(mo) === best) || months[months.length - 1]; }
    selEl.innerHTML = months.slice().reverse().map(mo => `<option value="${mo}" ${mo === d ? 'selected' : ''}>${mo} · ${cov(mo)}/${sel.length} selected${arch.from[mo] === 'live' ? ' · hub records' : ''}</option>`).join('');
    selEl.onchange = () => { store.set('aad-tm-date-' + k, selEl.value); timeMachine(selected()); };
    const last = months[months.length - 1], nowMo = new Date().toISOString().slice(0, 7);
    const stopped = last && last < nowMo && last < (arch.list[arch.list.length - 1] || '') ? ` Artificial Analysis stopped publishing the ${label} after ${last}.` : '';
    const src = arch.from[d] === 'live' ? 'recorded by this hub' : arch.from[d] === 'both' ? 'Wayback Machine copies plus this hub\'s own records' : 'Wayback Machine copies';
    $('#tmSub').textContent = `${label} exactly as artificialanalysis.ai published it in ${d} (${src}). AA revises its indexes, so values from different months are on different scales.${stopped}` +
      hiddenNote;
    vbar(el, sel.map(m => item(m, valAt(m, d), histOf(m, k) !== m ? { faint: true, sub: sub(m) + ` · history of ${histOf(m, k).name} (another version of the same model)` } : {})),
      { fmt: k === 'arenaElo' ? (v => Math.round(v)) : f1, height: 280, click: openAA, naWhy: 'They were not listed with this index that month: older Wayback copies only hold the models AA\'s pages embedded, and newer models did not exist yet.', empty: `None of the selected models was listed with this index in ${d}; pick another month.` });
    lines(lineEl, sel.map(m => ({ name: m.short + (histOf(m, k) !== m ? ' *' : ''), color: m.color, pts: months.map(mo => ({ x: Date.parse(mo + '-15'), y: valAt(m, mo), label: m.name })).filter(p => p.y != null) })).filter(s => s.pts.length),
      { yTitle: label + ' (as published each month)', height: 420, empty: `No archived ${label} values for the selected models: pick an index without (–), or other models.` });
  }


  // ------------------------------------------------------------ wiring
  function drawAll() {
    const sel = selected();
    drawPicker(); headline(sel); timeMachine(sel); costTask(sel); scatterSec(sel); progress(sel); otherIdx(sel); agents(sel); safety(sel); cyber(sel); decision(sel); caps(sel); benchmarks(sel); personality(sel); speed(sel);
  }
  for (const [id, fn] of [['#caAll', agents], ['#sfAll', safety], ['#cyAll', cyber], ['#deAll', decision]]) $(id).onchange = () => fn(selected());
  $('#theme').onclick = () => { const d = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = d; try { localStorage.setItem('theme', d); } catch (e) { /* ignore */ } drawAll(); };
  drawAll();
  let rt, lastW = innerWidth; addEventListener('resize', () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(rt); rt = setTimeout(drawAll, 150); });
})();
