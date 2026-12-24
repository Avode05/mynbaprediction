// Decide se fare l'aggiornamento completo (lanciato ogni ora da GitHub).
// Aggiorna quando: tutte le partite di una giornata sono finite e sono passati 30 minuti
// dalla fine stimata dell'ultima (inizio + 2,5 ore), oppure alle 9, 16 e 21 italiane per le linee.
import { readFile, writeFile, appendFile } from 'node:fs/promises';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const STATE = new URL('../update-state.json', import.meta.url);
const GAME_LEN = 2.5 * 3600e3, DELAY = 30 * 60e3;
const usDate = off => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(Date.now() + off * 864e5)).map(x => [x.type, x.value]));
  return `${p.year}${p.month}${p.day}`;
};
let state = { done: [] };
try { state = JSON.parse(await readFile(STATE, 'utf8')); } catch {}
let oc = null; try { oc = JSON.parse(await readFile(new URL('../odds-cache.json', import.meta.url), 'utf8')); } catch {}

let run = false, post = false, why = 'nessuna condizione';
for (const d of [usDate(-1), usDate(0)]) {
  if (state.done.includes(d)) continue;
  const sb = await (await fetch(`${ESPN}/scoreboard?dates=${d}`)).json();
  const evs = (sb.events || []).filter(e => [2, 3, 5].includes(e.season?.type));
  if (!evs.length || !evs.every(e => e.status?.type?.completed)) continue;
  const lastStart = Math.max(...evs.map(e => Date.parse(e.date)));
  if (Date.now() >= lastStart + GAME_LEN + DELAY) {
    run = true; post = true; why = `giornata ${d} finita da più di 30 minuti`;
    state.done = [...state.done, d].slice(-10);
  }
}
// linee dei bookmaker: tre passate al giorno, 9, 16 e 21 italiane (la mattina segue l'ora legale, le altre sono 15 e 20 UTC);
// se la prima partita inizia prima, il pomeriggio è 3 ore prima di essa e la sera 1 ora prima
const n0 = new Date(), utc = x => Date.UTC(n0.getUTCFullYear(), n0.getUTCMonth(), n0.getUTCDate(), x);
// 9:00 italiane in UTC (8 d'inverno, 7 con l'ora legale)
const ore9 = 21 - Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' }).format(utc(12)));
if (!run && Date.now() >= utc(ore9)) {
  const sb = await (await fetch(`${ESPN}/scoreboard?dates=${usDate(0)}`)).json();
  const pre = (sb.events || []).filter(e => e.status?.type?.state === 'pre');
  const first = Math.min(...pre.map(e => Date.parse(e.date)));   // come update-data: solo partite non iniziate
  const passAt = [utc(ore9), Math.min(utc(15), first - 3 * 3600e3), Math.min(utc(20), first - 3600e3)];
  const passNow = passAt.reduce((k, t, i) => Date.now() >= t ? i : k, -1);
  const fatta = oc && oc.day === usDate(0) ? (oc.pass ?? (oc.eve ? 2 : 0)) : -1;
  if (passNow > fatta && pre.length) { run = true; why = `linee dei bookmaker (${['mattina', 'pomeriggio', 'sera'][passNow]})`; }
}
await writeFile(STATE, JSON.stringify(state));
console.log(`Aggiornare: ${run ? 'SÌ' : 'no'} (${why})`);
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `run=${run}\npost=${post}\n`);
