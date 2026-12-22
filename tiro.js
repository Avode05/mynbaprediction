/* Mappe di tiro a esagoni e a zone. Misure in piedi, canestro in x=25, y=0 (coordinate ESPN).
   Prima parte: funzioni pure (MNPTiro), usate anche dai test. Seconda parte: interfaccia (TIRO), solo nel browser. */
globalThis.MNPTiro = (() => {
  const ZONE = { rim: 'sotto canestro', ml: 'media sinistra', mlc: 'gomito sinistro', mc: 'media centrale', mrc: 'gomito destro', mr: 'media destra', c3l: 'angolo sinistro', c3r: 'angolo destro', w3l: 'tripla da sinistra', w3c: 'tripla centrale', w3r: 'tripla da destra' };
  const ang = (x, y) => Math.atan2(x - 25, y) * 180 / Math.PI;   // 0 = di fronte al canestro
  function zona(x, y, valore) {
    const a = ang(x, y);
    if (valore === 3) return y <= 8.95 ? (x < 25 ? 'c3l' : 'c3r') : a < -22 ? 'w3l' : a > 22 ? 'w3r' : 'w3c';
    if (Math.hypot(x - 25, y) <= 8) return 'rim';
    return a < -54 ? 'ml' : a < -18 ? 'mlc' : a <= 18 ? 'mc' : a <= 54 ? 'mrc' : 'mr';
  }
  // tiro: {x, y, v (2 o 3), ok}.
  const conta = tiri => { const z = Object.fromEntries(Object.keys(ZONE).map(k => [k, [0, 0]])); for (const t of tiri) { const c = z[zona(t.x, t.y, t.v)]; c[1]++; if (t.ok) c[0]++; } return z; };
  /* un tiro vale solo per l'esagono con il centro più vicino, e solo insieme a tiri della stessa zona: due colori non si mescolano */
  function esagoni(tiri, r = 1.2) {
    const w = r * Math.sqrt(3), h = r * 1.5, m = new Map();
    for (const t of tiri) {
      const j0 = Math.round(t.y / h); let best = null;
      for (let j = j0 - 1; j <= j0 + 1; j++) { const off = j & 1 ? w / 2 : 0, x = Math.round((t.x - off) / w) * w + off, y = j * h, d = (x - t.x) ** 2 + (y - t.y) ** 2; if (!best || d < best.d) best = { x, y, d, j }; }
      const z = zona(t.x, t.y, t.v), k = [best.x.toFixed(2), best.j, z].join('|'), e = m.get(k) || { x: best.x, y: best.y, z, n: 0 };
      e.n++; m.set(k, e);
    }
    return [...m.values()];
  }
  // scarto fra giocatore e riferimento, in punti percentuali; sotto 3 tiri non si giudica
  const scarto = (c, ref) => c[1] >= 3 && ref[1] >= 3 ? (c[0] / c[1] - ref[0] / ref[1]) * 100 : null;
  const livello = d => d == null ? null : d <= -10 ? 0 : d <= -4 ? 1 : d < 4 ? 2 : d < 10 ? 3 : 4;
  return { ZONE, zona, conta, esagoni, scarto, livello };
})();

