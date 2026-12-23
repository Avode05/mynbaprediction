// Controllo di copertura: UNA richiesta a PropLine, stampa solo conteggi (mai quote, giocatori o chiave: i log sono pubblici). Non scrive nulla.
import { BOOKS, MARKETS } from './propline-map.mjs';

const key = process.env.PROPLINE_API_KEY?.trim();
if (!key) { console.error('PROPLINE_API_KEY non disponibile'); process.exit(3); }
const books = [...new Set([...BOOKS, 'bovada', 'draftkings', 'fanduel', 'pinnacle'])];
const markets = [...new Set([...MARKETS, 'player_threes', 'player_threes_attempted', 'player_field_goals_made', 'player_field_goals_attempted', 'player_free_throws_made',
  'player_free_throws_attempted', 'player_steals', 'player_blocks', 'player_blocks_steals', 'player_turnovers', 'player_double_double'])];
const res = await fetch(`https://api.prop-line.com/v1/sports/basketball_nba/odds?markets=${markets.join(',')}&bookmakers=${books.join(',')}&period=all`,
  { headers: { 'X-API-Key': key, 'Accept-Encoding': 'gzip' }, signal: AbortSignal.timeout(90_000) });
console.log(`stato ${res.status}, richieste usate oggi ${res.headers.get('x-daily-used')} su ${res.headers.get('x-daily-limit')}`);
if (!res.ok) process.exit(4);
const data = (await res.json()).filter(e => !e.live && Date.parse(e.commence_time) > Date.now()), tot = {};
for (const e of data) for (const b of e.bookmakers ?? []) for (const m of b.markets ?? []) for (const o of m.outcomes ?? []) {
  const forma = /^\d+\+/.test(o.name) && o.point == null ? 'N+' : /^(over|under)$/i.test(o.name) && o.point != null ? 'over/under' : 'altro';
  const t = tot[[b.key, m.period ?? 'intera', m.key, o.line_type ?? m.line_type, forma].join(' | ')] ??= { partite: new Set(), giocatori: new Set(), offerte: 0, senzaId: 0 };
  t.partite.add(e.id); t.giocatori.add(o.player_id ?? o.description); t.offerte++; if (!o.player_id || o.outcome_id == null) t.senzaId++;
}
console.log(`partite prematch: ${data.length}\nbookmaker | periodo | mercato | tipo | forma: partite, giocatori, offerte, senza id`);
for (const k of Object.keys(tot).sort()) { const t = tot[k]; console.log(`COP ${k}: ${t.partite.size}, ${t.giocatori.size}, ${t.offerte}, ${t.senzaId}`); }
for (const b of books) if (!Object.keys(tot).some(k => k.startsWith(b + ' |'))) console.log(`COP ${b}: nessuna quota giocatore`);
