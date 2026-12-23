// Importatore PropLine -> Worker (D1). Due passi separati, cosi' un errore di codice non costa altre richieste live:
//   node propline-import.mjs fetch  <file.json>                      DUE richieste live all'endpoint globale (partita intera e 1° quarto), salvate in un file FUORI dal repository
//   node propline-import.mjs import <file.json> [--dry] [--event=ID]  mappa TUTTE le partite non iniziate con offerte nel perimetro e le invia come UNA acquisizione
// Variabili: PROPLINE_API_KEY (solo fetch) · MNP_BASE (URL del Worker) · INGEST_WRITE (firma HMAC; in alternativa MNP_SECRETS = JSON locale con INGEST_WRITE).
// Nessun segreto viene mai stampato (i log di GitHub Actions sono pubblici). Il file di fetch contiene dati PropLine: non va ne' committato ne' caricato come artefatto.
import { createHash, createHmac } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { BOOKS, PERIMETRO, batches, mapEvent } from './propline-map.mjs';

const [cmd, file, ...flags] = process.argv.slice(2);
const die = (m, c = 1) => { console.error(m); process.exit(c); };
if (!['fetch', 'import'].includes(cmd) || !file) die('uso: propline-import.mjs fetch|import <file.json> [--dry] [--event=ID]', 2);

