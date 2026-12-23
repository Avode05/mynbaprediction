// =============================================================
// MyNbaPrediction: scarica i dati veri e crea data.json
// Uso:  node scripts/update-data.mjs
// Nessuna libreria da installare: serve solo Node 18 o più recente.
// =============================================================
import { readFile, writeFile } from 'node:fs/promises';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const ESPN_LOG = 'https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes';
const PER_TEAM = 6;          // giocatori con props per squadra
const MAX_LOGS = 82;         // partite tenute per giocatore (stagione attuale + precedente)
const DEF_DAYS = 45;         // giorni di partite per valutare le difese
const OUT = new URL('../data.json', import.meta.url);
const CACHE = new URL('../defense-cache.json', import.meta.url);
const CACHE_V = 5; // 4: tiri liberi segnati e tentati; 5: tiri dal campo tentati

// statistiche base (dal box score) e derivate
const BASE = ['pts', 'reb', 'ast', 'fg3', 'stl', 'blk', 'tov', 'ftm', 'fta', 'fga'];
const derive = o => Object.assign(o, {
  pra: o.pts + o.reb + o.ast, pa: o.pts + o.ast, pr: o.pts + o.reb, ra: o.reb + o.ast,
  stocks: o.stl + o.blk, fant: o.pts + 1.2 * o.reb + 1.5 * o.ast + 3 * o.stl + 3 * o.blk - o.tov
});
const DEF_STATS = ['pts', 'reb', 'ast', 'fg3', 'stl', 'blk', 'tov', 'ftm', 'fta', 'fga', 'pra', 'pa', 'pr', 'ra', 'stocks', 'fant'];

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJSON(url, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'MyNbaPrediction/1.0' } });
      if (r.ok) return { json: await r.json() };
      last = new Error(`HTTP ${r.status}`);
      if ([401, 404, 422, 429].includes(r.status)) break;
    } catch (e) { last = e; }
    await sleep(800 * (i + 1));
  }
  throw new Error(`${last?.message || 'errore'} su ${url}`);
}
async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch { out[k] = null; } }
  }));
  return out;
}
const half = v => Math.max(0.5, Math.floor(v) + 0.5);
const r1 = v => Math.round(v * 10) / 10;
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '').replace(/[^a-z]/g, '');
const posGroup = p => !p ? 'F' : p.includes('C') ? 'C' : p.includes('G') ? 'G' : 'F';
const made = s => parseInt(String(s || '0').split('-')[0], 10) || 0;
const att = s => parseInt(String(s || '0-0').split('-')[1], 10) || 0;

