/* Default model selection shared by the dashboard and indexes.html: the latest models of the major labs, recomputed from the data. */
(function () {
  const day = 864e5, ts = d => (d ? Date.parse(d) : null);
  const LABS = [
    // 15 models in total: 3 + 3 + 3 + 2 + 1 + 1 + 2
    { key: 'anthropic', re: /^anthropic$/i, max: 3 }, { key: 'openai', re: /^openai$/i, max: 3 }, { key: 'google', re: /^google/i, max: 3 },
    { key: 'qwen', re: /^(alibaba|qwen)/i, max: 2 }, { key: 'kimi', re: /^(kimi|moonshot)/i, max: 1 }, { key: 'glm', re: /^(z ?ai|zhipu)/i, max: 1 },
    { key: 'deepseek', re: /^deepseek/i, max: 2 },
  ];
  const scored = m => m.idx.intelligence != null || m.idx.progress != null || Object.keys(m.bench).length > 3;
  const tierOf = m => (m.familyName || m.name).replace(/\(.*?\)/g, '').split(/\s+/).map(t => t.replace(/-?\d[\d.]*$/, '').replace(/^\d[\d.]*[a-z]?$/i, '')).filter(Boolean).join(' ').trim() || m.family;
  function latestDefaults(ALL) {
    const out = [];
    for (const lab of LABS) {
      const ms = ALL.filter(m => lab.re.test(m.creator) && !m.deprecated && m.released && scored(m));
      if (!ms.length) continue;
      const fams = new Map();  // family -> its best-scoring variant (the variant AA leads with)
      for (const m of ms) { const cur = fams.get(m.family); const sc = x => (x.idx.intelligence ?? -1) * 1000 + (x.idx.progress ?? 0); if (!cur || sc(m) > sc(cur)) fams.set(m.family, m); }
      const newest = Math.max(...[...fams.values()].map(m => ts(m.released)));
      const tiers = new Map();  // product tier -> newest family in it
      for (const m of fams.values()) { const k = tierOf(m), cur = tiers.get(k); if (!cur || ts(m.released) > ts(cur.released)) tiers.set(k, m); }
      const recent = [...tiers.values()].filter(m => ts(m.released) >= newest - 150 * day);
      recent.sort((a, b) => (b.idx.intelligence ?? -1) - (a.idx.intelligence ?? -1) || ts(b.released) - ts(a.released));
      // always keep the lab's single newest family, then fill with the strongest recent tiers
      const newestFam = [...fams.values()].sort((a, b) => ts(b.released) - ts(a.released))[0];
      const pick = [newestFam, ...recent.filter(m => m !== newestFam)].slice(0, lab.max);
      out.push(...pick.sort((a, b) => (b.idx.intelligence ?? -1) - (a.idx.intelligence ?? -1)));
    }
    return out.slice(0, 15).map(m => m.id);
  }
  window.latestDefaults = latestDefaults;
})();
