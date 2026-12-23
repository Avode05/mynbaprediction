// Mapping PropLine -> righe del Worker (schema 2). Modulo puro: nessuna rete, nessun segreto.
// Perimetro FISSO: 4 bookmaker italiani, 7 mercati, solo Full Game, solo soglie Over "N+" (milestone). Tutto il resto e' ESCLUSO e contato, mai convertito.
// Nessun dato inventato: se un campo obbligatorio manca o e' fuori formato, l'offerta e' scartata e compare in `excluded`.
export const BOOKS = ['eplay24', 'lottomatica', 'williamhill_it', 'betpoint'];
export const MARKETS = ['player_points', 'player_rebounds', 'player_assists', 'player_points_rebounds_assists', 'player_points_assists', 'player_points_rebounds', 'player_rebounds_assists'];

const slug = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9_]/g, '');
const NAME_OK = /^[^\x00-\x1f\x7f]{1,80}$/u;

// Chiave evento: id PropLine + squadre + inizio UTC. Il Worker non ha colonne per squadre/orario: la chiave li porta, la PWA li legge da qui.
// Forma: "<id>:<trasferta>-<casa>:<YYYYMMDDTHHMM>" (max 64 caratteri; il Worker la valida).
export function eventKey(ev) {
  const t = new Date(ev.commence_time);
  if (Number.isNaN(t.getTime())) throw new Error('commence_time non valido');
  const stamp = t.toISOString().replace(/[-:]/g, '').slice(0, 13);
  const k = `${ev.id}:${slug(ev.away_team_key || ev.away_team)}-${slug(ev.home_team_key || ev.home_team)}:${stamp}`;
  if (!/^[A-Za-z0-9][A-Za-z0-9_:.\-]{0,63}$/.test(k)) throw new Error(`chiave evento non valida: ${k}`);
  return k;
}

// Prima partita (per orario) che ha TUTTI i bookmaker e non e' ancora iniziata.
export function pickEvent(events, now = Date.now()) {
  return [...events].filter(e => !e.live && Date.parse(e.commence_time) > now
    && BOOKS.every(b => e.bookmakers?.some(x => x.key === b && x.markets?.length)))
    .sort((a, b) => Date.parse(a.commence_time) - Date.parse(b.commence_time))[0] ?? null;
}

// Ritorna { key, rows, players, excluded, stats }. rows: [evento, bookmaker, giocatore, mercato, periodo, linea, over, under, stato, ts, outcome_id, line_type, book_outcome_id]
export function mapEvent(ev) {
  const key = eventKey(ev);
  const ex = { book: 0, market: 0, period: 0, line_type: 0, not_milestone: 0, bad_price: 0, no_player: 0, no_outcome_id: 0, bad_line: 0, duplicate_identical: 0 };
  const byOutcome = new Map(), players = {};
  for (const b of ev.bookmakers ?? []) {
    for (const m of b.markets ?? []) {
      const outs = m.outcomes ?? [];
      if (!BOOKS.includes(b.key)) { ex.book += outs.length; continue; }
      if (!MARKETS.includes(m.key)) { ex.market += outs.length; continue; }
      if (m.period != null) { ex.period += outs.length; continue; }          // null = Full Game; q1, h1... fuori perimetro
      if (m.line_type !== 'milestone') { ex.line_type += outs.length; continue; }
      for (const o of outs) {
        const n = /^(\d{1,3})\+(?:\s|$)/.exec(String(o.name ?? ''));
        if (!n || o.point != null) { ex.not_milestone++; continue; }            // "Over", "Under", linee con point: mai convertite
        const N = Number(n[1]);
        if (N < 1) { ex.bad_line++; continue; }
        if (!Number.isInteger(o.price) || Math.abs(o.price) < 100) { ex.bad_price++; continue; }
        if (typeof o.player_id !== 'string' || !o.player_id) { ex.no_player++; continue; }
        if (o.outcome_id == null || o.outcome_id === '') { ex.no_outcome_id++; continue; }
        const ts = o.last_seen_at ? Math.floor(Date.parse(o.last_seen_at) / 1000) : null;
        const row = [key, b.key, o.player_id, m.key, 'full', N - 0.5, o.price, null, 'active', Number.isFinite(ts) ? ts : null,
          String(o.outcome_id), 'milestone', o.book_outcome_id == null ? null : String(o.book_outcome_id)];
        const prev = byOutcome.get(row[10]);
        if (prev) {
          if (JSON.stringify(prev) !== JSON.stringify(row)) throw new Error(`outcome_id ${row[10]} ripetuto con dati diversi`);
          ex.duplicate_identical++; continue;
        }
        byOutcome.set(row[10], row);
        const name = String(o.description ?? '').trim();
        if (!(o.player_id in players) && NAME_OK.test(name)) players[o.player_id] = name;   // vince la prima grafia incontrata
      }
    }
  }
  // ordine stabile: stessi dati -> stessi lotti -> replay identico = idempotente
  const rows = [...byOutcome.values()].sort((a, c) => (a[1] + a[2] + a[3]).localeCompare(c[1] + c[2] + c[3]) || a[5] - c[5] || a[10].localeCompare(c[10]));
  const per = {};
  for (const r of rows) per[r[1]] = (per[r[1]] ?? 0) + 1;
  return { key, rows, players, excluded: ex, stats: { rows: rows.length, per_book: per, players: Object.keys(players).length } };
}

export const batches = (rows, players, size = 100) =>
  Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => {
    const part = rows.slice(i * size, (i + 1) * size);
    return { rows: part, players: Object.fromEntries([...new Set(part.map(r => r[2]))].filter(p => p in players).map(p => [p, players[p]])) };
  });
