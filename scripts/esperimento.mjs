// Esperimento "soldi finti": registra ogni giorno le giocate scelte con regole FISSE
// e il giorno dopo segna l'esito con i box score ESPN (defense-cache.json).
// Nessuna scommessa vera: è solo un registro per capire se il modello guadagna.
//
// REGOLE FISSATE IL 6/12/2026 PRIMA DI VEDERE I RISULTATI: NON MODIFICARLE.
// Se un giorno vuoi provare regole diverse, crea un NUOVO esperimento con un altro nome,
// così i risultati di questo restano validi.
//
// SOSPESO dal 23/12/2026: usava le quote di The Odds API, tolte dal progetto. Per ripartire serve un NUOVO esperimento sulle quote PropLine.
// Uso: node scripts/esperimento.mjs
// Serve Playwright (Chromium) solo per registrare le giocate: usa la logica vera di index.html.
import { readFile, writeFile } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
// EXP_FILE / EXP_DATA / EXP_NOW servono solo per le prove in locale
const FILE = process.env.EXP_FILE ? new URL(process.env.EXP_FILE, 'file://' + process.cwd() + '/') : new URL('esperimento.json', ROOT);

const REGOLE = {
  nome: 'Esperimento 57%',
  fissate: '2026-12-06',
  inizio: process.env.EXP_INIZIO || '2026-12-06', // prima giornata (data USA) registrata (EXP_INIZIO solo per prove)
  probMin: 0.57,                 // probabilità dell'app (50% modello + 50% mercato) almeno 57%
  quotaMin: 1.70,                // quota Over almeno 1,70
  puntata: q => q >= 1.83 ? 6 : 7, // 7 € con quota 1,70-1,82, 6 € con quota 1,83 o più
  margine: 1.5,                  // la vincita netta deve essere almeno (puntata - 1,5 €)
  obiettivo: 300,                // giocate necessarie prima di trarre conclusioni
  // mercati validi per l'esperimento: quelli del 6/12/2026 (i tiri liberi, aggiunti dopo, restano fuori)
  statistiche: ['pts', 'reb', 'ast', 'fg3', 'pra', 'pr', 'pa', 'ra'],
};
const descrizione = [
  'Solo OVER che passano i filtri dei Consigli AI (linea di almeno 3 bookmaker, minuti stabili, giocatore non in dubbio)',
  'Probabilità dell\'app almeno 57%',
  'Quota almeno 1,70',
  'Puntata 7 € con quota da 1,70 a 1,82, 6 € con quota da 1,83 in su',
  'Vincita netta almeno uguale alla puntata meno 1,5 € (con 7 € servono almeno 5,50 € di guadagno, cioè quota ≥ 1,79)',
  'Le giocate di una giornata si bloccano all\'inizio della prima partita e non si cambiano più',
];

const passaRegole = x => {
  if (!x.odd || !REGOLE.statistiche.includes(x.s) || x.pr < REGOLE.probMin || x.odd < REGOLE.quotaMin) return false;
  const s = REGOLE.puntata(x.odd);
  return s * (x.odd - 1) >= s - REGOLE.margine - 1e-9;
};

const r2 = x => Math.round(x * 100) / 100;
const usDay = iso => new Date(Date.parse(iso) - 5 * 3600e3).toISOString().slice(0, 10); // data USA (ET)
const IDX = { pts: 4, reb: 5, ast: 6, fg3: 7, ftm: 11, fta: 12, fga: 13 };
const COMBO = { pra: ['pts', 'reb', 'ast'], pr: ['pts', 'reb'], pa: ['pts', 'ast'], ra: ['reb', 'ast'] };
const valore = (row, s) => IDX[s] !== undefined ? row[IDX[s]] : COMBO[s].reduce((a, k) => a + row[IDX[k]], 0);

async function leggiJson(url, vuoto) { try { return JSON.parse(await readFile(url, 'utf8')); } catch { return vuoto; } }

