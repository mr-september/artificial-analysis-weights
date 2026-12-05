/* Small SVG chart kit shared by the dashboard: vertical (stacked) bars, scatter with quadrant + Pareto frontier, step lines. No deps. */
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const dark = () => document.documentElement.dataset.theme === 'dark';
  function lum(hex) { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return 0.5; const n = parseInt(m[1], 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; }
  /** Lab colour, nudged so near-black stays visible in dark mode and near-white in light mode. */
  const fix = c => { c = c || '#8a8a8a'; const l = lum(c); return dark() && l < 0.18 ? '#b8b8c0' : !dark() && l > 0.92 ? '#8a8a8a' : c; };
  function niceStep(span, n) { const raw = span / n, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * mag; }
  function niceMax(v) { if (!(v > 0)) return 1; const e = 10 ** Math.floor(Math.log10(v)), f = v / e; return (f <= 1 ? 1 : f <= 1.2 ? 1.2 : f <= 1.5 ? 1.5 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 3 ? 3 : f <= 4 ? 4 : f <= 5 ? 5 : f <= 6 ? 6 : f <= 8 ? 8 : 10) * e; }
  function ticks(lo, hi, n = 5) { const st = niceStep(hi - lo || 1, n), o = []; for (let v = Math.ceil(lo / st) * st; v <= hi + st * 1e-6; v += st) o.push(+v.toPrecision(12)); return o; }
  function logTicks(a, b) { const o = []; for (let e = Math.floor(Math.log10(a)); e <= Math.ceil(Math.log10(b)); e++) for (const k of [1, 2, 5]) { const v = k * 10 ** e; if (v >= a * 0.999 && v <= b * 1.001) o.push(v); } return o; }
  const short = v => { const a = Math.abs(v); return a >= 1e9 ? +(v / 1e9).toFixed(1) + 'B' : a >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : a >= 1e4 ? +(v / 1e3).toFixed(0) + 'k' : a >= 1e3 ? +(v / 1e3).toFixed(1) + 'k' : +v.toPrecision(4) + ''; };

  // ------------------------------------------------------------ tooltip
  const tip = document.createElement('div'); tip.className = 'btip'; tip.hidden = true;
  document.addEventListener('DOMContentLoaded', () => document.body.appendChild(tip));
  if (document.body) document.body.appendChild(tip);
  function bindTips(el, lookup, click) {
    el.onmousemove = ev => {
      const g = ev.target.closest('[data-k]'); const html = g && lookup(g.dataset.k);
      if (!html) { tip.hidden = true; return; }
      tip.innerHTML = html; tip.hidden = false;
      const w = tip.offsetWidth, h = tip.offsetHeight; let x = ev.clientX + 14, y = ev.clientY + 12;
      if (x + w > innerWidth - 8) x = ev.clientX - w - 14; if (y + h > innerHeight - 8) y = ev.clientY - h - 12;
      tip.style.left = Math.max(4, x) + 'px'; tip.style.top = Math.max(4, y) + 'px';
    };
    el.onmouseleave = () => { tip.hidden = true; };
    el.onclick = ev => { const g = ev.target.closest('[data-k]'); if (g && click) click(g.dataset.k); };
  }

  /**
   * Vertical bars, best first by default (AA style). items: [{id, label, color, v} | {id, label, color, parts: {key: v}}]
   * opts: fmt, parts: [{key, label, color}] for stacked bars, height, sort ('desc'|'asc'|false), tip(item), click(id), max, unit
   */
  function vbar(el, items, opts = {}) {
    const fmt = opts.fmt || (v => short(v));
    // models without a value get no bar: they are named in a line under the chart (opts.keepMissing: true draws n/a stubs)
    const has = d => (opts.parts ? opts.parts.some(p => d.parts && d.parts[p.key] > 0) : d.v != null && isFinite(d.v));
    const missing = items.filter(d => !has(d)).map(d => ({ ...d, na: true, v: 0 }));
    items = items.filter(has);
    if (opts.parts) for (const d of items) d.v = opts.parts.reduce((s, p) => s + (d.parts[p.key] || 0), 0);
    if (opts.sort !== false) items.sort((a, b) => (opts.sort === 'asc' ? a.v - b.v : b.v - a.v));
    const naNames = missing.map(d => (d.name || d.label));
    const naLine = naNames.length ? `<p class="note nafoot">No data here for ${naNames.length === 1 ? '' : naNames.length + ' selected models: '}${esc(naNames.slice(0, 12).join(', '))}${naNames.length > 12 ? ` and ${naNames.length - 12} more` : ''}. ${opts.naWhy || 'Not every model is evaluated on every benchmark: older models were scored on the benchmarks of their time (see Classic benchmarks and Epoch AI), newer ones on the current suites.'}</p>` : '';
    if (!items.length) { el.innerHTML = `<p class="empty sm">${esc(opts.empty || 'No data for the selected models.')}</p>${naNames.length && naNames.length < 40 ? naLine : ''}`; return; }
    if (opts.keepMissing === true) items = items.concat(missing);
    const W = Math.max(240, el.clientWidth || 600), n = items.length;
    const longest = Math.min(opts.compact ? 18 : 26, Math.max(...items.map(d => d.label.length)));
    const M = { l: opts.compact ? 34 : 44, r: 8, t: 20, b: Math.max(40, longest * (opts.compact ? 4.4 : 5.2) + 14) };
    const ih = opts.height || (opts.compact ? 170 : 260), H = M.t + ih + M.b, iw = W - M.l - M.r;
    const lo = Math.min(0, ...items.map(d => d.v)), hiRaw = Math.max(...items.filter(d => !d.na).map(d => d.v));
    const hi = opts.max != null ? Math.max(opts.max, hiRaw) : niceMax(hiRaw), lo2 = lo < 0 ? -niceMax(-lo) : 0;
    const bw = Math.min(iw / n, opts.compact ? 46 : 62), off = (iw - bw * n) / 2, pad = Math.max(2, Math.min(bw * 0.18, 10));
    const sy = v => M.t + ih - ((v - lo2) / (hi - lo2)) * ih;
    let g = '';
    for (const t of ticks(lo2, hi, opts.compact ? 3 : 5)) g += `<line class="gridline" x1="${M.l}" x2="${W - M.r}" y1="${sy(t)}" y2="${sy(t)}"/><text x="${M.l - 6}" y="${sy(t) + 4}" text-anchor="end">${esc(opts.axisFmt ? opts.axisFmt(t) : short(t))}</text>`;
    items.forEach((d, i) => {
      const x0 = M.l + off + i * bw + pad / 2, w = bw - pad, col = fix(d.color);
      g += `<g data-k="${i}">`;
      if (d.na) {
        g += `<rect x="${x0}" y="${sy(0) - 14}" width="${w}" height="14" rx="2" fill="var(--soft)" stroke="var(--border)" stroke-dasharray="2 2"/><text class="na" x="${x0 + w / 2}" y="${sy(0) - 18}" text-anchor="middle">n/a</text>`;
      } else if (opts.parts) {
        let acc = 0;
        opts.parts.forEach((p, j) => { const v = d.parts[p.key] || 0; if (v <= 0) return; const y1 = sy(acc + v), y0 = sy(acc); g += `<rect class="bar" x="${x0}" y="${y1}" width="${w}" height="${Math.max(0.5, y0 - y1)}" fill="${p.color === 'lab' ? col : p.color}" ${p.color === 'lab' ? `fill-opacity="${1 - j * 0.3}"` : ''}/>`; acc += v; });
      } else {
        const y = sy(Math.max(0, d.v)), h = Math.abs(sy(d.v) - sy(0));
        g += `<rect class="bar${d.hl ? ' hl' : ''}" x="${x0}" y="${y}" width="${w}" height="${Math.max(0.5, h)}" rx="${Math.min(2.5, w / 5)}" fill="${col}" ${d.faint ? 'fill-opacity=".35"' : ''}/>`;
      }
      if (bw >= 16 && !d.na) g += `<text class="val" x="${x0 + w / 2}" y="${sy(Math.max(0, d.v)) - 5}" text-anchor="middle"${bw < 30 ? ' font-size="8.5"' : ''}>${esc(fmt(d.v))}</text>`;
      const lab = (d.label.length > longest ? d.label.slice(0, longest - 1) + '…' : d.label) + (d.faint ? ' *' : '');
      g += `<text class="mlab${d.hl ? ' hl' : ''}${d.na ? ' na' : ''}" transform="translate(${x0 + w / 2 + 3} ${M.t + ih + 9}) rotate(-45)" text-anchor="end">${esc(lab)}</text>`;
      g += `<rect x="${M.l + off + i * bw}" y="${M.t}" width="${bw}" height="${ih + M.b}" fill="transparent"/></g>`;
    });
    g += `<line class="zero" x1="${M.l}" x2="${W - M.r}" y1="${sy(0)}" y2="${sy(0)}"/>`;
    const legend = opts.parts ? `<div class="legend">${opts.parts.map((p, j) => `<span><i class="dot" style="background:${p.color === 'lab' ? css('--fg') : p.color};${p.color === 'lab' ? `opacity:${1 - j * 0.3}` : ''}"></i>${esc(p.label)}</span>`).join('')}</div>` : '';
    const nNa = items.filter(d => d.na).length, nAlt = items.filter(d => d.faint).length;
    const foot = (nNa ? `<p class="note nafoot">n/a: no source (Artificial Analysis, its archive, Epoch AI, Open LLM Leaderboard, LMArena, LiveBench, Aider, models.dev, OpenRouter) has this for ${nNa} of the ${items.length} selected models.</p>` : opts.keepMissing === true ? '' : naLine) + (nAlt ? `<p class="note nafoot">* value from another version or effort level of the same model, or the last value a source published (hover for which).</p>` : '');
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img">${g}</svg>${legend}${foot}`;
    bindTips(el, k => { const d = items[+k]; if (!d) return null; if (d.na) return `<b>${esc(d.name || d.label)}</b>${d.sub ? `<span>${esc(d.sub)}</span>` : ''}<br>No data for this metric on Artificial Analysis`; if (opts.tip) return opts.tip(d); let t = `<b>${esc(d.name || d.label)}</b>${d.sub ? `<span>${esc(d.sub)}</span>` : ''}<br>${esc(opts.unit || '')} <b class="in">${esc(fmt(d.v))}</b>`; if (opts.parts) t += opts.parts.map(p => `<br><span>${esc(p.label)}:</span> ${esc(fmt(d.parts[p.key] || 0))}`).join(''); return t; }, k => items[+k] && opts.click && opts.click(items[+k]));
  }

  /**
   * Scatter. pts: [{id, x, y, color, label, sel, tip}]. opts: xlog, ylog, xDate, xTitle, yTitle, xFmt, yFmt,
   * quadrant: 'lowX' (top-left is attractive: high y, low x) | 'highX', pareto: same values, labels (bool)
   */
  function scatter(el, pts, opts = {}) {
    const notPlotted = pts.filter(p => p.sel && !(p.x != null && p.y != null && isFinite(p.x) && isFinite(p.y) && (!opts.xlog || p.x > 0))).map(p => p.label);
    pts = pts.filter(p => p.x != null && p.y != null && isFinite(p.x) && isFinite(p.y) && (!opts.xlog || p.x > 0));
    if (!pts.length) { el.innerHTML = `<p class="empty sm">${esc(opts.empty || 'No data for the selected models.')}</p>`; return; }
    const W = Math.max(260, el.clientWidth || 600), H = opts.height || Math.min(520, Math.max(320, W * 0.52)), M = { l: 54, r: 20, t: 14, b: 46 };
    const iw = W - M.l - M.r, ih = H - M.t - M.b;
    let x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x));
    if (opts.xlog) { x0 = 10 ** Math.floor(Math.log10(x0)); x1 = 10 ** Math.ceil(Math.log10(x1)); if (x1 / x0 > 1e5) x0 = x1 / 1e5; }
    else { const pad = (x1 - x0) * 0.06 || Math.abs(x1) * 0.1 || 1; x0 -= pad; x1 += pad; if (!opts.xDate && x0 < 0 && Math.min(...pts.map(p => p.x)) >= 0) x0 = 0; }
    let y0 = Math.min(0, ...pts.map(p => p.y)), y1 = niceMax(Math.max(...pts.map(p => p.y)) * 1.04);
    if (y0 < 0) y0 = -niceMax(-y0);
    const sx = opts.xlog ? v => M.l + (Math.log(v / x0) / Math.log(x1 / x0)) * iw : v => M.l + ((v - x0) / (x1 - x0)) * iw;
    const sy = v => M.t + ih - ((v - y0) / (y1 - y0)) * ih;
    let g = '';
    const sel = pts.filter(p => p.sel);
    if (opts.quadrant && sel.length >= 2) {  // shade the attractive quadrant split at the medians of the selected models
      const med = a => { const s = [...a].sort((p, q) => p - q), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
      const mx = med(sel.map(p => p.x)), my = med(sel.map(p => p.y));
      const qx = opts.quadrant === 'lowX' ? M.l : sx(mx), qw = opts.quadrant === 'lowX' ? sx(mx) - M.l : M.l + iw - sx(mx);
      g += `<rect x="${qx}" y="${M.t}" width="${Math.max(0, qw)}" height="${Math.max(0, sy(my) - M.t)}" fill="var(--good)" fill-opacity=".07"/>`;
      g += `<line class="qline" x1="${sx(mx)}" x2="${sx(mx)}" y1="${M.t}" y2="${M.t + ih}"/><line class="qline" x1="${M.l}" x2="${M.l + iw}" y1="${sy(my)}" y2="${sy(my)}"/>`;
      g += `<text class="qlab" x="${opts.quadrant === 'lowX' ? M.l + 6 : M.l + iw - 6}" y="${M.t + 13}" text-anchor="${opts.quadrant === 'lowX' ? 'start' : 'end'}">Most attractive quadrant</text>`;
    }
    const xt = opts.xlog ? logTicks(x0, x1) : opts.xDate ? (() => { const o = [], d0 = new Date(x0), d1 = new Date(x1), months = (d1.getFullYear() - d0.getFullYear()) * 12 + d1.getMonth() - d0.getMonth(), step = Math.max(1, Math.ceil(months / 8)); for (let d = new Date(d0.getFullYear(), d0.getMonth() + 1, 1); d <= d1; d.setMonth(d.getMonth() + step)) o.push(d.getTime()); return o; })() : ticks(x0, x1, 6);
    const xf = opts.xDate ? (v => new Date(v).toISOString().slice(0, 7)) : (opts.xFmt || short);
    let last = -1e9;
    for (const t of xt) { const px = sx(t); g += `<line class="gridline" x1="${px}" x2="${px}" y1="${M.t}" y2="${M.t + ih}"/>`; if (px - last > 46) { g += `<text x="${px}" y="${M.t + ih + 16}" text-anchor="middle">${esc(xf(t))}</text>`; last = px; } }
    for (const t of ticks(y0, y1, 6)) g += `<line class="gridline" x1="${M.l}" x2="${M.l + iw}" y1="${sy(t)}" y2="${sy(t)}"/><text x="${M.l - 6}" y="${sy(t) + 4}" text-anchor="end">${esc((opts.yFmt || short)(t))}</text>`;
    g += `<line class="axisline" x1="${M.l}" x2="${M.l + iw}" y1="${M.t + ih}" y2="${M.t + ih}"/><line class="axisline" x1="${M.l}" x2="${M.l}" y1="${M.t}" y2="${M.t + ih}"/>`;
    g += `<text class="axtitle" x="${M.l + iw / 2}" y="${H - 6}" text-anchor="middle">${esc(opts.xTitle || '')}${opts.xlog ? ' (log scale)' : ''}</text><text class="axtitle" transform="translate(13 ${M.t + ih / 2}) rotate(-90)" text-anchor="middle">${esc(opts.yTitle || '')}</text>`;
    if (opts.pareto) {  // models that nothing beats on both axes
      const base = (sel.length >= 2 ? sel : pts).slice().sort((a, b) => (opts.pareto === 'lowX' ? a.x - b.x || b.y - a.y : b.x - a.x || b.y - a.y));
      const f = []; let best = -Infinity;
      for (const p of base) if (p.y > best) { f.push(p); best = p.y; }
      if (f.length > 1) g += `<path class="pareto" d="${f.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`).join('')}"/>`;
    }
    const order = pts.map((p, i) => i).sort((a, b) => (pts[a].sel ? 1 : 0) - (pts[b].sel ? 1 : 0));
    for (const i of order) { const p = pts[i], px = sx(p.x), py = sy(p.y); g += `<g data-k="${i}"><circle cx="${px}" cy="${py}" r="${p.sel ? 6 : 3.2}" fill="${p.sel ? fix(p.color) : 'var(--muted)'}" fill-opacity="${p.sel ? .92 : .3}" stroke="${p.sel ? 'var(--card)' : 'none'}" stroke-width="1.3"/><circle cx="${px}" cy="${py}" r="10" fill="transparent"/></g>`; }
    // labels for selected points, avoiding overlaps
    const boxes = [], hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    for (const p of sel.slice().sort((a, b) => b.y - a.y)) {
      const px = sx(p.x), py = sy(p.y), w = p.label.length * 5.6 + 4;
      for (const [dx, dy, an] of [[9, 4, 'start'], [-9, 4, 'end'], [0, -10, 'middle'], [0, 18, 'middle'], [9, -8, 'start'], [-9, 14, 'end']]) {
        const b = { x: an === 'start' ? px + dx : an === 'end' ? px + dx - w : px - w / 2, y: py + dy - 10, w, h: 12 };
        if (b.x < M.l || b.x + b.w > W || b.y < 0 || b.y + b.h > M.t + ih || boxes.some(o => hit(o, b))) continue;
        boxes.push(b); g += `<text class="plabel" x="${px + dx}" y="${py + dy}" text-anchor="${an}">${esc(p.label)}</text>`; break;
      }
    }
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img">${g}</svg>` + (notPlotted.length ? `<p class="note">Not plotted, no data for one of the axes: ${notPlotted.map(esc).join(', ')}</p>` : '');
    bindTips(el, k => pts[+k] && (pts[+k].tip || `<b>${esc(pts[+k].label)}</b>`), k => pts[+k] && opts.click && opts.click(pts[+k]));
  }

  // distinct styles for series that share a lab colour: lighter/darker shades and dash patterns
  function shade(hex, k) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m || !k) return hex;
    const n = parseInt(m[1], 16), f = [0, 0.45, -0.35, 0.7, -0.55][k % 5], c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)));
    return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  }
  const DASH = ['', '6 3', '2 3', '10 3 2 3', '1 2'];

  /** Step lines over time. series: [{name, color, pts: [{x, y, label}]}] (x = ms timestamp).
   *  opts: yTitle, height, extend (continue each line to the right edge), marks, missing, empty */
  function lines(el, series, opts = {}) {
    series = series.filter(s => s.pts.length);
    if (!series.length) { el.innerHTML = `<p class="empty sm">${esc(opts.empty || 'No data.')}</p>`; return; }
    const marks = (opts.marks || []).filter(m => m.x != null && m.y != null);
    const all = series.flatMap(s => s.pts).concat(marks);
    // styles: same lab colour -> different shade + dash
    const used = new Map();
    series.forEach(s => { const c = fix(s.color); const k = used.get(c) || 0; used.set(c, k + 1); s._c = shade(c, k); s._dash = DASH[k % DASH.length]; });
    const longest = Math.min(30, Math.max(...series.map(s => s.name.length)));
    const W = Math.max(300, el.clientWidth || 600), H = opts.height || 380;
    const M = { l: 52, r: Math.min(W * 0.32, longest * 6.3 + 34), t: 14, b: 36 }, iw = W - M.l - M.r, ih = H - M.t - M.b;
    const x0 = Math.min(...all.map(p => p.x)), x1 = Math.max(...all.map(p => p.x)), y1 = niceMax(Math.max(...all.map(p => p.y)) * 1.04), y0 = Math.min(0, ...all.map(p => p.y));
    const span = (x1 - x0) || 864e5, sx = v => M.l + ((v - x0) / span) * iw, sy = v => M.t + ih - ((v - y0) / (y1 - y0)) * ih;
    let g = '';
    // x ticks: years, or quarters when the range is short
    const yrs = new Date(x1).getUTCFullYear() - new Date(x0).getUTCFullYear();
    for (let yr = new Date(x0).getUTCFullYear(); yr <= new Date(x1).getUTCFullYear(); yr++) for (const mo of (yrs <= 2 ? [0, 3, 6, 9] : [0])) {
      const t = Date.UTC(yr, mo, 1); if (t < x0 || t > x1) continue;
      g += `<line class="gridline" x1="${sx(t)}" x2="${sx(t)}" y1="${M.t}" y2="${M.t + ih}"/><text x="${sx(t)}" y="${M.t + ih + 16}" text-anchor="middle">${mo ? yr + '-' + String(mo + 1).padStart(2, '0') : yr}</text>`;
    }
    for (const t of ticks(y0, y1, 6)) g += `<line class="gridline" x1="${M.l}" x2="${M.l + iw}" y1="${sy(t)}" y2="${sy(t)}"/><text x="${M.l - 6}" y="${sy(t) + 4}" text-anchor="end">${short(t)}</text>`;
    g += `<line class="axisline" x1="${M.l}" x2="${M.l + iw}" y1="${M.t + ih}" y2="${M.t + ih}"/><text class="axtitle" transform="translate(13 ${M.t + ih / 2}) rotate(-90)" text-anchor="middle">${esc(opts.yTitle || '')}</text>`;
    const flat = [], ends = [];
    series.forEach((s, si) => {
      let d = '', prev = null;
      for (const p of s.pts) { const px = sx(p.x), py = sy(p.y); d += prev ? `H${px.toFixed(1)}V${py.toFixed(1)}` : `M${px.toFixed(1)} ${py.toFixed(1)}`; prev = p; }
      const last = s.pts[s.pts.length - 1], endX = opts.extend ? M.l + iw : sx(last.x);
      if (opts.extend) d += `H${endX.toFixed(1)}`;
      let dots = '';
      s.pts.forEach(p => { flat.push({ s, p }); dots += `<g data-k="${flat.length - 1}"><circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="3" fill="${s._c}"/><circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="8" fill="transparent"/></g>`; });
      g += `<g class="ser" data-s="${si}"><path d="${d}" fill="none" stroke="${s._c}" stroke-width="${s.width || 2.2}" ${s._dash ? `stroke-dasharray="${s._dash}"` : ''} stroke-linejoin="round"/><path d="${d}" fill="none" stroke="transparent" stroke-width="12"/>${dots}</g>`;
      ends.push({ si, x: endX, y: sy(last.y), name: s.name, c: s._c, dash: s._dash });
    });
    // end labels in the right margin, spread so they never overlap, each tied to its line end by a leader
    ends.sort((a, b) => a.y - b.y);
    const gap = 13, top = M.t + 4, bottom = M.t + ih + 10;
    const ys = ends.map(e => e.y);
    for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i], i ? ys[i - 1] + gap : top);
    for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i], i < ys.length - 1 ? ys[i + 1] - gap : bottom);
    for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i], i ? ys[i - 1] + gap : top);  // re-pass after clamping at the bottom
    const lx = M.l + iw + 14;
    ends.forEach((e, i) => {
      const nm = e.name.length > longest ? e.name.slice(0, longest - 1) + '…' : e.name;
      g += `<g class="ser lab" data-s="${e.si}"><path d="M${e.x.toFixed(1)} ${e.y.toFixed(1)}H${(lx - 8).toFixed(1)}L${(lx - 3).toFixed(1)} ${ys[i].toFixed(1)}" fill="none" stroke="${e.c}" stroke-opacity=".55" stroke-width="1" ${e.dash ? `stroke-dasharray="${e.dash}"` : ''}/><circle cx="${e.x}" cy="${e.y}" r="4" fill="${e.c}" stroke="var(--card)" stroke-width="1.5"/><text class="endlab" x="${lx}" y="${ys[i] + 4}" style="fill:${e.c}">${esc(nm)}</text></g>`;
    });
    // markers (progress chart: selected models)
    const boxes = [], hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    for (const mk of marks) {
      flat.push({ s: { name: mk.sub || '' }, p: mk });
      const px = sx(mk.x), py = sy(mk.y), c = fix(mk.color), w = mk.label.length * 5.6 + 4;
      g += `<g data-k="${flat.length - 1}"><circle cx="${px}" cy="${py}" r="6" fill="${c}" stroke="var(--card)" stroke-width="1.5"/><circle cx="${px}" cy="${py}" r="10" fill="transparent"/></g>`;
      for (const [dx, dy, an] of [[9, 4, 'start'], [-9, 4, 'end'], [0, -11, 'middle'], [0, 19, 'middle']]) {
        const b = { x: an === 'start' ? px + dx : an === 'end' ? px + dx - w : px - w / 2, y: py + dy - 10, w, h: 12 };
        if (b.x < M.l || b.x + b.w > M.l + iw || b.y < 0 || boxes.some(o => hit(o, b))) continue;
        boxes.push(b); g += `<text class="plabel" x="${px + dx}" y="${py + dy}" text-anchor="${an}">${esc(mk.label)}</text>`; break;
      }
    }
    const legend = series.length > 1 ? `<div class="legend serleg">${series.map((s, si) => `<span data-s="${si}"><svg width="22" height="8"><path d="M0 4H22" stroke="${s._c}" stroke-width="2.5" ${s._dash ? `stroke-dasharray="${s._dash}"` : ''}/></svg>${esc(s.name)}</span>`).join('')}</div>` : '';
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img">${g}</svg>${legend}` + (opts.missing && opts.missing.length ? `<p class="note">Not plotted, no data: ${opts.missing.map(esc).join(', ')}</p>` : '');
    // hover a line, its label or its legend entry: highlight that series, fade the others
    const svg = el.querySelector('svg');
    let pinned = null;
    const focus = si => { el.classList.toggle('focus', si != null); el.querySelectorAll('[data-s]').forEach(n => n.classList.toggle('on', si != null && n.dataset.s === String(si))); };
    el.addEventListener('mouseover', e => { const n = e.target.closest('[data-s]'); if (pinned == null) focus(n ? n.dataset.s : null); });
    el.addEventListener('mouseleave', () => { if (pinned == null) focus(null); });
    el.addEventListener('click', e => { const n = e.target.closest('[data-s]'); pinned = n && pinned !== n.dataset.s ? n.dataset.s : null; focus(pinned); });
    bindTips(svg, k => { const f = flat[+k]; return f && `<b>${esc(f.p.label || f.s.name)}</b><span>${esc(f.s.name)} · ${new Date(f.p.x).toISOString().slice(0, 10)}</span><br>${esc(opts.yTitle || '')}: <b class="in">${short(f.p.y)}</b>`; });
  }

  window.Charts = { vbar, scatter, lines, esc, fix, short, lum };
})();
