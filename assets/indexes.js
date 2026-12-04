/* indexes.html: every Artificial Analysis index and benchmark for every model. Bar charts, small multiples, scatter, table. No build step. */
(async function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };

  // ---------------------------------------------------------------- i18n
  const T = {
    en: {
      navWeights: 'Open weights', navOverview: 'Overview', navExplore: 'Explore', navScatter: 'Scatter', navAgents: 'Agents', navTable: 'Table',
      title: 'Every index, every model', subtitle: 'All Artificial Analysis indexes and benchmarks for every LLM it lists, open and proprietary.',
      models: 'Models', choose: 'Choose models…', share: 'Copy link', copied: 'Link copied', deprecated: 'deprecated', overview: 'Overview', explore: 'Explore one metric',
      caps: 'Capability indexes', capsNote: 'Finance, strategy, legal, healthcare, engineering and economics, side by side for the selected models.',
      scatter: 'Scatter', allModels: 'all models', agents: 'Coding agents and search APIs', coding: 'Coding Agent Index (agent + model)', search: 'Search API quality index',
      table: 'All data', onlySel: 'only selected', footer: 'Data: Artificial Analysis. Unofficial, not affiliated with Artificial Analysis. Refreshed by this server\'s sync job.',
      pAA: 'AA picks', pTop: 'Top 15', pOpen: 'Top open', pMine: 'My list', pAll: 'All', pCustom: 'Custom',
      wAll: 'All', wOpen: 'Open weights', wClosed: 'Proprietary', gIdx: 'Indexes', gCap: 'Capabilities', gBench: 'Benchmarks', gPerf: 'Price & speed', gInfo: 'Info',
      vert: 'Columns', horiz: 'Rows', lin: 'linear', log: 'log', nodata: 'No data for', none: 'None of the selected models has this metric.',
      selected: 'selected', of: 'of', updated: 'Data refreshed', modelsN: 'models', clear: 'Clear', addVisible: 'Add all shown', filter: 'Filter by name or lab',
      lower: 'lower is better', creator: 'Lab', name: 'Model', open: 'Open', yes: 'yes', no: 'no', released: 'Released', params: 'Params (B)', active: 'Active (B)',
      context: 'Context', license: 'License', show: 'Show', withData: 'with data', agentDefault: 'default config', baseline: 'baseline (model only)', decisionT: 'Decision Index (decision models)',
    },
    es: {
      navWeights: 'Pesos abiertos', navOverview: 'Resumen', navExplore: 'Explorar', navScatter: 'Dispersión', navAgents: 'Agentes', navTable: 'Tabla',
      title: 'Todos los índices, todos los modelos', subtitle: 'Todos los índices y benchmarks de Artificial Analysis para cada LLM que publica, abiertos y propietarios.',
      models: 'Modelos', choose: 'Elegir modelos…', share: 'Copiar enlace', copied: 'Enlace copiado', deprecated: 'obsoletos', overview: 'Resumen', explore: 'Explorar una métrica',
      caps: 'Índices de capacidad', capsNote: 'Finanzas, estrategia, legal, sanidad, ingeniería y economía, lado a lado para los modelos elegidos.',
      scatter: 'Dispersión', allModels: 'todos los modelos', agents: 'Agentes de código y APIs de búsqueda', coding: 'Coding Agent Index (agente + modelo)', search: 'Índice de calidad de APIs de búsqueda',
      table: 'Todos los datos', onlySel: 'solo elegidos', footer: 'Datos: Artificial Analysis. No oficial, sin relación con Artificial Analysis. Actualizado por la sincronización de este servidor.',
      pAA: 'Selección AA', pTop: 'Top 15', pOpen: 'Top abiertos', pMine: 'Mi lista', pAll: 'Todos', pCustom: 'Personal',
      wAll: 'Todos', wOpen: 'Pesos abiertos', wClosed: 'Propietarios', gIdx: 'Índices', gCap: 'Capacidades', gBench: 'Benchmarks', gPerf: 'Precio y velocidad', gInfo: 'Info',
      vert: 'Columnas', horiz: 'Filas', lin: 'lineal', log: 'log', nodata: 'Sin datos para', none: 'Ninguno de los modelos elegidos tiene esta métrica.',
      selected: 'elegidos', of: 'de', updated: 'Datos actualizados', modelsN: 'modelos', clear: 'Vaciar', addVisible: 'Añadir los mostrados', filter: 'Filtrar por nombre o laboratorio',
      lower: 'menos es mejor', creator: 'Laboratorio', name: 'Modelo', open: 'Abierto', yes: 'sí', no: 'no', released: 'Lanzamiento', params: 'Parámetros (B)', active: 'Activos (B)',
      context: 'Contexto', license: 'Licencia', show: 'Ver', withData: 'con datos', agentDefault: 'config. por defecto', baseline: 'referencia (solo modelo)', decisionT: 'Decision Index (modelos de decisión)',
    },
  };
  let lang = store.get('aai-lang', (navigator.language || 'en').startsWith('es') ? 'es' : 'en');
  const t = k => T[lang][k] ?? T.en[k] ?? k;
  const applyLang = () => {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
    $('#lang').textContent = lang === 'es' ? 'EN' : 'ES';
    $('#q').placeholder = t('filter');
  };

  // ---------------------------------------------------------------- data
  let data;
  try { data = await (await fetch('data/all_models.json', { cache: 'no-cache' })).json(); }
  catch (e) { $('#overview').insertAdjacentHTML('beforeend', '<p class="empty">Could not load data/all_models.json. Run the sync first.</p>'); return; }
  const ALL = data.models;
  const bySlug = new Map(ALL.map(m => [m.slug, m]));
  const byId = new Map(ALL.map(m => [m.id, m]));

  // ---------------------------------------------------------------- metrics
  const f1 = v => (Math.abs(v) >= 100 ? Math.round(v) : +v.toFixed(1)).toLocaleString();
  const money = v => '$' + (v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(1) : v >= 1 ? v.toFixed(2) : v.toFixed(3).replace(/0$/, ''));
  const tok = v => (v >= 1e6 ? +(v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'k' : String(v));
  const fmtB = v => (v >= 1000 ? +(v / 1000).toFixed(1) + 'T' : v >= 10 ? Math.round(v) + 'B' : +v.toFixed(1) + 'B');
  const secs = v => (v >= 120 ? +(v / 60).toFixed(1) + ' min' : +v.toFixed(1) + ' s');
  const IDX_ES = { 'Intelligence Index': 'Índice de inteligencia', 'Omniscience Index': 'Índice de omnisciencia', 'Progress Index': 'Índice de progreso', 'Openness Index': 'Índice de apertura', 'Cyber Index': 'Índice de ciberseguridad', 'Safety Index': 'Índice de seguridad', 'Decision Index': 'Índice de decisión', 'Decision Accuracy': 'Precisión de decisión', 'Finance & Accounting': 'Finanzas y contabilidad', 'Strategy & Ops': 'Estrategia y operaciones', Legal: 'Legal', 'Healthcare & Medical': 'Sanidad y medicina', Engineering: 'Ingeniería', Economics: 'Economía' };
  const METRICS = [];
  for (const i of data.indexes) METRICS.push({ key: 'idx.' + i.key, group: i.group === 'capability' ? 'gCap' : 'gIdx', label: i.label, labelEs: IDX_ES[i.label], desc: i.desc, get: m => m.idx[i.key], fmt: f1, hi: true, min: i.min });
  for (const b of data.benchmarks) METRICS.push({ key: 'bench.' + b.key, group: 'gBench', label: b.label, desc: (b.elo ? 'Elo rating' : '% score') + ` · ${b.n} models`, get: m => m.bench[b.key], fmt: b.elo ? (v => Math.round(v)) : (v => f1(v) + '%'), hi: !b.lower });
  METRICS.push(
    { key: 'price.blended', group: 'gPerf', label: 'Price (blended 3:1, $/1M tokens)', labelEs: 'Precio (mezcla 3:1, $/1M tokens)', get: m => m.price.blended, fmt: money, hi: false, log: true },
    { key: 'price.in', group: 'gPerf', label: 'Input price ($/1M)', labelEs: 'Precio de entrada ($/1M)', get: m => m.price.in, fmt: money, hi: false, log: true },
    { key: 'price.out', group: 'gPerf', label: 'Output price ($/1M)', labelEs: 'Precio de salida ($/1M)', get: m => m.price.out, fmt: money, hi: false, log: true },
    { key: 'price.task', group: 'gPerf', label: 'Cost per Intelligence Index task ($)', labelEs: 'Coste por tarea del índice ($)', get: m => m.price.task, fmt: money, hi: false, log: true },
    { key: 'speed.tps', group: 'gPerf', label: 'Output speed (tokens/s)', labelEs: 'Velocidad de salida (tokens/s)', get: m => m.speed.tps, fmt: v => Math.round(v), hi: true, log: true },
    { key: 'speed.ttft', group: 'gPerf', label: 'Latency: time to first token (s)', labelEs: 'Latencia: primer token (s)', get: m => m.speed.ttft, fmt: v => v.toFixed(2) + ' s', hi: false, log: true },
    { key: 'speed.ttfa', group: 'gPerf', label: 'Time to first answer token (s)', labelEs: 'Tiempo hasta la primera respuesta (s)', get: m => m.speed.ttfa, fmt: v => v.toFixed(1) + ' s', hi: false, log: true },
    { key: 'speed.task', group: 'gPerf', label: 'Time per Intelligence Index task', labelEs: 'Tiempo por tarea del índice', get: m => m.speed.task, fmt: secs, hi: false, log: true },
    { key: 'tokens', group: 'gPerf', label: 'Output tokens per index task', labelEs: 'Tokens de salida por tarea', get: m => m.tokens, fmt: tok, hi: false, log: true },
    { key: 'context', group: 'gInfo', label: 'Context window (tokens)', labelEs: 'Ventana de contexto (tokens)', get: m => m.context, fmt: tok, hi: true, log: true },
    { key: 'params', group: 'gInfo', label: 'Total parameters', labelEs: 'Parámetros totales', get: m => m.params, fmt: fmtB, hi: true, log: true },
    { key: 'active', group: 'gInfo', label: 'Active parameters', labelEs: 'Parámetros activos', get: m => m.active, fmt: fmtB, hi: true, log: true },
    { key: 'released', group: 'gInfo', label: 'Release date', labelEs: 'Fecha de lanzamiento', get: m => (m.released ? Date.parse(m.released) : null), fmt: v => new Date(v).toISOString().slice(0, 10), hi: true, date: true, noBar: true },
  );
  const MET = new Map(METRICS.map(x => [x.key, x]));
  const label = x => (lang === 'es' && x.labelEs) || x.label;
  const val = (x, m) => { const v = x.get(m); return typeof v === 'number' && isFinite(v) ? v : null; };

  // ---------------------------------------------------------------- state
  const MY_LIST = ['claude-opus-5-5', 'claude-fable-5-2', 'gpt-6-luna', 'gpt-6-2-astra', 'claude-haiku-5-5', 'gpt-6-2-sol', 'gpt-6-1-terra', 'claude-sonnet-5-5', 'glm-5-3', 'tencent-hy4', 'mistral-large-4', 'deepseek-v4-1-flash-1017', 'gpt-35-turbo'];
  const S = Object.assign({ preset: 'mine', sel: null, weights: 'all', dep: true, ov: 'gIdx', metric: 'idx.intelligence', orient: 'v', sy: 'idx.intelligence', sx: 'price.blended', sxscale: 'log', sAll: true, tcols: 'gIdx', tSel: false, q: '', sort: { k: 'idx.intelligence', dir: -1 } }, store.get('aai-state-v2', {}));
  const resolve = slug => bySlug.get(slug) || ALL.find(m => m.family === slug && !m.deprecated) || ALL.find(m => m.family === slug) || null;
  const urlModels = new URLSearchParams(location.search).get('models');
  if (urlModels) { S.preset = 'custom'; S.sel = urlModels.split(',').map(s => resolve(s.trim())).filter(Boolean).map(m => m.id); }
  const save = () => store.set('aai-state-v2', S);

  const pool = () => ALL.filter(m => (S.dep || !m.deprecated) && (S.weights === 'all' || (S.weights === 'open') === m.open));
  const top = (list, n) => list.filter(m => m.idx.intelligence != null).sort((a, b) => b.idx.intelligence - a.idx.intelligence).slice(0, n);
  function presetIds(p) {
    const P = pool();
    if (p === 'aa') return P.filter(m => m.featured).map(m => m.id);
    if (p === 'top') return top(P, 15).map(m => m.id);
    if (p === 'open') return top(P.filter(m => m.open), 15).map(m => m.id);
    if (p === 'mine') return MY_LIST.map(resolve).filter(Boolean).map(m => m.id);
    if (p === 'all') return P.map(m => m.id);
    return (S.sel || []).filter(id => byId.has(id));
  }
  const selected = () => { const ids = new Set(presetIds(S.preset)); return ALL.filter(m => ids.has(m.id) && (S.preset === 'custom' || S.preset === 'mine' || (S.dep || !m.deprecated))); };

  // ---------------------------------------------------------------- colours + tooltip
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const dark = () => document.documentElement.dataset.theme === 'dark';
  function lum(hex) { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return 0.5; const n = parseInt(m[1], 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; }
  const colorOf = m => { const c = m.color || '#8a8a8a'; const l = lum(c); return dark() && l < 0.18 ? '#a0a0a8' : !dark() && l > 0.92 ? '#8a8a8a' : c; };
  const tipEl = document.createElement('div'); tipEl.className = 'btip'; tipEl.hidden = true; document.body.appendChild(tipEl);
  const showTip = (ev, html) => { tipEl.innerHTML = html; tipEl.hidden = false; const w = tipEl.offsetWidth, h = tipEl.offsetHeight; let x = ev.clientX + 14, y = ev.clientY + 12; if (x + w > innerWidth - 8) x = ev.clientX - w - 14; if (y + h > innerHeight - 8) y = ev.clientY - h - 12; tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px'; };
  const hideTip = () => { tipEl.hidden = true; };
  function bindTips(el, lookup) {
    el.onmousemove = ev => { const g = ev.target.closest('[data-k]'); if (g && lookup(g.dataset.k)) showTip(ev, lookup(g.dataset.k)); else hideTip(); };
    el.onmouseleave = hideTip;
  }
  const mTip = (m, extra = '') => `<b>${esc(m.name)}</b><span>${esc(m.creator)} · ${m.open ? (lang === 'es' ? 'pesos abiertos' : 'open weights') : (lang === 'es' ? 'propietario' : 'proprietary')}${m.released ? ' · ' + m.released : ''}</span>${extra}`;

  // ---------------------------------------------------------------- bar chart
  function niceMax(v) { if (v <= 0) return 1; const e = 10 ** Math.floor(Math.log10(v)), f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; }
  function ticks(lo, hi, n = 4) { const step = niceMax((hi - lo) / n), out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(8)); return out; }
  /** Bars for one metric over the given models, best first. opts: orient 'v'|'h', compact (small multiple), height. */
  function barChart(el, x, models, opts = {}) {
    let items = models.map(m => ({ m, v: val(x, m) })).filter(d => d.v != null).sort((a, b) => (x.hi ? b.v - a.v : a.v - b.v));
    const total = items.length, cap = opts.compact ? 50 : 400;
    if (items.length > cap) items = items.slice(0, cap);
    const missing = models.filter(m => val(x, m) == null);
    if (!items.length) { el.innerHTML = `<p class="empty" style="padding:18px 6px">${t('none')}</p>`; return; }
    const W = Math.max(260, el.clientWidth || 600);
    const lo = Math.min(0, ...items.map(d => d.v)), hiV = Math.max(...items.map(d => d.v)), hi = x.min != null && lo >= 0 ? niceMax(hiV) : niceMax(hiV);
    const lo2 = lo < 0 ? -niceMax(-lo) : 0;
    let g = '';
    function note() {
      let o = total > items.length ? `<p class="note">${lang === 'es' ? `Mostrando los ${items.length} mejores de ${total}` : `Showing the top ${items.length} of ${total}`}</p>` : '';
      if (missing.length && !opts.compact) o += `<p class="note">${t('nodata')} (${missing.length}): ${missing.slice(0, 60).map(m => esc(m.short)).join(', ')}${missing.length > 60 ? '…' : ''}</p>`;
      return o;
    }
    const horiz = opts.orient === 'h' || (!opts.compact && items.length > 40);
    if (!horiz) {
      const n = items.length, compact = !!opts.compact;
      const longest = Math.min(compact ? 16 : 26, Math.max(...items.map(d => d.m.short.length)));
      const M = { l: compact ? 30 : 40, r: 6, t: 16, b: Math.max(34, longest * (compact ? 4.6 : 5.6) + 10) };
      const H = (opts.height || (compact ? 210 : 360)) + M.b;
      const iw = W - M.l - M.r, ih = H - M.t - M.b, bw = Math.min(iw / n, compact ? 64 : 84), pad = Math.min(bw * 0.22, 8), off = (iw - bw * n) / 2;
      const sy = v => M.t + ih - ((v - lo2) / (hi - lo2)) * ih;
      for (const tk of ticks(lo2, hi, compact ? 3 : 5)) g += `<line class="gridline" x1="${M.l}" x2="${W - M.r}" y1="${sy(tk)}" y2="${sy(tk)}"/><text x="${M.l - 5}" y="${sy(tk) + 4}" text-anchor="end">${x.date ? '' : (Math.abs(tk) >= 1e4 ? tok(tk) : +tk.toFixed(3))}</text>`;
      items.forEach((d, i) => {
        const x0 = M.l + off + i * bw + pad / 2, w = Math.max(1, bw - pad), y = sy(Math.max(0, d.v)), h = Math.abs(sy(d.v) - sy(0));
        const nm = d.m.short.length > longest ? d.m.short.slice(0, longest - 1) + '…' : d.m.short;
        g += `<g data-k="${d.m.id}"><rect class="bar" x="${x0}" y="${y}" width="${w}" height="${Math.max(h, 0.5)}" rx="${Math.min(3, w / 4)}" fill="${colorOf(d.m)}"/>`;
        if (bw >= (compact ? 15 : 13)) g += `<text class="val" x="${x0 + w / 2}" y="${(d.v >= 0 ? y : y + h) + (d.v >= 0 ? -4 : 11)}" text-anchor="middle"${bw < 26 ? ` font-size="${compact ? 8.5 : 9}"` : ''}>${esc(x.fmt(d.v))}</text>`;
        g += `<text class="mlab" transform="translate(${x0 + w / 2 + 3} ${M.t + ih + 8}) rotate(-50)" text-anchor="end">${esc(nm)}</text>`;
        g += `<rect x="${M.l + off + i * bw}" y="${M.t}" width="${bw}" height="${ih + M.b}" fill="transparent"/></g>`;
      });
      g += `<line class="zero" x1="${M.l}" x2="${W - M.r}" y1="${sy(0)}" y2="${sy(0)}"/>`;
      el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label(x))}">${g}</svg>` + note();
    } else {
      const rh = 20, M = { l: Math.min(230, W * 0.38), r: 56, t: 6, b: 22 }, H = M.t + M.b + items.length * rh;
      const iw = W - M.l - M.r, sx = v => M.l + ((v - lo2) / (hi - lo2)) * iw;
      for (const tk of ticks(lo2, hi, 5)) g += `<line class="gridline" x1="${sx(tk)}" x2="${sx(tk)}" y1="${M.t}" y2="${H - M.b}"/><text x="${sx(tk)}" y="${H - 6}" text-anchor="middle">${Math.abs(tk) >= 1e4 ? tok(tk) : +tk.toFixed(3)}</text>`;
      const maxc = Math.floor(M.l / 6.2);
      items.forEach((d, i) => {
        const y = M.t + i * rh, x0 = sx(Math.min(0, d.v)), w = Math.abs(sx(d.v) - sx(0));
        const nm = d.m.name.length > maxc ? d.m.name.slice(0, maxc - 1) + '…' : d.m.name;
        g += `<g data-k="${d.m.id}"><text class="mlab" x="${M.l - 6}" y="${y + 14}" text-anchor="end" style="fill:var(--fg)">${esc(nm)}</text><rect class="bar" x="${x0}" y="${y + 3}" width="${Math.max(w, 0.5)}" height="${rh - 6}" rx="3" fill="${colorOf(d.m)}"/><text class="val" x="${sx(Math.max(0, d.v)) + 4}" y="${y + 14}">${esc(x.fmt(d.v))}</text><rect x="0" y="${y}" width="${W}" height="${rh}" fill="transparent"/></g>`;
      });
      el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label(x))}">${g}</svg>` + note();
    }
    bindTips(el, k => { const m = byId.get(k); if (!m) return null; const v = val(x, m); return mTip(m, `<br>${esc(label(x))}: <b style="display:inline">${esc(x.fmt(v))}</b>`); });
    el.querySelectorAll('[data-k]').forEach(n => n.addEventListener('click', () => { const m = byId.get(n.dataset.k); if (m) window.open(`https://artificialanalysis.ai/models/${m.family}`, '_blank', 'noopener'); }));
    return missing;
  }

  // ---------------------------------------------------------------- picker
  const PRESETS = [['mine', 'pMine'], ['aa', 'pAA'], ['top', 'pTop'], ['open', 'pOpen'], ['all', 'pAll'], ['custom', 'pCustom']];
  function seg(el, opts, cur, on) {
    el.innerHTML = opts.map(([k, l]) => `<button data-k="${k}" aria-pressed="${k === cur}">${esc(t(l))}</button>`).join('');
    el.querySelectorAll('button').forEach(b => b.onclick = () => on(b.dataset.k));
  }
  function drawPicker() {
    seg($('#presets'), PRESETS, S.preset, k => { if (k === 'custom' && !S.sel) S.sel = presetIds(S.preset); S.preset = k; save(); drawAll(); });
    seg($('#weights'), [['all', 'wAll'], ['open', 'wOpen'], ['closed', 'wClosed']], S.weights, k => { S.weights = k; save(); drawAll(); });
    $('#showDep').checked = S.dep;
    const sel = selected();
    $('#selchips').innerHTML = `<span class="note" style="flex:none;align-self:center">${sel.length} ${t('selected')} ${t('of')} ${pool().length}</span>` + sel.map(m => `<span class="mc"><i style="background:${colorOf(m)}"></i>${esc(m.short)}<button data-x="${m.id}" title="×">×</button></span>`).join('');
    $('#selchips').querySelectorAll('button[data-x]').forEach(b => b.onclick = () => { const ids = presetIds(S.preset).filter(i => i !== b.dataset.x); S.sel = ids; S.preset = 'custom'; save(); drawAll(); });
  }
  function drawPickList() {
    const panel = $('#pickPanel'), q = (panel.querySelector('input[type=search]')?.value || '').toLowerCase();
    const ids = new Set(presetIds(S.preset));
    const list = pool().filter(m => !q || (m.name + ' ' + m.creator + ' ' + m.slug).toLowerCase().includes(q));
    const groups = new Map();
    for (const m of list.sort((a, b) => (b.idx.intelligence ?? -1) - (a.idx.intelligence ?? -1))) { if (!groups.has(m.creator)) groups.set(m.creator, []); groups.get(m.creator).push(m); }
    const creators = [...groups.keys()].sort((a, b) => (groups.get(b)[0].idx.intelligence ?? -1) - (groups.get(a)[0].idx.intelligence ?? -1));
    panel.querySelector('.list').innerHTML = creators.map(c => `<div class="lab">${esc(c)}</div>` + groups.get(c).map(m => `<label class="it"><input type="checkbox" data-id="${m.id}" ${ids.has(m.id) ? 'checked' : ''}> ${esc(m.name)} ${m.open ? '<span class="tag">open</span>' : ''}${m.deprecated ? '<span class="tag">dep.</span>' : ''}<span class="ix">${m.idx.intelligence != null ? m.idx.intelligence.toFixed(1) : '–'}</span></label>`).join('')).join('') || `<p class="empty">–</p>`;
    panel.querySelectorAll('input[data-id]').forEach(cb => cb.onchange = () => {
      const cur = new Set(presetIds(S.preset)); cb.checked ? cur.add(cb.dataset.id) : cur.delete(cb.dataset.id);
      S.sel = [...cur]; S.preset = 'custom'; save(); drawAll(true);
    });
  }
  function initPicker() {
    const panel = $('#pickPanel');
    panel.innerHTML = `<div class="head"><input type="search" placeholder="${esc(t('filter'))}"><button class="chip" id="pkAdd">${t('addVisible')}</button><button class="chip" id="pkClear">${t('clear')}</button></div><div class="list"></div>`;
    panel.querySelector('input').oninput = drawPickList;
    $('#pkClear').onclick = () => { S.sel = []; S.preset = 'custom'; save(); drawAll(true); };
    $('#pkAdd').onclick = () => { const cur = new Set(presetIds(S.preset)); panel.querySelectorAll('input[data-id]').forEach(cb => cur.add(cb.dataset.id)); S.sel = [...cur]; S.preset = 'custom'; save(); drawAll(true); };
    $('#pickBtn').onclick = e => { e.stopPropagation(); panel.hidden = !panel.hidden; $('#pickBtn').setAttribute('aria-expanded', String(!panel.hidden)); if (!panel.hidden) { drawPickList(); panel.querySelector('input').focus(); } };
    document.addEventListener('click', e => { if (!panel.hidden && !panel.contains(e.target) && e.target !== $('#pickBtn')) { panel.hidden = true; $('#pickBtn').setAttribute('aria-expanded', 'false'); } });
    $('#showDep').onchange = e => { S.dep = e.target.checked; save(); drawAll(); };
    $('#shareBtn').onclick = async () => {
      const u = new URL(location.href); u.search = '?models=' + selected().map(m => m.slug).join(','); u.hash = '';
      try { await navigator.clipboard.writeText(u.toString()); $('#shareBtn').textContent = t('copied'); } catch (e) { prompt('URL', u.toString()); }
      setTimeout(() => { $('#shareBtn').textContent = t('share'); }, 1800);
    };
  }

  // ---------------------------------------------------------------- overview (small multiples)
  function drawOverview() {
    seg($('#ovgroup'), [['gIdx', 'gIdx'], ['gCap', 'gCap'], ['gBench', 'gBench'], ['gPerf', 'gPerf'], ['gInfo', 'gInfo']], S.ov, k => { S.ov = k; save(); drawOverview(); });
    const sel = selected();
    const mets = METRICS.filter(x => x.group === S.ov && !x.noBar && sel.some(m => val(x, m) != null));
    $('#ovcount').textContent = `${mets.length} ${lang === 'es' ? 'gráficos' : 'charts'} · ${sel.length} ${t('modelsN')}`;
    const grid = $('#ovgrid');
    grid.innerHTML = mets.map((x, i) => `<div class="mini"><h4 data-m="${x.key}" title="${esc(x.desc || '')}">${esc(label(x))}</h4><div class="sub">${x.hi ? '' : t('lower') + ' · '}${sel.filter(m => val(x, m) != null).length}/${sel.length} ${t('withData')}</div><div class="chart" id="mini${i}"></div></div>`).join('') || `<p class="empty">${t('none')}</p>`;
    mets.forEach((x, i) => barChart($('#mini' + i), x, sel, { compact: true }));
    grid.querySelectorAll('h4[data-m]').forEach(h => h.onclick = () => { S.metric = h.dataset.m; save(); drawExplore(); $('#explore').scrollIntoView(); });
  }

  // ---------------------------------------------------------------- explore one metric
  function metricOptions(el, cur, filter = () => true) {
    const groups = ['gIdx', 'gCap', 'gBench', 'gPerf', 'gInfo'];
    el.innerHTML = groups.map(gk => `<optgroup label="${esc(t(gk))}">${METRICS.filter(x => x.group === gk && filter(x)).map(x => `<option value="${x.key}" ${x.key === cur ? 'selected' : ''}>${esc(label(x))}</option>`).join('')}</optgroup>`).join('');
  }
  function drawExplore() {
    metricOptions($('#metric'), S.metric, x => !x.noBar);
    $('#metric').onchange = e => { S.metric = e.target.value; save(); drawExplore(); };
    seg($('#orient'), [['v', 'vert'], ['h', 'horiz']], S.orient, k => { S.orient = k; save(); drawExplore(); });
    const x = MET.get(S.metric) || MET.get('idx.intelligence');
    const n = ALL.filter(m => val(x, m) != null).length;
    $('#metricDesc').textContent = `${x.desc || ''}${x.hi ? '' : ' (' + t('lower') + ')'} · ${n} ${lang === 'es' ? 'modelos tienen esta métrica en total' : 'models have this metric overall'}.`;
    barChart($('#bigbar'), x, selected(), { orient: S.orient, height: 380 });
  }

  // ---------------------------------------------------------------- capability grouped bars
  function drawCaps() {
    const caps = METRICS.filter(x => x.group === 'gCap');
    const sel = selected().filter(m => caps.some(x => val(x, m) != null)).sort((a, b) => (b.idx.intelligence ?? 0) - (a.idx.intelligence ?? 0));
    const el = $('#capchart');
    if (!sel.length) { el.innerHTML = `<p class="empty">${t('none')}</p>`; $('#capLegend').innerHTML = ''; return; }
    const palette = ['#2f6fed', '#e5484d', '#2a9d5c', '#d19200', '#8a5cf6', '#0891b2'];
    const W = Math.max(300, el.clientWidth), M = { l: 36, r: 8, t: 12, b: 90 }, H = 340 + M.b, iw = W - M.l - M.r, ih = H - M.t - M.b;
    const gw = Math.min(iw / sel.length, 150), goff = (iw - gw * sel.length) / 2, bw = Math.max(1, (gw - Math.min(14, gw * 0.2)) / caps.length);
    const hi = niceMax(Math.max(...sel.flatMap(m => caps.map(x => val(x, m) ?? 0))));
    const sy = v => M.t + ih - (v / hi) * ih;
    let g = '';
    for (const tk of ticks(0, hi, 5)) g += `<line class="gridline" x1="${M.l}" x2="${W - M.r}" y1="${sy(tk)}" y2="${sy(tk)}"/><text x="${M.l - 5}" y="${sy(tk) + 4}" text-anchor="end">${tk}</text>`;
    sel.forEach((m, i) => {
      const gx = M.l + goff + i * gw + Math.min(7, gw * 0.1);
      caps.forEach((x, j) => { const v = val(x, m); if (v == null) return; g += `<g data-k="${m.id}|${x.key}"><rect class="bar" x="${gx + j * bw}" y="${sy(v)}" width="${Math.max(1, bw - 1)}" height="${sy(0) - sy(v)}" fill="${palette[j]}" rx="1.5"/></g>`; });
      g += `<text class="mlab" transform="translate(${M.l + goff + (i + 0.5) * gw + 3} ${M.t + ih + 8}) rotate(-50)" text-anchor="end">${esc(m.short.slice(0, 22))}</text>`;
    });
    g += `<line class="zero" x1="${M.l}" x2="${W - M.r}" y1="${sy(0)}" y2="${sy(0)}"/>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${g}</svg>`;
    bindTips(el, k => { const [id, mk] = k.split('|'), m = byId.get(id), x = MET.get(mk); return m && x ? mTip(m, `<br>${esc(label(x))}: <b style="display:inline">${x.fmt(val(x, m))}</b>`) : null; });
    $('#capLegend').innerHTML = caps.map((x, j) => `<span><i class="dot" style="background:${palette[j]}"></i>${esc(label(x))}</span>`).join('');
  }

  // ---------------------------------------------------------------- scatter
  const SC_PRESETS = [
    ['idx.intelligence', 'price.blended', 'log', { en: 'Intelligence vs price', es: 'Inteligencia vs precio' }],
    ['idx.intelligence', 'speed.tps', 'log', { en: 'Intelligence vs speed', es: 'Inteligencia vs velocidad' }],
    ['idx.intelligence', 'price.task', 'log', { en: 'Intelligence vs cost per task', es: 'Inteligencia vs coste por tarea' }],
    ['idx.intelligence', 'speed.task', 'log', { en: 'Intelligence vs time per task', es: 'Inteligencia vs tiempo por tarea' }],
    ['idx.intelligence', 'params', 'log', { en: 'Intelligence vs size', es: 'Inteligencia vs tamaño' }],
    ['idx.intelligence', 'released', 'lin', { en: 'Intelligence over time', es: 'Inteligencia en el tiempo' }],
    ['idx.progress', 'released', 'lin', { en: 'Progress Index over time', es: 'Progress Index en el tiempo' }],
    ['idx.omniscience', 'idx.intelligence', 'lin', { en: 'Omniscience vs intelligence', es: 'Omnisciencia vs inteligencia' }],
  ];
  function drawScatter() {
    $('#scpresets').innerHTML = SC_PRESETS.map(([y, x, sc, l], i) => `<button class="chip" data-i="${i}" aria-pressed="${S.sy === y && S.sx === x}">${esc(l[lang])}</button>`).join('');
    $('#scpresets').querySelectorAll('button').forEach(b => b.onclick = () => { const [y, x, sc] = SC_PRESETS[+b.dataset.i]; S.sy = y; S.sx = x; S.sxscale = sc; save(); drawScatter(); });
    metricOptions($('#sy'), S.sy, x => !x.date);
    metricOptions($('#sx'), S.sx);
    $('#sy').onchange = e => { S.sy = e.target.value; save(); drawScatter(); };
    $('#sx').onchange = e => { S.sx = e.target.value; const x = MET.get(S.sx); S.sxscale = x.log ? 'log' : 'lin'; save(); drawScatter(); };
    seg($('#sxscale'), [['lin', 'lin'], ['log', 'log']], S.sxscale, k => { S.sxscale = k; save(); drawScatter(); });
    $('#sAll').checked = S.sAll; $('#sAll').onchange = e => { S.sAll = e.target.checked; save(); drawScatter(); };
    const X = MET.get(S.sx), Y = MET.get(S.sy), el = $('#scat');
    const selIds = new Set(selected().map(m => m.id));
    const base = S.sAll ? pool() : selected();
    let pts = base.map(m => ({ m, x: val(X, m), y: val(Y, m), sel: selIds.has(m.id) })).filter(p => p.x != null && p.y != null);
    const logx = S.sxscale === 'log' && !X.date;
    if (logx) pts = pts.filter(p => p.x > 0);
    if (!pts.length) { el.innerHTML = `<p class="empty">${t('none')}</p>`; $('#scatLegend').innerHTML = ''; return; }
    const W = Math.max(300, el.clientWidth), H = Math.min(560, Math.max(340, W * 0.55)), M = { l: 52, r: 18, t: 14, b: 46 }, iw = W - M.l - M.r, ih = H - M.t - M.b;
    let x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x));
    if (logx) { x0 = 10 ** Math.floor(Math.log10(x0)); x1 = 10 ** Math.ceil(Math.log10(x1)); } else { const pad = (x1 - x0) * 0.05 || 1; x0 -= pad; x1 += pad; if (!X.date && x0 > 0 && x0 < (x1 - x0) * 0.3) x0 = 0; }
    let y0 = Math.min(0, ...pts.map(p => p.y)), y1 = niceMax(Math.max(...pts.map(p => p.y)));
    if (y0 < 0) y0 = -niceMax(-y0);
    const sx = logx ? v => M.l + (Math.log(v / x0) / Math.log(x1 / x0)) * iw : v => M.l + ((v - x0) / (x1 - x0)) * iw;
    const sy = v => M.t + ih - ((v - y0) / (y1 - y0)) * ih;
    let g = '';
    const xt = logx ? (() => { const o = []; for (let e = Math.log10(x0); e <= Math.log10(x1) + 1e-9; e++) for (const k of [1, 2, 5]) { const v = k * 10 ** e; if (v >= x0 && v <= x1) o.push(v); } return o; })() : X.date ? (() => { const o = []; const d0 = new Date(x0), d1 = new Date(x1); const months = (d1.getFullYear() - d0.getFullYear()) * 12 + d1.getMonth() - d0.getMonth(); const step = Math.max(1, Math.ceil(months / 8)); for (let d = new Date(d0.getFullYear(), d0.getMonth() + 1, 1); d <= d1; d.setMonth(d.getMonth() + step)) o.push(d.getTime()); return o; })() : ticks(x0, x1, 6);
    const xf = v => X.date ? new Date(v).toISOString().slice(0, 7) : X.fmt(v);
    let lastX = -1e9;
    for (const tk of xt) { const px = sx(tk); g += `<line class="gridline" x1="${px}" x2="${px}" y1="${M.t}" y2="${M.t + ih}"/>`; if (px - lastX > 44) { g += `<text x="${px}" y="${M.t + ih + 16}" text-anchor="middle">${esc(xf(tk))}</text>`; lastX = px; } }
    for (const tk of ticks(y0, y1, 6)) g += `<line class="gridline" x1="${M.l}" x2="${M.l + iw}" y1="${sy(tk)}" y2="${sy(tk)}"/><text x="${M.l - 6}" y="${sy(tk) + 4}" text-anchor="end">${Math.abs(tk) >= 1e4 ? tok(tk) : +tk.toFixed(3)}</text>`;
    g += `<line class="axisline" x1="${M.l}" x2="${M.l + iw}" y1="${M.t + ih}" y2="${M.t + ih}"/><line class="axisline" x1="${M.l}" x2="${M.l}" y1="${M.t}" y2="${M.t + ih}"/>`;
    g += `<text class="axtitle" x="${M.l + iw / 2}" y="${H - 6}" text-anchor="middle">${esc(label(X))}${logx ? ' (log)' : ''}</text><text class="axtitle" transform="translate(13 ${M.t + ih / 2}) rotate(-90)" text-anchor="middle">${esc(label(Y))}</text>`;
    const ord = [...pts].sort((a, b) => a.sel - b.sel);
    const labels = [], boxes = [];
    for (const p of ord) {
      const px = sx(p.x), py = sy(p.y), c = p.sel ? colorOf(p.m) : 'var(--muted)';
      g += `<g data-k="${p.m.id}"><circle cx="${px}" cy="${py}" r="${p.sel ? 6 : 3.5}" fill="${c}" fill-opacity="${p.sel ? .9 : .35}" stroke="${p.sel ? 'var(--card)' : 'none'}" stroke-width="1.2"/><circle cx="${px}" cy="${py}" r="10" fill="transparent"/></g>`;
      if (p.sel) labels.push({ p, px, py });
    }
    const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    for (const L of labels.sort((a, b) => b.p.y - a.p.y)) {
      const w = L.p.m.short.length * 5.6 + 4;
      for (const [dx, dy, an] of [[9, 4, 'start'], [-9, 4, 'end'], [0, -10, 'middle'], [0, 17, 'middle']]) {
        const bx = { x: an === 'start' ? L.px + dx : an === 'end' ? L.px + dx - w : L.px - w / 2, y: L.py + dy - 10, w, h: 12 };
        if (bx.x < M.l || bx.x + bx.w > W || bx.y < 0 || boxes.some(b => hit(b, bx))) continue;
        boxes.push(bx); g += `<text class="plabel" x="${L.px + dx}" y="${L.py + dy}" text-anchor="${an}">${esc(L.p.m.short)}</text>`; break;
      }
    }
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${g}</svg>`;
    bindTips(el, k => { const m = byId.get(k); return m ? mTip(m, `<br>${esc(label(Y))}: <b style="display:inline">${Y.fmt(val(Y, m))}</b><br>${esc(label(X))}: <b style="display:inline">${esc(xf(val(X, m)))}</b>`) : null; });
    $('#scatLegend').innerHTML = `<span>${pts.length} ${t('modelsN')}</span>` + [...new Map(pts.filter(p => p.sel).map(p => [p.m.creator, colorOf(p.m)])).entries()].map(([c, col]) => `<span><i class="dot" style="background:${col}"></i>${esc(c)}</span>`).join('');
  }

  // ---------------------------------------------------------------- agents
  function hbar(el, rows, fmt, colorFn) {
    if (!rows.length) { el.innerHTML = `<p class="empty">–</p>`; return; }
    const W = Math.max(300, el.clientWidth), rh = 20, M = { l: Math.min(330, W * 0.45), r: 50, t: 4, b: 20 }, H = M.t + M.b + rows.length * rh;
    const hi = niceMax(Math.max(...rows.map(r => r.v))), iw = W - M.l - M.r, sx = v => M.l + (v / hi) * iw;
    let g = '';
    for (const tk of ticks(0, hi, 5)) g += `<line class="gridline" x1="${sx(tk)}" x2="${sx(tk)}" y1="${M.t}" y2="${H - M.b}"/><text x="${sx(tk)}" y="${H - 5}" text-anchor="middle">${tk}</text>`;
    const maxc = Math.floor(M.l / 6);
    rows.forEach((r, i) => { const y = M.t + i * rh; const nm = r.label.length > maxc ? r.label.slice(0, maxc - 1) + '…' : r.label; g += `<g data-k="${i}"><text class="mlab" x="${M.l - 6}" y="${y + 14}" text-anchor="end" style="fill:var(--fg)">${esc(nm)}</text><rect class="bar" x="${M.l}" y="${y + 3}" width="${Math.max(0.5, sx(r.v) - M.l)}" height="${rh - 6}" rx="3" fill="${colorFn(r)}"/><text class="val" x="${sx(r.v) + 4}" y="${y + 14}">${fmt(r.v)}</text><rect x="0" y="${y}" width="${W}" height="${rh}" fill="transparent"/></g>`; });
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${g}</svg>`;
    bindTips(el, k => rows[+k] && rows[+k].tip);
  }
  function drawAgents() {
    const ca = (data.codingAgents || []).map(r => ({ v: r.index, label: r.label, raw: r, tip: `<b>${esc(r.agent)}</b><span>${esc(r.model || '')}${r.default ? ' · ' + t('agentDefault') : ''}</span><br>Coding Agent Index: <b style="display:inline">${r.index.toFixed(1)}</b>` }));
    hbar($('#codingChart'), ca, v => v.toFixed(1), r => r.raw.color && lum(r.raw.color) > 0.12 && lum(r.raw.color) < 0.92 ? r.raw.color : css('--brand'));
    const sa = (data.searchApi || []).map(r => ({ v: r.index, label: `${r.provider}${r.variant ? ' (' + r.variant + ')' : ''} · ${r.answerModel || ''}`, raw: r, tip: `<b>${esc(r.provider)}${r.variant ? ' · ' + esc(r.variant) : ''}</b><span>${esc(r.answerModel || '')}${r.baseline ? ' · ' + t('baseline') : ''}</span><br>Index: <b style="display:inline">${r.index.toFixed(1)}</b>${r.browsecomp != null ? `<br>BrowseComp: ${(100 * r.browsecomp).toFixed(1)}%` : ''}${r.deepsearchqa != null ? `<br>DeepSearchQA F1: ${(100 * r.deepsearchqa).toFixed(1)}%` : ''}${r.latency != null ? `<br>${lang === 'es' ? 'Latencia' : 'Latency'}: ${r.latency} s` : ''}` }));
    hbar($('#searchChart'), sa, v => v.toFixed(1), r => (r.raw.baseline ? css('--muted') : r.raw.native ? css('--moe') : css('--brand')));
    const dm = (data.decisionModels || []).filter(r => r.v != null).map(r => ({ v: r.v, label: r.name || r.slug, raw: r, tip: `<b>${esc(r.name || r.slug)}</b><span>${esc(r.creator || '')}${r.host && r.host !== r.creator ? ' · ' + esc(r.host) : ''}</span><br>Decision Index: <b style="display:inline">${r.v.toFixed(1)}</b>${r.acc != null ? `<br>${lang === 'es' ? 'Precisión' : 'Accuracy'}: ${r.acc.toFixed(1)}` : ''}` }));
    hbar($('#decisionChart'), dm, v => v.toFixed(1), r => (r.raw.color && lum(r.raw.color) > 0.12 && lum(r.raw.color) < 0.92 ? r.raw.color : css('--lookup')));
  }

  // ---------------------------------------------------------------- table
  const INFO_COLS = [
    { key: 'open', label: () => t('open'), get: m => (m.open ? 1 : 0), fmt: v => (v ? t('yes') : t('no')) },
    { key: 'released', label: () => t('released'), get: m => m.released, fmt: v => v, str: true },
    { key: 'params', label: () => t('params'), get: m => m.params, fmt: v => +v.toFixed(1) },
    { key: 'active', label: () => t('active'), get: m => m.active, fmt: v => +v.toFixed(1) },
    { key: 'context', label: () => t('context'), get: m => m.context, fmt: tok },
    { key: 'license', label: () => t('license'), get: m => m.license, fmt: v => v, str: true },
    { key: 'effort', label: () => 'Effort', get: m => m.effort, fmt: v => v, str: true },
  ];
  function tableCols() {
    if (S.tcols === 'gInfo') return INFO_COLS;
    return METRICS.filter(x => x.group === S.tcols && !x.date).map(x => ({ key: x.key, label: () => label(x), get: m => val(x, m), fmt: x.fmt, title: x.desc }));
  }
  function drawTable() {
    seg($('#tcols'), [['gIdx', 'gIdx'], ['gCap', 'gCap'], ['gBench', 'gBench'], ['gPerf', 'gPerf'], ['gInfo', 'gInfo']], S.tcols, k => { S.tcols = k; save(); drawTable(); });
    $('#tSel').checked = S.tSel; $('#tSel').onchange = e => { S.tSel = e.target.checked; save(); drawTable(); };
    const cols = tableCols(), q = S.q.toLowerCase(), selIds = new Set(selected().map(m => m.id));
    let rows = (S.tSel ? selected() : pool()).filter(m => !q || (m.name + ' ' + m.creator).toLowerCase().includes(q));
    const all = [{ key: 'name', label: () => t('name'), get: m => m.name, str: true }, { key: 'creator', label: () => t('creator'), get: m => m.creator, str: true }, ...cols];
    const sc = all.find(c => c.key === S.sort.k) || all.find(c => c.key === 'idx.intelligence') || all[2] || all[0];
    rows.sort((a, b) => { const va = sc.get(a), vb = sc.get(b); if (va == null && vb == null) return 0; if (va == null) return 1; if (vb == null) return -1; return (sc.str ? String(va).localeCompare(String(vb)) : va - vb) * S.sort.dir; });
    $('#tbl').innerHTML = `<thead><tr>${all.map(c => `<th class="${c.str && (c.key === 'name' || c.key === 'creator') ? 'l' : ''}" data-k="${c.key}" title="${esc(c.title || '')}">${esc(c.label())}${sc.key === c.key ? (S.sort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead><tbody>${rows.map(m => `<tr class="${selIds.has(m.id) ? 'sel' : ''}"><td class="name l"><i style="background:${colorOf(m)}"></i><a href="https://artificialanalysis.ai/models/${esc(m.family)}" target="_blank" rel="noopener">${esc(m.name)}</a></td><td class="l">${esc(m.creator)}</td>${cols.map(c => { const v = c.get(m); return v == null ? '<td class="na">–</td>' : `<td>${esc(c.fmt(v))}</td>`; }).join('')}</tr>`).join('')}</tbody>`;
    $('#tbl').querySelectorAll('th[data-k]').forEach(th => th.onclick = () => { const k = th.dataset.k, c = all.find(x => x.key === k); S.sort = { k, dir: S.sort.k === k ? -S.sort.dir : c.str ? 1 : -1 }; save(); drawTable(); });
    $('#csvBtn').onclick = () => {
      const allCols = [{ key: 'name', label: () => 'name', get: m => m.name }, { key: 'slug', label: () => 'slug', get: m => m.slug }, { key: 'creator', label: () => 'creator', get: m => m.creator }, ...INFO_COLS, ...METRICS.map(x => ({ key: x.key, label: () => x.label, get: m => (x.date ? m.released : val(x, m)) }))];
      const cell = v => (v == null ? '' : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
      const csv = [allCols.map(c => cell(c.label())).join(','), ...rows.map(m => allCols.map(c => cell(c.get(m))).join(','))].join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `aa-all-indexes-${data.generated.slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
  }

  // ---------------------------------------------------------------- wiring
  function drawAll(keepPanel) {
    drawPicker(); drawOverview(); drawExplore(); drawCaps(); drawScatter(); drawAgents(); drawTable();
    if (keepPanel && !$('#pickPanel').hidden) drawPickList();
  }
  applyLang();
  $('#updated').textContent = `${t('updated')}: ${data.generated.replace('T', ' ').replace('Z', ' UTC')} · ${data.count} ${t('modelsN')} · ${data.indexes.length} ${lang === 'es' ? 'índices' : 'indexes'} · ${data.benchmarks.length} benchmarks`;
  $('#q').value = S.q; $('#q').oninput = e => { S.q = e.target.value; save(); drawTable(); };
  $('#lang').onclick = () => { lang = lang === 'es' ? 'en' : 'es'; store.set('aai-lang', lang); applyLang(); initPicker(); $('#updated').textContent = `${t('updated')}: ${data.generated.replace('T', ' ').replace('Z', ' UTC')} · ${data.count} ${t('modelsN')} · ${data.indexes.length} ${lang === 'es' ? 'índices' : 'indexes'} · ${data.benchmarks.length} benchmarks`; drawAll(); };
  $('#theme').onclick = () => { const d = dark() ? 'light' : 'dark'; document.documentElement.dataset.theme = d; try { localStorage.setItem('theme', d); } catch (e) { /* ignore */ } drawAll(); };
  initPicker();
  drawAll();
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => drawAll(true), 150); });
})();