// 1) ESITI: per le giocate in attesa cerca il box score della partita
function segnaEsiti(exp, cache) {
  const giocate = cache.games || {}, perSquadra = {};
  for (const g of Object.values(giocate)) for (const t of Object.keys(g.tm || {})) (perSquadra[t + '|' + g.d] ||= []).push(g);
  let n = 0;
  for (const x of exp.giocate) {
    if (x.esito !== 'attesa') continue;
    const partite = perSquadra[x.squadra + '|' + x.giornata.replace(/-/g, '')] || []; // solo quel giorno: in un back-to-back il giorno dopo è un'altra partita
    if (!partite.length) continue; // partita non ancora nei box score
    const riga = partite.flatMap(g => g.p).find(r => r[0] === x.giocatore && r[1] === x.squadra);
    if (!riga) { x.esito = 'annullata'; x.risultato = 0; }          // non ha giocato: rimborso
    else {
      x.valore = valore(riga, x.stat);
      x.esito = x.valore > x.linea ? 'vinta' : 'persa';
      x.risultato = x.esito === 'vinta' ? r2(x.puntata * (x.quota - 1)) : -x.puntata;
    }
    n++;
  }
  return n;
}

// 2) REGISTRAZIONE: rifà i consigli con il codice vero dell'app (index.html) in un browser invisibile
async function candidati(dataTxt) {
  const { chromium } = await import('playwright');
  const html = await readFile(new URL('index.html', ROOT), 'utf8');
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    const page = await ctx.newPage();
    await page.route('**/*', async route => {
      const u = route.request().url();
      if (u === 'http://app.local/' || u.endsWith('/index.html')) return route.fulfill({ body: html, contentType: 'text/html' });
      if (u.includes('data.json')) return route.fulfill({ body: dataTxt, contentType: 'application/json' });
      if (u.startsWith('http://app.local/')) {
        try { return route.fulfill({ body: await readFile(new URL(u.slice(17).split('?')[0], ROOT)) }); }
        catch { return route.fulfill({ status: 404, body: '' }); }
      }
      return route.abort();
    });
    await page.goto('http://app.local/');
    await page.waitForFunction('typeof META !== "undefined" && META !== null', null, { timeout: 30000 });
    return await page.evaluate(() => {
      const out = [];
      for (const p of DATA) for (const s of AI_STATS) if (p.lines[s] !== undefined) {
        const x = aiCandidate(p, s); if (!x) continue;
        out.push({ name: p.name, team: p.team, opp: p.opp, home: p.home, s, X: x.X, odd: x.odd, pr: x.pr, imp: implied(p, s), books: p.odds[s].books });
      }
      // i Consigli AI mostrati nell'app (li leggono BetLog e PropBoard)
      const picks = aiPicks().picks.map(x => ({ name: x.p.name, team: x.p.team, opp: x.p.opp, s: x.s, X: x.X, odd: x.odd, pr: Math.round(x.pr * 1000) / 1000, iso: x.p.iso, pct: aiStake(x.pr, x.odd).pct }));
      return { out, picks };
    });
  } finally { await browser.close(); }
}

const exp = await leggiJson(FILE, null) || { giocate: [], giornate: {} };
exp.regole = { ...REGOLE, puntata: undefined, descrizione };
exp.giornate ||= {};
const cache = await leggiJson(new URL('defense-cache.json', ROOT), {});
const nEsiti = segnaEsiti(exp, cache);