if (typeof document !== 'undefined') globalThis.TIRO = (() => {
  const T = globalThis.MNPTiro, COL = ['#2f7fd1', '#8cc4ec', '#f3e7b3', '#f99b45', '#e5342b'], VUOTA = '#1a2335', GRIGIO = '#64748b';
  const TESTO = { rim: [25, 3.2], ml: [12, 2.6], mlc: [15.2, 13.4], mc: [25, 16.4], mrc: [34.8, 13.4], mr: [38, 2.6], c3l: [3.7, 6.7], c3r: [46.3, 6.7], w3l: [6.3, 23.5], w3c: [25, 28.6], w3r: [43.7, 23.5] };
  const FONDO = 35, Y = y => +(FONDO - y).toFixed(2), P = l => l.map(([x, y]) => `${x.toFixed(2)},${Y(y)}`).join(' ');
  const stato = new Map(); let coda = Promise.resolve();
  const partite = (p, n) => (n === 'sea' ? p.logs.filter(g => g.season === CUR_SEASON) : p.logs.slice(0, +n)).filter(g => g.id != null).map(g => String(g.id));   // i dati di esempio non hanno partite vere

  function dati(p, n) {
    const mie = [], tutte = []; let giochi = 0, senza = 0, lontani = 0;
    for (const id of partite(p, n)) {
      const g = GX.mem.get(id); if (!g) continue;
      const r = GX.aid(g, p.name); if (r) giochi++;
      for (const e of g.ev) {
        if (!/^[mx][23]$/.test(e[4])) continue;
        const mio = r && e[2] === r.id;
        if (e[5] == null || e[6] == null) { if (mio) senza++; continue; }
        if (Math.hypot(e[5] - 25, e[6]) >= 36) {   // tiri disperati: quelli sbagliati allo scadere non sono nel tabellino del giocatore
          if (mio) lontani++; continue; }
        const t = { x: e[5], y: e[6], v: +e[4][1], ok: e[4][0] === 'm' }; tutte.push(t); if (mio) mie.push(t);
      }
    }
    return { mie, tutte, giochi, senza, lontani, z: T.conta(mie), ref: T.conta(tutte) };
  }

  const linee = c => `<g fill="none" stroke="${c}" stroke-width=".22"><rect x=".1" y=".1" width="49.8" height="40"/><path d="M3 40.25V${Y(8.95)}A23.75 23.75 0 0 1 47 ${Y(8.95)}V40.25"/><rect x="17" y="${Y(13.75)}" width="16" height="19"/><circle cx="25" cy="${Y(13.75)}" r="6"/><path d="M21 ${Y(0)}A4 4 0 0 1 29 ${Y(0)}"/><path d="M22 ${Y(-1.25)}H28" stroke-width=".4"/><circle cx="25" cy="${Y(0)}" r=".75"/></g>`;
  const pc = c => c[1] ? Math.round(c[0] / c[1] * 100) + '%' : '';
  const svg = (nome, d, dentro) => `<svg viewBox="0 0 50 40.25" role="img" aria-label="${esc(nome)}. ${Object.keys(T.ZONE).filter(k => d.z[k][1]).map(k => `${T.ZONE[k]} ${d.z[k].join(' su ')}`).join(', ')}">${dentro}</svg>`;

  function svgEsagoni(p, d) {
    const h = T.esagoni(d.mie), mx = 4, R = 1.2;   // esagono pieno da 4 tiri in su
    const punti = (x, y, r) => Array.from({ length: 6 }, (_, i) => { const a = Math.PI / 3 * i + Math.PI / 6; return `${(x + r * Math.cos(a)).toFixed(2)},${(Y(y) + r * Math.sin(a)).toFixed(2)}`; }).join(' ');
    const colore = Object.fromEntries(Object.keys(T.ZONE).map(k => [k, COL[T.livello(T.scarto(d.z[k], d.ref[k]))] || GRIGIO]));
    return svg('Tiri di ' + p.name, d, linee('#cbd5e199') + h.filter(e => e.y <= FONDO).map(e => `<polygon points="${punti(e.x, e.y, R * Math.min(1, Math.max(0.55, Math.sqrt(e.n / mx))))}" fill="${colore[e.z]}"/>`).join('')
      + Object.keys(TESTO).filter(k => d.z[k][1] >= 3).map(k => { const [x, y] = k === 'rim' ? [25, -4.4] : k === 'c3l' ? [5.4, 9.8] : k === 'c3r' ? [44.6, 9.8] : k[0] === 'w' ? [TESTO[k][0], TESTO[k][1] + 6 - (k === 'w3c' ? 2.5 : 0)] : TESTO[k]; return `<text x="${x}" y="${Y(y)}" class="tx">${pc(d.z[k])}</text>`; }).join(''));
  }

  function svgZone(p, d) {
    const arco = (a0, a1) => Array.from({ length: 13 }, (_, i) => { const a = (a0 + (a1 - a0) * i / 12) * Math.PI / 180; return [25 + 23.75 * Math.sin(a), 23.75 * Math.cos(a)]; });
    const lim = Math.atan2(22, 8.95) * 180 / Math.PI, t22 = Math.tan(22 * Math.PI / 180) * FONDO, C = [25, 0];
    const f = { w3l: [[0, FONDO], [25 - t22, FONDO], C, [0, 8.95]], w3c: [[25 - t22, FONDO], [25 + t22, FONDO], C], w3r: [[50, FONDO], [25 + t22, FONDO], C, [50, 8.95]],
      c3l: [[0, 8.95], [3, 8.95], [3, -5.25], [0, -5.25]], c3r: [[50, 8.95], [47, 8.95], [47, -5.25], [50, -5.25]],
      ml: [[3, -5.25], ...arco(-lim, -54), C, [25, -5.25]], mlc: [...arco(-54, -18), C], mc: [...arco(-18, 18), C], mrc: [...arco(18, 54), C], mr: [C, ...arco(54, lim), [47, -5.25], [25, -5.25]] };
    const col = k => COL[T.livello(T.scarto(d.z[k], d.ref[k]))] || VUOTA, st = 'stroke="#080b12" stroke-width=".3"';
    return svg('Zone di tiro di ' + p.name, d, Object.entries(f).map(([k, l]) => `<polygon points="${P(l)}" fill="${col(k)}" ${st}/>`).join('') + `<circle cx="25" cy="${Y(0)}" r="8" fill="${col('rim')}" ${st}/>` + linee('#ffffffcc')
      + Object.entries(TESTO).map(([k, [x, y]]) => `<g><rect x="${x - 3.3}" y="${Y(y) - 2.2}" width="6.6" height="4.5" rx=".7" fill="#0b0f17d9"/><text x="${x}" y="${Y(y) - .3}" class="tz">${d.z[k].join('/')}</text><text x="${x}" y="${Y(y) + 1.6}" class="tz b">${pc(d.z[k]) || '–'}</text></g>`).join(''));
  }

  const legenda = freq => `<div class="tleg"><span>Sotto media ${COL.map(c => `<i style="background:${c}"></i>`).join('')} sopra media</span>${freq ? `<span>Pochi tiri <i class="ex s"></i><i class="ex m"></i><i class="ex"></i> molti</span>` : ''}<span><i style="background:${freq ? GRIGIO : VUOTA}"></i> meno di 3 tiri</span></div>`;
  function interno(p, n, tipo, auto) {
    const ids = partite(p, n), k = p.name + '|' + n, s = stato.get(k) || {}, manca = ids.filter(i => !GX.mem.has(i)).length;
    if (!ids.length) return '<div class="tvuoto">Nessuna partita disponibile.</div>';
    if (manca && !s.finito) {
      if (auto && !s.via) setTimeout(() => carica(p, n));
      return `<div class="tvuoto">${svg('Campo vuoto', { z: T.conta([]) }, linee('#334155'))}<div>${s.via || auto ? `Carico i tiri: ${s.prog || 0} partite su ${ids.length}` : `<button class="btn" data-tiro-carica="${esc(p.name)}" data-n="${n}">Carica la mappa</button><br><small>${manca} partite da ESPN, circa ${fmt(manca * 0.47)} MB</small>`}</div></div>`;
    }
    const d = dati(p, n), riprova = manca ? ` <button class="btn" data-tiro-carica="${esc(p.name)}" data-n="${n}">Riprova</button>` : '';
    if (!d.mie.length) return `<div class="tvuoto">${manca ? 'ESPN non ha fornito le partite.' : 'Nessun tiro con posizione nelle partite caricate.'}${riprova}</div>`;
    return (tipo === 'zone' ? svgZone(p, d) : svgEsagoni(p, d)) + legenda(tipo !== 'zone')
      + `<p class="sub">${d.mie.length} tiri in ${d.giochi} partite. Il colore vale per tutta la zona. Media = ${d.tutte.length} tiri di tutti i giocatori nelle stesse partite, non dell'intera lega.${d.senza + d.lontani ? ` Esclusi ${d.senza + d.lontani} senza posizione o da oltre 11 metri.` : ''}${manca ? ` ${manca} partite non lette.${riprova}` : ''}</p>`;
  }
  const mappa = (p, n, tipo, auto) => `<div class="tiro" data-tiro="${esc(p.name)}" data-n="${n}" data-tipo="${tipo}" data-auto="${auto ? 1 : ''}">${interno(p, n, tipo, auto)}</div>`;
  const ridisegna = (p, n) => {
    document.querySelectorAll('.tiro').forEach(x => { if (x.dataset.tiro === p.name && x.dataset.n === String(n)) x.innerHTML = interno(p, n, x.dataset.tipo, x.dataset.auto); });
    document.querySelectorAll('[data-tiro-num]').forEach(x => { if (x.dataset.tiroNum === p.name && x.dataset.n === String(n)) x.innerHTML = numeri(p, n); });
  };
  function carica(p, n) {   // un giocatore alla volta: GX.many limita già a 4 richieste insieme
    const k = p.name + '|' + n, s = stato.get(k); if (s && s.via && !s.finito) return;
    stato.set(k, { via: true, prog: 0 });
    coda = coda.then(() => GX.many(partite(p, n), q => { stato.get(k).prog = q; ridisegna(p, n); })).catch(() => {}).then(() => { stato.get(k).finito = true; ridisegna(p, n); });
  }
  function numeri(p, n) {
    if (partite(p, n).some(i => !GX.mem.has(i)) && !(stato.get(p.name + '|' + n) || {}).finito) return '';
    const t = dati(p, n).mie; if (!t.length) return '';
    const m = t.filter(x => x.ok), t3 = t.filter(x => x.v === 3), m3 = t3.filter(x => x.ok), rim = t.filter(x => T.zona(x.x, x.y, x.v) === 'rim');
    return [['Dal campo', Math.round(m.length / t.length * 100) + '%', `${m.length}/${t.length}`], ['Da tre', t3.length ? Math.round(m3.length / t3.length * 100) + '%' : '–', `${m3.length}/${t3.length}`], ['eFG%', Math.round((m.length + m3.length / 2) / t.length * 100) + '%', 'le triple valgono 1,5'], ['Sotto canestro', Math.round(rim.length / t.length * 100) + '%', 'dei suoi tiri'], ['Triple', Math.round(t3.length / t.length * 100) + '%', 'dei suoi tiri']]
      .map(([a, b, c]) => `<div><small>${a}</small><b>${b}</b><span>${c}</span></div>`).join('');
  }

  /* Preferiti: una carta per giocatore, con la sua mappa e le sue prop salvate */
  function carte(voci, seguiti) {
    const nomi = [...new Set([...voci.map(v => v.p), ...seguiti])];
    return nomi.map((p, i) => `<article class="tcard" style="--t:${teamColor(p.team)}">
      <div class="tmap">${mappa(p, 10, 'esagoni', i < 3)}</div>
      <div class="tinfo"><div class="aiTop">${AV(p.name, p.team, 54)}<div style="min-width:0;flex:1"><h3>${esc(p.name)}${p.doubt ? ' <span class="tag dub">IN DUBBIO</span>' : ''}</h3><div class="aiMeta">${p.team} ${p.home ? 'vs' : '@'} ${p.opp} · ore ${p.time}</div></div>
        <button class="rb favBtn ${PP.isWL(p.name) ? 'on' : ''}" data-bx="wl" data-n="${esc(p.name)}" aria-pressed="${PP.isWL(p.name)}" aria-label="Segui ${esc(p.name)}">👁</button></div>
        ${voci.filter(v => v.p === p).map(({ s }) => riga(p, s)).join('') || '<p class="sub" style="margin-top:14px">Lo segui, ma non hai prop salvate. Aprilo e tocca ☆ sul mercato che ti interessa.</p>'}
        <button class="btn wide" data-p="${esc(p.name)}" data-st="${voci.find(v => v.p === p)?.s || Object.keys(p.lines)[0]}" data-sd="over">Analisi completa</button></div></article>`).join('');
  }
  function riga(p, s) {
    const side = state.side, a = analyze(p, s, side), o = p.odds?.[s]?.[side], bin = STATS[s].bin, pr = a.pj ? pSide(a.pj, side) : null;
    return `<div class="fprop"><button class="fmain" data-p="${esc(p.name)}" data-st="${s}" data-sd="${side}"><span class="fl"><small>${bin ? (side === 'over' ? 'Sì' : 'No') : side === 'over' ? 'Over' : 'Under'}</small> <b>${bin ? '' : lineTxt(p, s)}</b> ${STATS[s].label}</span>
      <span class="fs">${lineTag(p, s)} ${o ? `quota <b>${fmt(o, 2)}</b>` : 'nessuna quota'} · L10 <b style="color:${col(a.l10)}">${pct(a.l10)}</b></span></button>
      ${bin ? '' : barsHTML(p.logs, s, p.lines[s])}<b class="fp" style="color:${col(pr)}">${pr == null ? '–' : pr + '%'}<small>modello</small></b>
      <button class="favBtn on" data-tiro-via="${esc(p.name + '|' + s)}" aria-label="Togli dai preferiti: ${esc(p.name)}, ${STATS[s].label}">★</button></div>`;
  }

  /* Lab: un giocatore alla volta, esagoni e zone affiancati */
  const lab = { nome: '', n: '10' };
  function labHTML() {
    const p = DATA.find(x => x.name === lab.nome) || DATA.find(x => PP.isWL(x.name)) || DATA.find(x => favs.some(k => k.startsWith(x.name + '|'))) || DATA.reduce((a, b) => avgOf(b.logs.slice(0, 10), 'pts') > avgOf(a.logs.slice(0, 10), 'pts') ? b : a);
    lab.nome = p.name;
    return `<div class="labCtl"><select data-tiro-sel aria-label="Giocatore">${[...DATA].sort((a, b) => a.name.localeCompare(b.name)).map(x => `<option ${x === p ? 'selected' : ''} value="${esc(x.name)}">${esc(x.name)} (${x.team})</option>`).join('')}</select>
      <div class="seg" role="group" aria-label="Partite">${[['5', 'L5'], ['10', 'L10'], ['20', 'L20'], ['sea', 'Stagione']].map(([v, l]) => `<button class="${v === lab.n ? 'on n' : ''}" aria-pressed="${v === lab.n}" data-tiro-n="${v}">${l}</button>`).join('')}</div></div>
    <div class="labTit"><h1>${esc(p.name)}</h1><p>${esc(teamName(p.team))}</p></div>
    <div class="tnum" data-tiro-num="${esc(p.name)}" data-n="${lab.n}">${numeri(p, lab.n)}</div>
    <div class="labMap"><figure><figcaption>Dove tira</figcaption>${mappa(p, lab.n, 'esagoni', true)}</figure><figure><figcaption>Quanto segna per zona</figcaption>${mappa(p, lab.n, 'zone', true)}</figure></div>
    <p class="sub">Fonte: play-by-play ESPN. Il canestro è in basso.</p>`;
  }
  const rilab = () => { const x = document.getElementById('labTiro'); if (x) x.innerHTML = labHTML(); };
  document.addEventListener('change', e => { if (e.target.matches?.('[data-tiro-sel]')) { lab.nome = e.target.value; rilab(); document.querySelector('[data-tiro-sel]').focus(); } });
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-tiro-carica],[data-tiro-n],[data-tiro-via]'); if (!b) return;
    const d = b.dataset;
    if (d.tiroN) { lab.n = d.tiroN; rilab(); document.querySelector(`[data-tiro-n="${lab.n}"]`).focus(); }
    else if (d.tiroVia) { favs = favs.filter(k => k !== d.tiroVia); saveFavs(); renderFavs(); }
    else { const p = DATA.find(x => x.name === d.tiroCarica); if (p) { stato.delete(p.name + '|' + d.n); carica(p, d.n); ridisegna(p, d.n); } }
  });
  return { carte, labHTML, mappa };
})();
