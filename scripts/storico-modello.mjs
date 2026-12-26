// Storico fisso di "Come ha fatto il modello": salva in storico-modello.json le linee scelte dall'app
// prima della prima partita della giornata, poi aggiunge i risultati ESPN.
// Dall'inizio della prima partita le scelte non cambiano più.
//
// Uso: node scripts/storico-modello.mjs   (lo lancia la GitHub Action dopo "Scarica i dati")
import { readFile, writeFile } from 'node:fs/promises';
import { conApp } from './app-headless.mjs';
import '../engine.js';
import '../tracking.js';

const ROOT = new URL('../', import.meta.url), FILE = new URL('storico-modello.json', ROOT);
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/';
const { esiti, norm } = globalThis.MNPTrack, { settle } = globalThis.MNPEngine;
const GIORNI_ESITI = 10; // dopo 10 giorni un risultato mancante non si cerca più

const usDay = iso => new Date(Date.parse(iso) - 5 * 3600e3).toISOString().slice(0, 10); // data USA (ET)
const espn = async u => {
  const r = await fetch(ESPN + u, { headers: { 'User-Agent': 'MyNbaPrediction/1.0' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`ESPN ${r.status}: ${u}`);
  return r.json();
};

let storico;
try { storico = JSON.parse(await readFile(FILE, 'utf8')); }
catch (e) { if (e.code !== 'ENOENT') throw e; storico = { serate: {} }; } // file rovinato: ci si ferma, non si riparte da zero
const now = Date.now(), msg = [];

// 1) SCELTE della prossima giornata, solo prima della prima partita
const dataTxt = await readFile(new URL('data.json', ROOT), 'utf8'), data = JSON.parse(dataTxt);
if (data.games?.length && data.players?.length) {
  const prima = Math.min(...data.games.map(g => Date.parse(g.time))), giornata = usDay(new Date(prima).toISOString());
  const vecchia = storico.serate[giornata], inizio = Math.min(prima, vecchia ? Date.parse(vecchia.primaPartita) : Infinity);
  if (now < inizio) {
    const picks = await conApp(await readFile(new URL('index.html', ROOT), 'utf8'), dataTxt, () =>
      aiPicks().picks.map(x => ({ name: x.p.name, team: x.p.team, opp: x.p.opp, home: x.p.home, s: x.s, X: x.X, pr: Math.round(x.pr * 1000) / 1000, odd: x.odd ?? null, esito: 'attesa' })));
    storico.serate[giornata] = { primaPartita: new Date(inizio).toISOString(), salvata: new Date(now).toISOString(), picks };
    msg.push(`${giornata}: ${picks.length} scelte salvate`);
  } else msg.push(`${giornata}: già iniziata, scelte bloccate`);
}

// 2) RISULTATI: solo partite finite, dal box score ESPN
let segnati = 0, errori = 0;
for (const [giornata, n] of Object.entries(storico.serate)) {
  const inizio = Date.parse(n.primaPartita), attesa = n.picks.filter(x => x.esito === 'attesa');
  if (!attesa.length || now < inizio + 2 * 3600e3 || now > inizio + GIORNI_ESITI * 864e5) continue;
  try {
    const { events = [] } = await espn('scoreboard?dates=' + giornata.replace(/-/g, '')), box = {};
    for (const x of attesa) {
      const ev = events.find(e => { const t = e.competitions[0].competitors.map(c => c.team.abbreviation); return t.includes(x.team) && t.includes(x.opp); });
      if (!ev?.status?.type?.completed) continue;
      const res = box[ev.id] ||= esiti(await espn('summary?event=' + ev.id)), k = norm(x.name);
      if (!res.done || res.omonimi.includes(k)) continue;
      const g = res.players[k];
      if (g && g[x.s] == null) continue; // dato mancante: si riprova al prossimo giro
      x.val = g ? g[x.s] : null;
      x.esito = settle(x.val, x.X, 'over'); // vinta, persa, push; nulla = non ha giocato
      segnati++;
    }
  } catch (e) { errori++; console.error(`${giornata}: ${e.message}`); }
}

await writeFile(FILE, JSON.stringify(storico, null, 1) + '\n');
console.log(`Storico del modello: ${[...msg, `risultati segnati: ${segnati}`].join(', ')}`);
if (errori) process.exitCode = 1; // il file è già salvato: serve solo a far vedere il problema