// Data "NBA" (fuso orario di New York): etDay(istante) = 'AAAA-MM-GG', usDate(offset in giorni) = 'AAAAMMGG'
function etDay(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
const usDate = (offsetDays = 0) => etDay(Date.now() + offsetDays * 864e5).replace(/-/g, '');

// ---------- 1. Partite del giorno ----------
async function getGames() {
  for (const off of [0, 1]) { // se oggi non si gioca, prova domani
    const { json } = await getJSON(`${ESPN}/scoreboard?dates=${usDate(off)}`);
    const games = (json.events || [])
      .filter(e => e.status?.type?.state === 'pre')
      .map(e => {
        const c = e.competitions[0].competitors;
        const t = x => ({ id: String(x.team.id), abbr: x.team.abbreviation, name: x.team.displayName, color: '#' + (x.team.color || '888888') });
        return { id: e.id, time: e.date, home: t(c.find(x => x.homeAway === 'home')), away: t(c.find(x => x.homeAway === 'away')) };
      });
    if (games.length) return games;
  }
  return [];
}

// ---------- 2. Log partite di un giocatore (stagione attuale + precedente) ----------
function parseLog(json) {
  const L = json.labels || [], idx = k => L.indexOf(k), out = [];
  for (const st of json.seasonTypes || []) {
    if (!/Regular|Postseason|Play/i.test(st.displayName)) continue;
    for (const cat of st.categories || []) for (const ev of cat.events || []) {
      const meta = json.events?.[ev.eventId]; if (!meta) continue;
      const s = ev.stats, min = +s[idx('MIN')] || 0;
      if (!min) continue;
      const away = meta.atVs === '@';
      const my = +(away ? meta.awayTeamScore : meta.homeTeamScore), op = +(away ? meta.homeTeamScore : meta.awayTeamScore);
      out.push({
        id: String(ev.eventId), tid: String(away ? meta.awayTeamId : meta.homeTeamId),
        date: etDay(meta.gameDate), opp: meta.opponent?.abbreviation, home: !away, min,
        pts: +s[idx('PTS')] || 0, reb: +s[idx('REB')] || 0, ast: +s[idx('AST')] || 0, fg3: made(s[idx('3PT')]),
        stl: +s[idx('STL')] || 0, blk: +s[idx('BLK')] || 0, tov: +s[idx('TO')] || 0,
        ftm: made(s[idx('FT')]), fta: att(s[idx('FT')]), fga: att(s[idx('FG')]),
        fgm: made(s[idx('FG')]), fg3a: att(s[idx('3PT')]), pf: +s[idx('PF')] || 0,
        win: meta.gameResult === 'W' ? 1 : 0, margin: Number.isFinite(my - op) ? my - op : 0
      });
    }
  }
  return out;
}
async function allLogs(athleteId) {
  const { json } = await getJSON(`${ESPN_LOG}/${athleteId}/gamelog`);
  let logs = parseLog(json);
  const seasons = (json.filters || []).find(f => f.name === 'season')?.options?.map(o => +o.value).filter(Boolean) || [];
  const prev = seasons.sort((a, b) => b - a)[1];
  if (prev) { try { logs = logs.concat(parseLog((await getJSON(`${ESPN_LOG}/${athleteId}/gamelog?season=${prev}`)).json)); } catch {} }
  const seen = new Set();
  return logs.filter(g => !seen.has(g.id) && seen.add(g.id)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, MAX_LOGS);
}

// ---------- 3. Rosa completa di una squadra ----------
async function teamData(team) {
  const { json } = await getJSON(`${ESPN}/teams/${team.id}/roster`);
  const roster = await pool(json.athletes || [], 6, async a => {
    const inj = (a.injuries || []).map(i => i.status || '');
    return { name: a.displayName, pos: posGroup(a.position?.abbreviation),
      out: inj.some(s => /out/i.test(s)), doubt: inj.some(s => /day|doubt|quest/i.test(s)),
      logs: await allLogs(a.id) };
  });
  const all = roster.filter(Boolean);
  // partite giocate con questa squadra e chi era in campo
  const ids = new Set();
  all.forEach(p => p.logs.forEach(g => g.tid === team.id && ids.add(g.id)));
  const games = [...ids].sort();
  const gi = Object.fromEntries(games.map((g, i) => [g, i]));
  const mates = {};
  for (const p of all) {
    const played = p.logs.filter(g => g.tid === team.id).map(g => gi[g.id]);
    if (played.length) mates[p.name] = played;
  }
  const mpg = p => { const l = p.logs.filter(g => g.tid === team.id).slice(0, 10); return l.length >= 3 ? l.reduce((s, g) => s + g.min, 0) / l.length : 0; };
  const top = all.filter(p => !p.out && mpg(p) > 0).sort((a, b) => mpg(b) - mpg(a)).slice(0, PER_TEAM);
  return { games, mates, top, out: all.filter(p => p.out && mates[p.name]).map(p => p.name), doubt: all.filter(p => p.doubt).map(p => p.name) };
}

// ---------- 4. Difese e classifiche di squadra ----------
async function defense(teamAbbrs) {
  let cache = { v: CACHE_V, days: {}, games: {} };
  try { const c = JSON.parse(await readFile(CACHE, 'utf8')); if (c.v === CACHE_V) cache = c; } catch {}
  const days = []; for (let off = -DEF_DAYS; off <= -1; off++) days.push(usDate(off));
  const todo = days.filter(d => !cache.days[d]);
  console.log(`Difese: ${todo.length} giorni da scaricare (gli altri sono in cache)`);
  for (const d of todo) {
    let sb; try { sb = (await getJSON(`${ESPN}/scoreboard?dates=${d}`)).json; } catch { continue; }
    const evs = (sb.events || []).filter(e => [2, 3, 5].includes(e.season?.type));
    const done = evs.filter(e => e.status?.type?.completed);
    await pool(done.filter(e => !cache.games[e.id]), 6, async e => {
      const { json } = await getJSON(`${ESPN}/summary?event=${e.id}`);
      const pl = [], tm = {};
      for (const box of json.boxscore?.players || []) {
        const st = box.statistics?.[0]; if (!st) continue;
        const k = st.keys || [], ix = n => k.indexOf(n);
        let pts = 0;
        for (const a of st.athletes || []) {
          const min = +a.stats?.[ix('minutes')] || 0;
          if (a.didNotPlay || !min) continue;
          const v = [+a.stats[ix('points')] || 0, +a.stats[ix('rebounds')] || 0, +a.stats[ix('assists')] || 0,
            made(a.stats[ix('threePointFieldGoalsMade-threePointFieldGoalsAttempted')]),
            +a.stats[ix('steals')] || 0, +a.stats[ix('blocks')] || 0, +a.stats[ix('turnovers')] || 0,
            made(a.stats[ix('freeThrowsMade-freeThrowsAttempted')]), att(a.stats[ix('freeThrowsMade-freeThrowsAttempted')]),
            att(a.stats[ix('fieldGoalsMade-fieldGoalsAttempted')])];
          pts += v[0];
          // singolo giocatore: [nome, squadra, ruolo, minuti, pts, reb, ast, triple, rec, stop, pp, tl segnati, tl tentati, tiri dal campo tentati]
          pl.push([a.athlete?.displayName, box.team.abbreviation, posGroup(a.athlete?.position?.abbreviation), min, ...v]);
        }
        tm[box.team.abbreviation] = { pts };
      }
      for (const t of json.boxscore?.teams || []) {
        const s = Object.fromEntries((t.statistics || []).map(x => [x.name, x.displayValue]));
        Object.assign(tm[t.team.abbreviation] ||= {}, {
          fga: att(s['fieldGoalsMade-fieldGoalsAttempted']), fta: att(s['freeThrowsMade-freeThrowsAttempted']),
          fg3a: att(s['threePointFieldGoalsMade-threePointFieldGoalsAttempted']),
          oreb: +s.offensiveRebounds || 0, dreb: +s.defensiveRebounds || 0, reb: +s.totalRebounds || 0,
          ast: +s.assists || 0, tov: +s.totalTurnovers || +s.turnovers || 0, paint: +s.pointsInPaint || 0, fb: +s.fastBreakPoints || 0
        });
      }
      if (Object.keys(tm).length === 2 && pl.length) cache.games[e.id] = { d, p: pl, tm };
    });
    if (evs.length && evs.every(e => e.status?.type?.completed) && done.every(e => cache.games[e.id])) cache.days[d] = 1;
    if (!evs.length) cache.days[d] = 1;
  }
  const oldest = days[0];
  for (const [id, g] of Object.entries(cache.games)) if (g.d < oldest) delete cache.games[id];
  for (const d of Object.keys(cache.days)) if (d < oldest) delete cache.days[d];
  await writeFile(CACHE, JSON.stringify(cache));

  // --- quanto concede ogni squadra a ogni ruolo ---
  const zero = () => Object.fromEntries(BASE.map(s => [s, 0]));
  const allowed = {}, n = {};
  for (const g of Object.values(cache.games)) {
    const [a, b] = Object.keys(g.tm);
    for (const [me, opp] of [[a, b], [b, a]]) {
      n[me] = (n[me] || 0) + 1;
      allowed[me] ||= { G: zero(), F: zero(), C: zero() };
      for (const [, team, pos, , ...v] of g.p) if (team === opp) BASE.forEach((s, i) => allowed[me][pos][s] += v[i] || 0);
    }
  }
  const teams = Object.keys(allowed).filter(k => n[k] >= 3);
  const avg = {};
  for (const tm of teams) { avg[tm] = {}; for (const pos of ['G', 'F', 'C']) avg[tm][pos] = derive(Object.fromEntries(BASE.map(s => [s, allowed[tm][pos][s] / n[tm]]))); }
  const league = {};
  for (const pos of ['G', 'F', 'C']) { league[pos] = {}; for (const s of DEF_STATS) league[pos][s] = r1(teams.reduce((t, tm) => t + avg[tm][pos][s], 0) / (teams.length || 1)); }
  const out = {};
  for (const pos of ['G', 'F', 'C']) for (const s of DEF_STATS) {
    const sorted = [...teams].sort((x, y) => avg[x][pos][s] - avg[y][pos][s]); // dal meno al più concesso
    sorted.forEach((tm, i) => {
      if (!teamAbbrs.includes(tm)) return;
      ((out[tm] ||= {})[pos] ||= {})[s] = [r1(avg[tm][pos][s]), sorted.length - i, Math.round(100 * i / (sorted.length - 1))];
    });
  }

  // --- classifiche di squadra (tutte le 30): 1 = più favorevole all'OVER di chi la affronta ---
  const T = {};
  for (const g of Object.values(cache.games)) {
    const [a, b] = Object.keys(g.tm);
    const poss = x => x.fga + 0.44 * x.fta - x.oreb + x.tov;
    const P = (poss(g.tm[a]) + poss(g.tm[b])) / 2;
    for (const [me, op] of [[a, b], [b, a]]) {
      const t = T[me] ||= { n: 0, poss: 0, ptsA: 0, rebA: 0, astA: 0, fg3aA: 0, ftaA: 0, fgaA: 0, orebA: 0, drebA: 0, paintA: 0, fbA: 0, tovF: 0 };
      const o = g.tm[op];
      t.n++; t.poss += P; t.ptsA += o.pts; t.rebA += o.reb; t.astA += o.ast; t.fg3aA += o.fg3a; t.ftaA += o.fta || 0; t.fgaA += o.fga || 0;
      t.orebA += o.oreb; t.drebA += o.dreb; t.paintA += o.paint; t.fbA += o.fb; t.tovF += o.tov;
    }
  }
  const metrics = {
    pace: t => t.poss / t.n, drtg: t => 100 * t.ptsA / t.poss, pts: t => t.ptsA / t.n, reb: t => t.rebA / t.n,
    ast: t => t.astA / t.n, fg3a: t => t.fg3aA / t.n, oreb: t => t.orebA / t.n, dreb: t => t.drebA / t.n,
    paint: t => t.paintA / t.n, fb: t => t.fbA / t.n, tov: t => t.tovF / t.n, fta: t => t.ftaA / t.n, fga: t => t.fgaA / t.n
  };
  const ranks = {};
  const tl = Object.keys(T).filter(k => T[k].n >= 3);
  for (const [m, f] of Object.entries(metrics)) {
    [...tl].sort((x, y) => f(T[y]) - f(T[x])).forEach((tm, i) => { (ranks[tm] ||= {})[m] = [r1(f(T[tm])), i + 1]; });
  }
  // --- attacco e risultati di ogni squadra (per il Match analyst): 1 = migliore; per tov 1 = meno palle perse ---
  const O = {}, rec = {};
  for (const g of Object.values(cache.games).sort((a, b) => b.d.localeCompare(a.d))) {
    const [a, b] = Object.keys(g.tm), poss = x => x.fga + 0.44 * x.fta - x.oreb + x.tov;
    const P = (poss(g.tm[a]) + poss(g.tm[b])) / 2;
    for (const [me, op] of [[a, b], [b, a]]) {
      const x = g.tm[me], o = O[me] ||= { n: 0, poss: 0, pts: 0, ptsA: 0, reb: 0, oreb: 0, ast: 0, fg3a: 0, fta: 0, paint: 0, fb: 0, tov: 0 };
      o.n++; o.poss += P; o.pts += x.pts; o.ptsA += g.tm[op].pts; o.reb += x.reb; o.oreb += x.oreb; o.ast += x.ast;
      o.fg3a += x.fg3a; o.fta += x.fta || 0; o.paint += x.paint; o.fb += x.fb; o.tov += x.tov;
      (rec[me] ||= []).push(x.pts > g.tm[op].pts ? 1 : 0); // dalla più recente
    }
  }
  const offM = {
    ortg: t => 100 * t.pts / t.poss, net: t => 100 * (t.pts - t.ptsA) / t.poss, pts: t => t.pts / t.n, reb: t => t.reb / t.n,
    oreb: t => t.oreb / t.n, ast: t => t.ast / t.n, fg3a: t => t.fg3a / t.n, fta: t => t.fta / t.n,
    paint: t => t.paint / t.n, fb: t => t.fb / t.n, tov: t => -t.tov / t.n
  };
  const off = {};
  const ol = Object.keys(O).filter(k => O[k].n >= 3);
  for (const [m, f] of Object.entries(offM)) {
    [...ol].sort((x, y) => f(O[y]) - f(O[x])).forEach((tm, i) => { (off[tm] ||= {})[m] = [r1(m === 'tov' ? -f(O[tm]) : f(O[tm])), i + 1]; });
  }
  for (const tm of Object.keys(rec)) rec[tm] = { w: rec[tm].filter(Boolean).length, l: rec[tm].filter(x => !x).length, last: rec[tm].slice(0, 5).join('') };

  // --- per ogni difesa di stasera: le ultime prestazioni degli avversari per ruolo (almeno 20 minuti) ---
  const vsPos = {}, used = new Set();
  const recent = Object.values(cache.games).sort((a, b) => b.d.localeCompare(a.d));
  for (const tm of teamAbbrs) {
    vsPos[tm] = { G: [], F: [], C: [] };
    for (const g of recent) {
      if (!g.tm[tm]) continue;
      for (const [name, team, pos, min, ...v] of g.p) {
        if (team === tm || min < 20 || vsPos[tm][pos].length >= 15) continue;
        vsPos[tm][pos].push([g.d, name, team, min, ...v]); used.add(name);
      }
    }
  }
  // media di riferimento di quei giocatori nelle partite in cache (serve per lo scarto %)
  const base = {};
  for (const g of Object.values(cache.games)) for (const [name, , , min, ...v] of g.p) {
    if (!used.has(name)) continue;
    const b = base[name] ||= [0, 0, ...BASE.map(() => 0)];
    b[0]++; b[1] += min; v.forEach((x, i) => b[2 + i] += x || 0);
  }
  for (const k of Object.keys(base)) { const b = base[k]; base[k] = [b[0], ...b.slice(1).map(x => r1(x / b[0]))]; }

  console.log(`Difese calcolate su ${Object.keys(cache.games).length} partite, ${teams.length} squadre`);
  return { teams: out, n: teams.length, games: Object.keys(cache.games).length, vsPos, base, league, ranks, off, rec, nTeams: tl.length };
}

// ---------- 1° quarto (play-by-play ESPN) ----------
// Per ogni partita nei log si calcolano punti, rimbalzi e assist del 1° quarto di ogni giocatore e si tengono in q1-cache.json:
// una partita finita non cambia più, quindi si scarica una volta sola.
const Q1_CACHE = new URL('../q1-cache.json', import.meta.url);
const Q1_GAMES = 30;                       // partite per giocatore con dati del 1° quarto
const Q1_STATS = ['pts1q', 'reb1q', 'ast1q'];
function parseQ1(json) {
  const names = {}, out = {};
  for (const t of json.boxscore?.players || []) for (const s of t.statistics || []) for (const a of s.athletes || []) {
    names[a.athlete.id] = norm(a.athlete.displayName); out[names[a.athlete.id]] = [0, 0, 0]; // [punti, rimbalzi, assist]
  }
  const add = (id, k, v = 1) => { const n = names[id]; if (n) out[n][k] += v; };
  for (const p of json.plays || []) {
    if (p.period?.number !== 1) continue;
    const ids = (p.participants || []).map(x => x.athlete?.id).filter(Boolean), ty = p.type?.text || '';
    if (!ids.length) continue;
    if (/Rebound/.test(ty)) add(ids[0], 1);
    else if (ty.startsWith('Free Throw')) { if (p.scoringPlay) add(ids[0], 0, p.scoreValue || 1); }
    else if (p.shootingPlay && p.scoringPlay) {
      add(ids[0], 0, p.scoreValue || 0);
      if (ids.length > 1 && /assists/.test(p.text || '')) add(ids[1], 2);
    }
  }
  return out;
}
async function attachQ1(players) {
  let cache = { v: 1, games: {} };
  try { const c = JSON.parse(await readFile(Q1_CACHE, 'utf8')); if (c.v === 1) cache = c; } catch {}
  const need = new Set();
  for (const p of players) p.rawLogs.slice(0, Q1_GAMES).forEach(g => { if (!cache.games[g.id]) need.add(g.id); });
  console.log(`1° quarto: ${need.size} partite da scaricare`);
  await pool([...need], 6, async id => { const { json } = await getJSON(`${ESPN}/summary?event=${id}`); if (json.plays?.length) cache.games[id] = parseQ1(json); });
  const keep = Object.keys(cache.games).sort().slice(-900); // tiene le 900 partite più recenti
  cache.games = Object.fromEntries(keep.map(k => [k, cache.games[k]]));
  await writeFile(Q1_CACHE, JSON.stringify(cache));
  let ok = 0, tot = 0;
  for (const p of players) p.rawLogs.forEach((g, i) => {
    const q = i < Q1_GAMES ? cache.games[g.id]?.[norm(p.name)] : null;
    if (i < Q1_GAMES) { tot++; if (q) ok++; }
    [g.pts1q, g.reb1q, g.ast1q] = q || [null, null, null];
    p.logs[i].push(...(q || [null, null, null])); // colonne 21, 22, 23 del log compatto
  });
  console.log(`1° quarto: dati per ${ok}/${tot} partite-giocatore`);
}

// ---------- Main ----------
const games = await getGames();
console.log(`Partite trovate: ${games.length}`);
const teams = {}, players = [];

for (const [gi, g] of games.entries()) {
  for (const side of ['away', 'home']) {
    const team = g[side], opp = side === 'home' ? g.away : g.home;
    let td = { games: [], mates: {}, top: [], out: [], doubt: [] };
    try { td = await teamData(team); } catch (e) { console.warn('Rosa non disponibile:', team.abbr, e.message); }
    teams[team.abbr] = { id: team.id, name: team.name, color: team.color, games: td.games, mates: td.mates, out: td.out };
    for (const p of td.top) {
      players.push({ name: p.name, team: team.abbr, pos: p.pos, opp: opp.abbr, home: side === 'home', gameId: gi, time: g.time,
        doubt: p.doubt, rawLogs: p.logs,
        // log compatto: [id, data, avv, casa, min, pts, reb, ast, triple, idSquadra, rec, stop, pp, vittoria, scarto, tl segnati, tl tentati, tiri dal campo tentati, tiri dal campo segnati, triple tentate, falli, punti 1Q, rimbalzi 1Q, assist 1Q]
        logs: p.logs.map(x => [x.id, x.date, x.opp, x.home ? 1 : 0, x.min, x.pts, x.reb, x.ast, x.fg3, x.tid, x.stl, x.blk, x.tov, x.win, x.margin, x.ftm, x.fta, x.fga, x.fgm, x.fg3a, x.pf]) });
    }
    console.log(`  ${team.abbr}: ${td.top.length} giocatori con props, ${Object.keys(td.mates).length} in rosa, assenti: ${td.out.join(', ') || 'nessuno'}`);
  }
}

try { await attachQ1(players); } catch (e) { console.warn('1° quarto non disponibile:', e.message); players.forEach(p => p.logs.forEach(l => { while (l.length < 24) l.push(null); })); }

let def = { teams: {}, n: 0, games: 0 };
try { def = await defense(Object.keys(teams)); } catch (e) { console.warn('Difese non disponibili:', e.message); }

// linee stimate per tutti: le quote vere stanno solo su PropLine (Worker) e le legge l'app
const STATS = ['pts', 'reb', 'ast', 'fg3', 'ftm', 'fta', 'fga', 'pra', 'pa', 'pr', 'ra', 'stl', 'blk', 'stocks', 'tov', 'fant', 'dd', 'td', 'fgm', 'fg3a', 'pf', ...Q1_STATS]; // fgm/fg3a/pf: solo stimate (usate da PropBoard); 1° quarto: solo stimate
for (const p of players) {
  p.lines = {}; p.odds = {}; p.est = {};
  const L = p.rawLogs.map(g => {
    const o = derive({ ...g });
    const ten = [o.pts, o.reb, o.ast, o.stl, o.blk].filter(v => v >= 10).length;
    o.dd = ten >= 2 ? 1 : 0; o.td = ten >= 3 ? 1 : 0;
    return o;
  });
  delete p.rawLogs;
  const recent = L.slice(0, 20), last10 = L.slice(0, 10);
  const avg = (a, s) => a.reduce((t, g) => t + g[s], 0) / (a.length || 1);
  for (const s of STATS) {
    if (Q1_STATS.includes(s)) { // solo partite con dati del 1° quarto
      const v = L.filter(g => g[s] != null);
      if (v.length < 6) continue;
      const e1 = avg(v.slice(0, 10), s) * 0.5 + avg(v.slice(0, 20), s) * 0.5;
      if (e1 >= 0.4) { p.lines[s] = half(e1); p.est[s] = true; }
      continue;
    }
    const est = avg(last10, s) * 0.5 + avg(recent, s) * 0.5;
    if (s === 'dd') { if (avg(recent, 'dd') >= 0.15) { p.lines.dd = 0.5; p.est.dd = true; } continue; }
    if (s === 'td') { if (avg(recent, 'td') >= 0.05) { p.lines.td = 0.5; p.est.td = true; } continue; }
    if ((s === 'fg3' || s === 'fg3a') && avg(recent, 'fg3') < 0.8) continue;   // non è un tiratore da 3
    if ((s === 'ftm' || s === 'fta') && avg(recent, 'fta') < 2) continue; // tira pochi liberi
    if (s === 'stl' && est < 0.6) continue;
    if (s === 'blk' && est < 0.6) continue;
    p.lines[s] = s === 'fant' ? Math.round(est) + 0.5 : half(est); p.est[s] = true;
  }
}

// linee vere del 1° quarto, lette a mano su un bookmaker italiano (book-lines.json: Domusbet, solo quota Over).
// Sostituiscono le stime solo se lette da meno di 18 ore; per il 1° quarto non esiste nessun'altra fonte.
let bookLines = null;
try {
  const bl = JSON.parse(await readFile(new URL('../book-lines.json', import.meta.url), 'utf8'));
  if (Date.now() - Date.parse(bl.at) < 18 * 3600e3) {
    let n = 0;
    const byName = Object.fromEntries(Object.entries(bl.lines).map(([k, v]) => [norm(k), v]));
    for (const p of players) for (const [s, [line, over]] of Object.entries(byName[norm(p.name)] || {})) {
      if (!Q1_STATS.includes(s)) continue;
      p.lines[s] = line; p.odds[s] = { over, under: null, books: 1, book: bl.book }; p.est[s] = false; n++;
    }
    bookLines = { book: bl.book, at: bl.at, lines: n };
    console.log(`Linee 1° quarto da ${bl.book}: ${n} (lette ${bl.at}).`);
  } else console.log('book-lines.json vecchio (più di 18 ore): uso le stime del 1° quarto.');
} catch {}

const data = {
  updated: new Date().toISOString(),
  source: 'ESPN (linee stimate)',
  odds: bookLines ? { bookLines } : {},
  games: games.map(g => ({ away: g.away.abbr, home: g.home.abbr, time: g.time })),
  defense: def,
  teams, players
};
await writeFile(OUT, JSON.stringify(data));
console.log(`Salvato data.json: ${players.length} giocatori, ${games.length} partite.`);