if (cmd === 'fetch') {
  const key = process.env.PROPLINE_API_KEY?.trim();   // trim: un a-capo incollato per sbaglio non deve rompere la chiave
  if (!key) die('PROPLINE_API_KEY non disponibile: nessun dato inventato, interrompo.', 3);
  const get = async (what, periodo, extra = '') => {
    const books = Object.keys(PERIMETRO[periodo]), markets = [...new Set(Object.values(PERIMETRO[periodo]).flat())];
    const t0 = Date.now();
    const res = await fetch(`https://api.prop-line.com/v1/sports/basketball_nba/odds?markets=${markets.join(',')}&bookmakers=${books.join(',')}&includeBookIds=true${extra}`,
      { headers: { 'X-API-Key': key, 'Accept-Encoding': 'gzip' }, signal: AbortSignal.timeout(60_000) });
    const q = h => res.headers.get(h);
    console.log(JSON.stringify({ richiesta: what, status: res.status, daily_limit: q('x-daily-limit'), used: q('x-daily-used'), remaining: q('x-daily-remaining'), ms: Date.now() - t0 }));
    if (!res.ok) throw new Error(`PropLine ha risposto ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('risposta inattesa: non e\' un elenco di partite');
    return data;
  };
  let data;
  try { data = await get('partita intera', 'full'); } catch (e) { die(`${e.message}: nessun dato salvato.`, 4); }
  try {   // il 1° quarto e' un di piu': se manca, le quote di partita intera restano valide
    const q1 = new Map((await get('1° quarto', 'q1', '&period=q1')).map(e => [e.id, e]));
    for (const e of data) if (e.bookmakers?.some(b => BOOKS.includes(b.key))) e.bookmakers.push(...q1.get(e.id)?.bookmakers ?? []);   // solo partite gia' quotate in Italia
  } catch (e) { console.log(`::warning::1° quarto non letto (${e.message}): proseguo con la partita intera`); }
  writeFileSync(file, JSON.stringify({ fetched_at: Math.floor(Date.now() / 1000), data }));
  console.log(`ricevute ${data.length} partite (file temporaneo, fuori dal repository)`);
  process.exit(0);
}

// ---- import ----
const { fetched_at, data } = JSON.parse(readFileSync(file, 'utf8'));
const only = flags.find(f => f.startsWith('--event='))?.slice(8);
const prematch = data.filter(e => !e.live && Date.parse(e.commence_time) > fetched_at * 1000 && (!only || String(e.id) === only));   // solo prematch
const rows = [], players = {}, perEvent = [], excluded = {};
const seen = new Map();   // outcome_id e' la chiave in D1: deve essere unico in TUTTA l'acquisizione, non solo dentro una partita
let clash = 0;
for (const ev of prematch) {
  const m = mapEvent(ev);
  for (const [k, v] of Object.entries(m.excluded)) excluded[k] = (excluded[k] ?? 0) + v;
  let kept = 0;
  for (const r of m.rows) {
    const prev = seen.get(r[10]);
    if (prev) { if (prev !== m.key) clash++; continue; }   // mai sovrascrivere: la seconda occorrenza viene scartata e contata
    seen.set(r[10], m.key); rows.push(r); kept++;
  }
  for (const [k, v] of Object.entries(m.players)) if (!(k in players)) players[k] = v;
  if (kept) perEvent.push({ evento: m.key, righe: kept, per_book: m.stats.per_book });
}
const perBook = {};
for (const r of rows) perBook[r[1]] = (perBook[r[1]] ?? 0) + 1;
console.log(JSON.stringify({ partite_ricevute: data.length, partite_prematch: prematch.length, partite_con_offerte: perEvent.length, righe: rows.length, per_book: perBook, esclusi: excluded, outcome_id_in_conflitto: clash }));
for (const e of perEvent) console.log(JSON.stringify(e));
if (!rows.length) { console.log('::warning::nessuna offerta nel perimetro (nessuna partita con quote prematch): nessuna acquisizione creata, resta valida l\'ultima.'); process.exit(0); }
for (const b of new Set(Object.values(PERIMETRO).flatMap(Object.keys))) if (!perBook[b]) console.log(`::warning::nessuna offerta da ${b} in questa acquisizione`);
const bs = batches(rows, players);
if (flags.includes('--dry')) { console.log(`dry-run: ${bs.length} lotti da 100, nulla inviato`); process.exit(0); }

const BASE = process.env.MNP_BASE;
const KEY = (process.env.INGEST_WRITE ?? (process.env.MNP_SECRETS ? JSON.parse(readFileSync(process.env.MNP_SECRETS, 'utf8')).INGEST_WRITE : null))?.trim();
if (!BASE || !KEY) die('MNP_BASE e INGEST_WRITE (o MNP_SECRETS) mancanti.', 6);
const post = async (pq, obj, tries = 3) => {
  const body = Buffer.from(JSON.stringify(obj));
  for (let i = 1; ; i++) {
    const ts = Math.floor(Date.now() / 1000);   // firma nuova a ogni tentativo (finestra di 5 minuti)
    const sig = createHmac('sha256', KEY).update(`POST\n${pq}\n${ts}\n${createHash('sha256').update(body).digest('hex')}`).digest('hex');
    try {
      const r = await fetch(BASE + pq, { method: 'POST', body, headers: { 'x-timestamp': String(ts), 'x-signature': sig }, signal: AbortSignal.timeout(30_000) });
      const out = { status: r.status, json: await r.json().catch(() => ({})) };
      if (r.status < 500 || i >= tries) return out;
    } catch (e) { if (i >= tries) return { status: 0, json: { error: e.name } }; }   // ripetere e' sicuro: lotti e begin sono idempotenti
    await new Promise(r => setTimeout(r, 1000 * i));
  }
};
const stamp = new Date(fetched_at * 1000).toISOString().replace(/[-:]/g, '').slice(0, 15);
const acq_key = `propline-${stamp}Z-${only ?? 'all'}`;          // stesso file -> stessa chiave: rilanciare e' idempotente
const b = await post('/ingest/acquisition/begin', { acq_key, slot_id: null, attempt: 1, provider: 'propline', fetched_at, display_tz: 'Europe/Rome' });
if (b.status === 429) { console.log(`::warning::tetto giornaliero di scritture D1 raggiunto (${JSON.stringify(b.json)}): nessuna nuova acquisizione, resta visibile l'ultima valida.`); process.exit(0); }
if (b.status !== 200) die(`begin fallito: ${b.status} ${JSON.stringify(b.json)}`, 7);
console.log(`acquisizione ${acq_key} (${b.json.created ? 'nuova' : 'gia\' esistente'})`);
let sent = 0, dup = 0, written = 0;
for (const [i, bt] of bs.entries()) {
  const r = await post('/ingest/obs', { acq_key, batch_no: i + 1, rows: bt.rows, players: bt.players });
  if (r.status !== 200) die(`lotto ${i + 1}/${bs.length} fallito: ${r.status} ${JSON.stringify(r.json)} (acquisizione NON chiusa, quindi invisibile)`, 7);
  r.json.duplicate ? dup++ : sent++; written += r.json.rows_written ?? 0;
}
const c = await post('/ingest/acquisition/commit', { acq_key, batches: bs.length, rows: rows.length });
if (c.status !== 200) die(`commit fallito: ${c.status} ${JSON.stringify(c.json)}`, 7);
// verifica indipendente: la lettura pubblica deve vedere QUESTA acquisizione con il numero di righe dichiarato
const v = await (await fetch(`${BASE}/api/public/latest`, { signal: AbortSignal.timeout(30_000) })).json().catch(() => ({}));
const ok = v.acquisition?.acq_key === acq_key && v.acquisition?.rows === rows.length;
console.log(JSON.stringify({ acq_key, lotti: bs.length, scritti: sent, gia_presenti: dup, righe: rows.length, righe_scritte_d1: written, commit: c.json, visibile_in_lettura_pubblica: ok }));
if (!ok) die('l\'acquisizione e\' chiusa ma la lettura pubblica non la mostra come attesa.', 8);
