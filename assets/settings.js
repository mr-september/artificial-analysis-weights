/* Settings dialog (all pages): Artificial Analysis API key and "sync now". Talks to scripts/serve.py's /api/settings and /api/sync,
   which only answer requests from the local network. The key itself is never sent back to the browser. */
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const css = `
  .aaw-set-btn{font:inherit;font-size:13.5px;padding:7px 10px;border:0;border-radius:8px;background:none;color:var(--muted);cursor:pointer}
  .aaw-set-btn:hover{color:var(--fg);background:var(--soft)}
  @media (max-width:900px){.aaw-lbl{display:none}.aaw-set-btn{padding:7px 8px}}
  .aaw-modal{position:fixed;inset:0;z-index:100;display:grid;place-items:center;background:rgb(0 0 0/.45);padding:16px}
  .aaw-box{width:min(520px,100%);max-height:90vh;overflow:auto;background:var(--card);color:var(--fg);border:1px solid var(--border);border-radius:12px;padding:20px;box-shadow:0 20px 60px rgb(0 0 0/.35)}
  .aaw-box h2{margin:0 0 4px;font:500 22px/1.2 var(--serif)}
  .aaw-box p{margin:6px 0;font-size:13.5px;color:var(--muted)} .aaw-box a{color:var(--brand)}
  .aaw-box label{display:block;font-size:13px;font-weight:500;margin:14px 0 6px}
  .aaw-box input{width:100%;font:inherit;font-size:14px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--bg);color:var(--fg)}
  .aaw-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
  .aaw-row button{font:inherit;font-size:13.5px;padding:7px 12px;border-radius:8px;border:1px solid var(--border);background:var(--card);color:var(--fg);cursor:pointer}
  .aaw-row button.primary{background:var(--fg);color:var(--bg);border-color:var(--fg)}
  .aaw-row button:disabled{opacity:.5;cursor:default}
  .aaw-status{margin-top:12px;font-size:13px;padding:8px 10px;border-radius:8px;background:var(--soft)}
  .aaw-status.err{color:var(--bad)} .aaw-status.ok{color:var(--good)}
  .aaw-kv{display:grid;grid-template-columns:auto 1fr;gap:3px 12px;font-size:13px;margin-top:10px} .aaw-kv dt{color:var(--muted)} .aaw-kv dd{margin:0}`;
  document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
  const nav = document.querySelector('.bar nav:last-of-type') || document.querySelector('.bar nav');
  if (!nav) return;
  const btn = document.createElement('button');
  btn.className = 'aaw-set-btn'; btn.title = 'Settings: API keys, sync'; btn.setAttribute('aria-label', 'Settings');
  btn.innerHTML = '⚙<span class="aaw-lbl"> Settings</span>';
  nav.insertBefore(btn, nav.firstChild);

  async function call(method, path, body) {
    const r = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch (e) { /* not JSON */ }
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  }
  function open() {
    const m = document.createElement('div'); m.className = 'aaw-modal';
    m.innerHTML = `<div class="aaw-box" role="dialog" aria-modal="true" aria-label="Settings">
      <h2>Settings</h2>
      <p>Data is synced daily from Artificial Analysis (its pages, as a browser loads them), its archived copies, Epoch AI, the Open LLM Leaderboard, LMArena, LiveBench, Aider, models.dev and OpenRouter. None of them needs a key; an Artificial Analysis API key adds AA's official API, and a Hugging Face token raises Hugging Face's rate limits (LMArena, Open LLM Leaderboard, model sizes).</p>
      <div id="aawInfo" class="aaw-kv"></div>
      <label for="aawKey">Artificial Analysis API key</label>
      <input id="aawKey" type="password" autocomplete="off" placeholder="aa_…  (get one free at artificialanalysis.ai)">
      <p>Create a key at <a href="https://artificialanalysis.ai/api-key-management-redirect" target="_blank" rel="noopener">artificialanalysis.ai</a>. The free tier (100 requests a day) adds intelligence, capability indexes, prices and speed; a paid tier adds every evaluation. The key is stored only on this server (<code id="aawFile"></code>) and is also editable from Server Panel.</p>
      <div class="aaw-row"><button class="primary" id="aawSave">Save key</button><button id="aawRemove">Remove key</button></div>
      <label for="aawHf">Hugging Face token (optional)</label>
      <input id="aawHf" type="password" autocomplete="off" placeholder="hf_…  (read access is enough)">
      <p>Create one at <a href="https://huggingface.co/settings/tokens" target="_blank" rel="noopener">huggingface.co/settings/tokens</a> (type "Read", or fine-grained with read access to public repos). Stored in the same file.</p>
      <div class="aaw-row"><button class="primary" id="aawHfSave">Save token</button><button id="aawHfRemove">Remove token</button></div>
      <div class="aaw-row"><button id="aawSync">Sync now</button><button id="aawClose">Close</button></div>
      <div id="aawStatus" class="aaw-status" hidden></div></div>`;
    document.body.appendChild(m);
    const $ = s => m.querySelector(s);
    const status = (t, cls) => { const s = $('#aawStatus'); s.hidden = false; s.className = 'aaw-status ' + (cls || ''); s.textContent = t; };
    const render = s => {
      $('#aawFile').textContent = s.envFile || '';
      $('#aawInfo').innerHTML = `<dt>API key</dt><dd>${s.hasKey ? esc(s.masked) + (s.tier ? ` (${esc(s.tier)} tier)` : '') : 'not set'}</dd>
        <dt>Hugging Face token</dt><dd>${s.hasHf ? esc(s.hfMasked) : 'not set'}</dd>
        <dt>Last full sync</dt><dd>${esc(s.lastSync || '–')}${s.syncRunning ? ' · <b>sync running…</b>' : ''}</dd>
        <dt>AA dataset (browser)</dt><dd>${esc(s.lastBrowser || '–')}</dd><dt>AA API</dt><dd>${esc(s.lastApi || (s.hasKey ? 'next sync' : '–'))}</dd>`;
      $('#aawRemove').disabled = !s.hasKey; $('#aawHfRemove').disabled = !s.hasHf;
    };
    let poll = null;
    const refresh = async () => { try { const s = await call('GET', '/api/settings'); render(s); if (!s.syncRunning && poll) { clearInterval(poll); poll = null; status('Sync finished. Reload the page to see the new data.', 'ok'); } } catch (e) { status(e.message + ' (settings only work from the server\'s local network)', 'err'); m.querySelectorAll('.aaw-row button:not(#aawClose)').forEach(b => b.disabled = true); } };
    refresh();
    const close = () => { if (poll) clearInterval(poll); m.remove(); };
    $('#aawClose').onclick = close; m.addEventListener('click', e => { if (e.target === m) close(); });
    document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
    $('#aawSave').onclick = async () => {
      const key = $('#aawKey').value.trim(); if (!key) { status('Paste a key first.', 'err'); return; }
      status('Checking the key with Artificial Analysis…');
      try { const s = await call('POST', '/api/settings', { apiKey: key }); render(s); $('#aawKey').value = ''; status(`Key saved (${s.tier || 'valid'} tier). It is used from the next sync.`, 'ok'); } catch (e) { status(e.message, 'err'); }
    };
    $('#aawRemove').onclick = async () => { if (!confirm('Remove the API key from this server?')) return; try { render(await call('POST', '/api/settings', { apiKey: '' })); status('Key removed.', 'ok'); } catch (e) { status(e.message, 'err'); } };
    $('#aawHfSave').onclick = async () => {
      const tok = $('#aawHf').value.trim(); if (!tok) { status('Paste a token first.', 'err'); return; }
      status('Checking the token with Hugging Face…');
      try { render(await call('POST', '/api/settings', { hfToken: tok })); $('#aawHf').value = ''; status('Token saved. It is used from the next sync.', 'ok'); } catch (e) { status(e.message, 'err'); }
    };
    $('#aawHfRemove').onclick = async () => { if (!confirm('Remove the Hugging Face token from this server?')) return; try { render(await call('POST', '/api/settings', { hfToken: '' })); status('Token removed.', 'ok'); } catch (e) { status(e.message, 'err'); } };
    $('#aawSync').onclick = async () => {
      try { const s = await call('POST', '/api/sync'); render(s); status('Sync started on the server. A routine sync takes a few minutes.', 'ok'); if (!poll) poll = setInterval(refresh, 5000); } catch (e) { status(e.message, 'err'); }
    };
  }
  btn.onclick = open;
})();
