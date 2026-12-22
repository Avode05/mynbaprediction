/* Motore statistico di MyNbaPrediction VNext. Funzioni pure, senza rete né DOM: lo stesso file gira nell'app, nel backtest e nei test.
   Partite (logs): dalla più recente, oggetti con min e le statistiche. I parametri stimati sono in model.js (generato da ricerca/backtest.mjs).

   Proiezione:  mu = b · minutiAttesi · tasso · (concesso dall'avversario al ruolo / media lega)^w
     tasso  = (Σ v_i·x_i + k·media di ruolo) / (Σ v_i·min_i + k),  v_i = 0,5^(i/hr)      → regressione verso la media del ruolo
     minuti = Σ u_i·min_i / Σ u_i,                                  u_i = 0,5^(i/hm)
   Distribuzione: binomiale negativa con media mu e varianza phi·mu + (c + g·cv²)·mu², cv = variabilità dei minuti recenti.
   Poi una correzione di calibrazione a due parametri (cal), stimata solo sulla stagione di taratura.
   Over = P(X > linea), push = P(X = linea) solo su linee intere, under = P(X < linea). */
(root => {
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))); };
  const quantile = (a, q) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * q, l = Math.floor(i); return s[l] + (s[Math.min(l + 1, s.length - 1)] - s[l]) * (i - l); };
  const minutes = (logs, hm) => { let n = 0, d = 0; logs.forEach((g, i) => { const w = 0.5 ** (i / hm); n += w * g.min; d += w; }); return d ? n / d : 0; };
  const minCv = logs => { const a = logs.slice(0, 15).map(g => g.min), m = mean(a); return m ? sd(a) / m : 0; };

  // distribuzione (probabilità di 0, 1, 2, …) di una binomiale negativa con media mu e varianza v
  function dist(mu, v) {
    const V = Math.max(v, mu * 1.02), r = mu * mu / (V - mu), q = 1 - mu / V, out = [];
    let p = Math.exp(r * Math.log(mu / V)), cum = 0;
    for (let x = 0; x < 400 && (cum < 0.99999 || x <= mu); x++) { out.push(p); cum += p; p *= q * (r + x) / (x + 1); }
    return out;
  }
  // calibrazione: logit P(X > x) → a + b·logit, uguale per tutte le soglie, quindi la distribuzione resta coerente
  function calibrate(pmf, [a, b]) {
    let s = 1, prev = 1;
    return pmf.map((p, i) => { s -= p; const q = i === pmf.length - 1 || s <= 1e-9 ? 0 : s >= 1 - 1e-9 ? 1 : 1 / (1 + Math.exp(-a - b * Math.log(s / (1 - s)))), d = Math.max(0, prev - q); prev = q; return d; });
  }
  function probs(pmf, line) {
    let under = 0, push = 0;
    for (let x = 0; x < pmf.length && x <= line; x++) x < line ? under += pmf[x] : push += pmf[x];
    return { over: Math.max(0, 1 - under - push), push, under };
  }
  const pmfQuantile = (pmf, q) => { let c = 0; for (let x = 0; x < pmf.length; x++) { c += pmf[x]; if (c >= q) return x; } return pmf.length - 1; };

  // opp = [concesso dall'avversario al ruolo, media lega] oppure null
  function project(logs, stat, pos, opp, M) {
    const m = M.stats[stat]; if (!m) return null;
    const L = logs.filter(g => g[stat] != null && g.min > 0).slice(0, M.window);
    if (L.length < M.minGames) return null;
    let n = 0, d = 0;
    L.forEach((g, i) => { const w = 0.5 ** (i / m.hr); n += w * g[stat]; d += w * g.min; });
    const rate = (n + m.k * m.prior[pos]) / (d + m.k), expMin = minutes(logs.filter(g => g.min > 0).slice(0, M.window), M.hm);
    const oppAdj = m.w && opp && opp[0] > 0 && opp[1] > 0 ? (opp[0] / opp[1]) ** m.w : 1;
    const mu = Math.max(0.02, m.b * rate * expMin * oppAdj), cv = minCv(logs);
    const v = m.phi * mu + (m.c + m.g * cv * cv) * mu * mu, raw = dist(mu, v), pmf = m.cal ? calibrate(raw, m.cal) : raw;
    return { proj: mu, sd: Math.sqrt(v), expMin, oppAdj, base: mu / oppAdj, n: L.length, pmf, p10: pmfQuantile(pmf, 0.1), p50: pmfQuantile(pmf, 0.5), p90: pmfQuantile(pmf, 0.9) };
  }

  // riepilogo osservato (non è una previsione): campione, mancanti, medie, percentili, frequenza rispetto alla linea
  function summary(logs, stat, line) {
    const ok = logs.filter(g => g[stat] != null), v = ok.map(g => g[stat]);
    return { n: v.length, missing: logs.length - v.length, mean: v.length ? mean(v) : null, sd: v.length > 1 ? sd(v) : null, median: quantile(v, 0.5), p10: quantile(v, 0.1), p90: quantile(v, 0.9),
      min: v.length ? Math.min(...v) : null, max: v.length ? Math.max(...v) : null,
      over: v.filter(x => x > line).length, push: v.filter(x => x === line).length, under: v.filter(x => x < line).length };
  }
  function pearson(a, b) {
    if (a.length < 3) return null;
    const ma = mean(a), mb = mean(b); let n = 0, x = 0, y = 0;
    a.forEach((v, i) => { n += (v - ma) * (b[i] - mb); x += (v - ma) ** 2; y += (b[i] - mb) ** 2; });
    return x && y ? n / Math.sqrt(x * y) : null;
  }
  // esito di una giocata: push se uguale alla linea, nulla se il giocatore non ha giocato (regola comune: va confermata sul regolamento del bookmaker)
  const settle = (value, line, side) => value == null ? 'nulla' : value === line ? 'push' : (value > line) === (side === 'over') ? 'vinta' : 'persa';

  root.MNPEngine = { mean, sd, quantile, minutes, minCv, dist, calibrate, probs, pmfQuantile, project, summary, pearson, settle };
})(globalThis);
