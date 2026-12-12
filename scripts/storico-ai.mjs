// Una tantum (12/12/2026): ricostruisce i Consigli AI di ogni giornata passata dalla cronologia git
// di data.json, con la versione di index.html di quel momento, e li salva in storico-ai.json
// (QuotaLab li importa una volta). Per ogni giornata USA usa l'ultima istantanea con quote prima della prima partita.
// Uso: node scripts/storico-ai.mjs   (serve Playwright: npm i --no-save playwright@1.63.0)
import { execFileSync } from 'node:child_process';
import { writeFile, readFile } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 30, encoding: 'utf8' });
const usDay = iso => new Date(Date.parse(iso) - 5 * 3600e3).toISOString().slice(0, 10);
const STAKE = [[0.12, 10], [0.09, 8], [0.06, 6], [0.03, 4], [-1, 2]]; // uguale a AI_STAKE in index.html
const pctOf = (pr, odd) => STAKE.find(([m]) => pr * odd - 1 >= m)[1];
const oggi = usDay(new Date().toISOString());

// 1) per ogni giornata: ultima istantanea con quote, salvata prima della prima partita
const scelte = {};
for (const line of git('log', '--reverse', '--format=%H %cI', '--', 'data.json').trim().split('\n')) {
  const [h, at] = line.split(' ');
  let d; try { d = JSON.parse(git('show', `${h}:data.json`)); } catch { continue; }
  if (!d.games?.length || !d.players?.length || String(d.source || '').includes('demo')) continue;
  const prima = Math.min(...d.games.map(g => Date.parse(g.time)));
  if (Date.parse(at) >= prima) continue;
  if (!d.players.some(p => p.odds && Object.values(p.odds).some(o => o && o.over))) continue;
  const g = usDay(new Date(prima).toISOString());
  if (g >= oggi) continue; // oggi lo gestisce già consigli-ai.json
  scelte[g] = h;
}

// 2) rifà i consigli con l'index.html di quella versione
const { chromium } = await import('playwright');
const browser = await chromium.launch();
const out = [];
try {
  for (const [giornata, h] of Object.entries(scelte)) {
    const ctx = await browser.newContext({ serviceWorkers: 'block' }), page = await ctx.newPage();
    await page.route('**/*', async route => {
      const u = route.request().url();
      if (!u.startsWith('http://app.local/')) return route.abort();
      const f = u.slice(17).split('?')[0] || 'index.html';
      try { return route.fulfill({ body: git('show', `${h}:${f}`), contentType: f.endsWith('.html') ? 'text/html' : f.endsWith('.json') ? 'application/json' : undefined }); }
      catch { return route.fulfill({ status: 404, body: '' }); }
    });
    try {
      await page.goto('http://app.local/');
      await page.waitForFunction('typeof META !== "undefined" && META !== null && typeof aiPicks === "function"', null, { timeout: 30000 });
      const picks = await page.evaluate(() => aiPicks().picks.filter(x => x.odd).map(x => ({ name: x.p.name, team: x.p.team, opp: x.p.opp, s: x.s, X: x.X, odd: x.odd, pr: Math.round(x.pr * 1000) / 1000 })));
      for (const x of picks) out.push({ giornata, ...x, pct: pctOf(x.pr, x.odd) });
      console.log(giornata, h.slice(0, 7), picks.length);
    } catch (e) { console.log(giornata, h.slice(0, 7), 'errore', e.message.split('\n')[0]); }
    await ctx.close();
  }
} finally { await browser.close(); }

// 3) esiti dai box score (solo per il riepilogo: QuotaLab li segna da solo)
const cache = JSON.parse(await readFile(new URL('defense-cache.json', ROOT), 'utf8')).games || {};
const IDX = { pts: 4, reb: 5, ast: 6, fg3: 7, ftm: 11, fta: 12 }, COMBO = { pra: ['pts', 'reb', 'ast'], pr: ['pts', 'reb'], pa: ['pts', 'ast'], ra: ['reb', 'ast'] };
const val = (r, s) => IDX[s] !== undefined ? r[IDX[s]] : COMBO[s].reduce((a, k) => a + r[IDX[k]], 0);
for (const x of out) {
  const g = Object.values(cache).find(g => g.d === x.giornata.replace(/-/g, '') && g.tm?.[x.team]);
  if (!g) { x.esito = 'sconosciuto'; continue; }
  const r = g.p.find(r => r[0] === x.name && r[1] === x.team);
  x.esito = !r ? 'annullata' : val(r, x.s) > x.X ? 'vinta' : 'persa';
}
await writeFile(new URL('storico-ai.json', ROOT), JSON.stringify({ creato: new Date().toISOString(), picks: out }, null, 1) + '\n');
const dec = out.filter(x => x.esito === 'vinta' || x.esito === 'persa'), v = dec.filter(x => x.esito === 'vinta');
const u = dec.reduce((a, x) => a + (x.esito === 'vinta' ? x.pct * (x.odd - 1) : -x.pct), 0);
console.log(`giornate ${Object.keys(scelte).length}, giocate ${out.length}, decise ${dec.length}, vinte ${v.length}, saldo in % di bankroll fisso: ${u.toFixed(1)}`);