const dataTxt = await readFile(process.env.EXP_DATA || new URL('data.json', ROOT), 'utf8');
const data = JSON.parse(dataTxt);
const now = process.env.EXP_NOW ? Date.parse(process.env.EXP_NOW) : Date.now();
let msg = `esiti segnati: ${nEsiti}`;
if (data.games?.length && data.players?.length && data.source && !String(data.source).includes('demo')) {
  const prima = Math.min(...data.games.map(g => Date.parse(g.time)));
  const giornata = usDay(new Date(prima).toISOString());
  const g = exp.giornate[giornata] ||= { primaPartita: new Date(prima).toISOString() };
  // la prima partita della giornata è quella più presto tra tutte le istantanee viste
  if (prima < Date.parse(g.primaPartita)) g.primaPartita = new Date(prima).toISOString();
  const bloccata = now >= Date.parse(g.primaPartita);
  const conQuote = data.players.some(p => p.odds && Object.values(p.odds).some(o => o && o.over));
  const cand = !bloccata && conQuote ? await candidati(dataTxt) : null;
  if (cand) { // Consigli AI del giorno: li leggono BetLog e PropBoard (consigli-ai.json)
    await writeFile(new URL('consigli-ai.json', ROOT), JSON.stringify({ giornata, aggiornato: new Date(now).toISOString(), picks: cand.picks }, null, 1) + '\n');
    msg += `, consigli AI salvati: ${cand.picks.length}`;
  }
  if (giornata >= REGOLE.inizio && cand) {
    const scelte = cand.out.filter(passaRegole);
    exp.giocate = exp.giocate.filter(x => !(x.giornata === giornata && x.esito === 'attesa'));
    for (const x of scelte) exp.giocate.push({
      giornata, giocatore: x.name, squadra: x.team, avversario: x.opp, stat: x.s, linea: x.X,
      quota: x.odd, prob: Math.round(x.pr * 1000) / 10, mercato: x.imp, bookmaker: x.books,
      puntata: REGOLE.puntata(x.odd), registrata: new Date(now).toISOString(), dati: data.updated, esito: 'attesa',
    });
    g.registrata = new Date(now).toISOString(); g.giocate = scelte.length;
    msg += `, giornata ${giornata}: ${scelte.length} giocate registrate`;
  } else msg += `, giornata ${giornata}: ${giornata < REGOLE.inizio ? 'prima dell\'inizio dell\'esperimento' : bloccata ? 'già bloccata' : 'senza quote'}`;
}

// 3) RIEPILOGO
const decise = exp.giocate.filter(x => x.esito === 'vinta' || x.esito === 'persa');
const vinte = decise.filter(x => x.esito === 'vinta').length, n = decise.length;
const puntati = decise.reduce((a, x) => a + x.puntata, 0), saldo = decise.reduce((a, x) => a + x.risultato, 0);
const p = n ? vinte / n : 0, se = n ? Math.sqrt(p * (1 - p) / n) : 0;
let cum = 0, picco = 0, calo = 0; const andamento = [];
for (const day of [...new Set(decise.map(x => x.giornata))].sort()) {
  cum += decise.filter(x => x.giornata === day).reduce((a, x) => a + x.risultato, 0);
  picco = Math.max(picco, cum); calo = Math.min(calo, cum - picco); andamento.push([day, r2(cum)]);
}
exp.giocate.sort((a, b) => b.giornata.localeCompare(a.giornata) || a.giocatore.localeCompare(b.giocatore));
exp.riepilogo = {
  aggiornato: new Date(now).toISOString(), decise: n, vinte, annullate: exp.giocate.filter(x => x.esito === 'annullata').length,
  inAttesa: exp.giocate.filter(x => x.esito === 'attesa').length,
  percVinte: n ? r2(p * 100) : null, intervallo: n ? [r2(Math.max(0, p - 1.96 * se) * 100), r2(Math.min(1, p + 1.96 * se) * 100)] : null,
  pareggio: n ? r2(decise.reduce((a, x) => a + 1 / x.quota, 0) / n * 100) : null,
  puntati: r2(puntati), saldo: r2(saldo), roi: puntati ? r2(saldo / puntati * 100) : null, peggiorCalo: r2(calo), andamento,
};
await writeFile(FILE, JSON.stringify(exp, null, 1) + '\n');
console.log(`Esperimento: ${msg}. Decise ${n}, saldo ${r2(saldo)} €`);
