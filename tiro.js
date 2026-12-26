/* Mappe di tiro in stile giapponese: palle da basket (dove tira) e zone con bordi kintsugi (quanto segna). Misure in piedi, canestro in x=25, y=0 (coordinate ESPN).
   Prima parte: funzioni pure (MNPTiro), usate anche dai test. Seconda parte: interfaccia (TIRO), solo nel browser. */
globalThis.MNPTiro = (() => {
  const ZONE = { rim: 'sotto canestro', ml: 'da due, lato sinistro', mlc: 'da due, centro-sinistra', mc: 'da due, al centro', mrc: 'da due, centro-destra', mr: 'da due, lato destro', c3l: 'tripla, angolo sinistro', c3r: 'tripla, angolo destro', w3l: 'tripla da sinistra', w3c: 'tripla centrale', w3r: 'tripla da destra' };
  const ang = (x, y) => Math.atan2(x - 25, y) * 180 / Math.PI;   // 0 = di fronte al canestro
  function zona(x, y, valore) {
    const a = ang(x, y);
    if (valore === 3) return y <= 8.95 ? (x < 25 ? 'c3l' : 'c3r') : a < -22 ? 'w3l' : a > 22 ? 'w3r' : 'w3c';
    if (Math.hypot(x - 25, y) <= 8) return 'rim';
    return a < -54 ? 'ml' : a < -18 ? 'mlc' : a <= 18 ? 'mc' : a <= 54 ? 'mrc' : 'mr';
  }
  // tiro: {x, y, v (2 o 3), ok}.
  const conta = tiri => { const z = Object.fromEntries(Object.keys(ZONE).map(k => [k, [0, 0]])); for (const t of tiri) { const c = z[zona(t.x, t.y, t.v)]; c[1]++; if (t.ok) c[0]++; } return z; };
  /* un tiro vale solo per la palla con il centro più vicino, e solo insieme a tiri della stessa zona: due colori non si mescolano */
  function gruppi(tiri, r = 1.2) {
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
  return { ZONE, zona, conta, gruppi, scarto, livello };
})();

if (typeof document !== 'undefined') globalThis.TIRO = (() => {
  // luce, tinta, ombra: dal rosso (F) al verde (A), come il voto del modello; g = pochi tiri, v = zona vuota
  const T = globalThis.MNPTiro, COL = { 0: ['#ff8a80', '#ef4444', '#8f1616'], 1: ['#ffc48a', '#fb923c', '#a84a0c'], 2: ['#fff09a', '#facc15', '#a87b06'], 3: ['#dcfb8f', '#a3e635', '#577f10'], 4: ['#7ff0a4', '#22c55e', '#0d6b30'], g: ['#a3acba', '#6b7280', '#414754'], v: ['#2b354b', '#1b2130', '#0e121b'] }, ORO = '#d8b25a';
  const TESTO = { rim: [25, 3.2], ml: [12, 2.6], mlc: [15.2, 13.4], mc: [25, 16.4], mrc: [34.8, 13.4], mr: [38, 2.6], c3l: [3.7, 6.7], c3r: [46.3, 6.7], w3l: [6.3, 23.5], w3c: [25, 28.6], w3r: [43.7, 23.5] };
  const FONDO = 35, Y = y => +(FONDO - y).toFixed(2), P = l => l.map(([x, y]) => `${x.toFixed(2)},${Y(y)}`).join(' ');
  const stato = new Map(); let coda = Promise.resolve();
  const partite = (p, n) => (n === 'sea' ? p.logs.filter(g => g.season === CUR_SEASON) : p.logs.slice(0, +n)).filter(g => g.id != null).map(g => String(g.id));   // i dati di esempio non hanno partite vere

  // eventi ESPN -> tiri dal campo disegnabili; per = 0 tutti i periodi, 5 = supplementari
  function pulisci(ev, per) {
    const r = { t: [], senza: 0, lontani: 0 };
    for (const e of ev) {
      if (!/^[mx][23]$/.test(e[4]) || (per && (per === 5 ? e[1] < 5 : e[1] !== per))) continue;
      if (e[5] == null || e[6] == null) r.senza++;
      else if (Math.hypot(e[5] - 25, e[6]) >= 36) r.lontani++;   // tiri disperati: quelli sbagliati allo scadere non sono nel tabellino del giocatore
      else r.t.push({ x: e[5], y: e[6], v: +e[4][1], ok: e[4][0] === 'm' });
    }
    return r;
  }
  function dati(p, n) {
    const mie = [], tutte = []; let giochi = 0;
    for (const id of partite(p, n)) {
      const g = GX.mem.get(id); if (!g) continue;
      const r = GX.aid(g, p.name); tutte.push(...g.ev); if (r) { giochi++; mie.push(...g.ev.filter(e => e[2] === r.id)); }
    }
    const m = pulisci(mie), a = pulisci(tutte);
    return { mie: m.t, tutte: a.t, giochi, senza: m.senza, lontani: m.lontani, z: T.conta(m.t), ref: T.conta(a.t) };
  }

  // disegni comuni a tutte le mappe: le sfumature e la palla
  document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${Object.entries(COL).map(([k, [luce, tinta, ombra]]) => `<radialGradient id="mnpZ${k}" cx=".35" cy=".2" r=".95"><stop stop-color="${luce}"/><stop offset=".42" stop-color="${tinta}"/><stop offset="1" stop-color="${ombra}"/></radialGradient>`).join('')}<linearGradient id="mnpOro" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="12" y2="14" spreadMethod="reflect"><stop stop-color="#fff0b8"/><stop offset=".45" stop-color="${ORO}"/><stop offset="1" stop-color="#8a6420"/></linearGradient><g id="mnpPalla"><circle r="1"/><path d="M-1 0H1M0-1V1M-.68-.73Q-.12 0-.68 .73M.68-.73Q.12 0 .68 .73" fill="none" stroke="#05070c" stroke-opacity=".8" stroke-width=".13"/></g></defs></svg>`);

  const linee = c => `<g fill="none" stroke="${c}" stroke-width=".22"><rect x=".1" y=".1" width="49.8" height="40"/><path d="M3 40.25V${Y(8.95)}A23.75 23.75 0 0 1 47 ${Y(8.95)}V40.25"/><rect x="17" y="${Y(13.75)}" width="16" height="19"/><circle cx="25" cy="${Y(13.75)}" r="6"/><path d="M21 ${Y(0)}A4 4 0 0 1 29 ${Y(0)}"/><path d="M22 ${Y(-1.25)}H28" stroke-width=".4"/><circle cx="25" cy="${Y(0)}" r=".75"/></g>`;
  const pc = c => c[1] ? Math.round(c[0] / c[1] * 100) + '%' : '';
  const sfuma = (k, tipo) => `url(#mnp${tipo}${k})`, campione = k => `<i style="background:linear-gradient(135deg,${COL[k].join()})"></i>`;
  const voto = (c, ref) => { const l = T.livello(T.scarto(c, ref)); return l == null ? ['–', '#cbd5e1'] : ['FDCBA'[l], COL[l][1]]; };   // scarto dal riferimento, in punti: A da +10, B da +4, C in linea, D da −4, F da −10
  const svg = (nome, z, dentro) => `<svg viewBox="0 0 50 40.25" role="img" aria-label="${esc(nome)}. ${Object.keys(T.ZONE).filter(k => z[k][1]).map(k => `${T.ZONE[k]} ${z[k].join(' su ')}`).join(', ')}">${dentro}</svg>`;

  function palle(nome, tiri, z, ref, scritte) {
    const h = T.gruppi(tiri), n = h.map(e => e.n).sort((a, b) => a - b), mx = Math.max(4, n[Math.floor(n.length * .95)] || 0);   // palla piena: almeno 4 tiri
    const colore = Object.fromEntries(Object.keys(T.ZONE).map(k => [k, sfuma(T.livello(T.scarto(z[k], ref[k])) ?? 'g', 'Z')]));
    return svg(nome, z, linee(ORO + '99') + h.filter(e => e.y <= FONDO).map(e => `<use href="#mnpPalla" transform="translate(${e.x.toFixed(2)} ${Y(e.y)}) scale(${(1.15 * Math.min(1, Math.max(.6, Math.sqrt(e.n / mx)))).toFixed(2)})" fill="${colore[e.z]}"/>`).join('')
      + Object.keys(TESTO).filter(k => scritte && z[k][1] >= 3).map(k => { const [x, y] = k === 'rim' ? [25, -4.4] : k === 'c3l' ? [5.4, 9.8] : k === 'c3r' ? [44.6, 9.8] : k[0] === 'w' ? [TESTO[k][0], TESTO[k][1] + 6 - (k === 'w3c' ? 2.5 : 0)] : TESTO[k]; return `<text x="${x}" y="${Y(y)}" class="tx" style="fill:${voto(z[k], ref[k])[1]}">${voto(z[k], ref[k])[0]}</text>`; }).join(''));
  }

  // una zona spiegata a parole: tiri, percentuale, media e voto
  const Zona = k => T.ZONE[k][0].toUpperCase() + T.ZONE[k].slice(1);
  const spiega = (k, c, ref, media) => `${Zona(k)}: ${c[1] ? `${c[0]} tiri a segno su ${c[1]} (${pc(c)}).` : 'nessun tiro.'}${ref[1] ? ` ${media} da lì è ${pc(ref)}.` : ''}${T.scarto(c, ref) == null ? ' Troppo pochi tiri per dare un voto.' : ` Voto ${voto(c, ref)[0]}.`}`;
  function riassunto(z, ref, difesa) {
    const l = Object.keys(T.ZONE).map(k => [k, T.scarto(z[k], ref[k])]).filter(x => x[1] != null).sort((a, b) => b[1] - a[1]), dice = (t, x) => `<b>${t}:</b> ${T.ZONE[x[0]]}, ${pc(z[x[0]])} contro una media del ${pc(ref[x[0]])}. `;
    if (!l.length) return 'Troppo pochi tiri per dare un voto. ';
    const su = l[0], giu = l[l.length - 1];
    return (T.livello(su[1]) > 2 ? dice(difesa ? 'Concede di più' : 'Punto forte', su) : '') + (T.livello(giu[1]) < 2 ? dice(difesa ? 'Concede di meno' : 'Punto debole', giu) : '') || 'Nessuna zona si stacca dalla media. ';
  }

  function zone(nome, z, ref, media) {
    const arco = (a0, a1) => Array.from({ length: 13 }, (_, i) => { const a = (a0 + (a1 - a0) * i / 12) * Math.PI / 180; return [25 + 23.75 * Math.sin(a), 23.75 * Math.cos(a)]; });
    const lim = Math.atan2(22, 8.95) * 180 / Math.PI, t22 = Math.tan(22 * Math.PI / 180) * FONDO, C = [25, 0];
    const f = { w3l: [[0, FONDO], [25 - t22, FONDO], C, [0, 8.95]], w3c: [[25 - t22, FONDO], [25 + t22, FONDO], C], w3r: [[50, FONDO], [25 + t22, FONDO], C, [50, 8.95]],
      c3l: [[0, 8.95], [3, 8.95], [3, -5.25], [0, -5.25]], c3r: [[50, 8.95], [47, 8.95], [47, -5.25], [50, -5.25]],
      ml: [[3, -5.25], ...arco(-lim, -54), C, [25, -5.25]], mlc: [...arco(-54, -18), C], mc: [...arco(-18, 18), C], mrc: [...arco(18, 54), C], mr: [C, ...arco(54, lim), [47, -5.25], [25, -5.25]] };
    const col = k => sfuma(T.livello(T.scarto(z[k], ref[k])) ?? 'v', 'Z'), st = `stroke="url(#mnpOro)" stroke-width=".42" stroke-linejoin="round"`;
    return svg(nome, z, Object.entries(f).map(([k, l]) => `<polygon data-z="${esc(spiega(k, z[k], ref[k], media))}" points="${P(l)}" fill="${col(k)}" ${st}/>`).join('') + `<circle data-z="${esc(spiega('rim', z.rim, ref.rim, media))}" cx="25" cy="${Y(0)}" r="8" fill="${col('rim')}" ${st}/><g pointer-events="none">${linee('#ffffff66')}</g>`
      + Object.entries(TESTO).map(([k, [x, y]]) => `<g data-z="${esc(spiega(k, z[k], ref[k], media))}"><rect x="${x - 3.3}" y="${Y(y) - 2.2}" width="6.6" height="4.5" rx=".5" fill="#0b0f17e6" stroke="${ORO}" stroke-width=".14"/><text x="${x}" y="${Y(y) - .3}" class="tz b" style="fill:${voto(z[k], ref[k])[1]}">${voto(z[k], ref[k])[0]}</text><text x="${x}" y="${Y(y) + 1.6}" class="tz">${pc(z[k])}</text><title>${esc(spiega(k, z[k], ref[k], media))}</title></g>`).join(''));
  }

  const palla = r => `<svg viewBox="-1 -1 2 2" style="width:${r}px;height:${r}px"><use href="#mnpPalla" fill="url(#mnpZg)"/></svg>`;
  const legenda = (freq, difesa) => `<div class="tleg">${[4, 3, 2, 1, 0].map((l, i) => `<span>${campione(l)} <b>${'FDCBA'[l]}</b> ${(difesa ? ['concede molto', 'concede', 'nella media', 'concede poco', 'concede pochissimo'] : ['molto sopra la media', 'sopra', 'nella media', 'sotto', 'molto sotto'])[i]}</span>`).join('')}<span>${campione(freq ? 'g' : 'v')} meno di 3 tiri</span>${freq ? `<span>Pochi tiri ${palla(8)}${palla(12)}${palla(16)} molti</span>` : ''}</div>`;
  function interno(p, n, auto) {
    const ids = partite(p, n), k = p.name + '|' + n, s = stato.get(k) || {}, manca = ids.filter(i => !GX.mem.has(i)).length;
    if (!ids.length) return '<div class="tvuoto">Nessuna partita disponibile.</div>';
    if (manca && !s.finito) {
      if (auto && !s.via) setTimeout(() => carica(p, n));
      return `<div class="tvuoto">${svg('Campo vuoto', T.conta([]), linee('#334155'))}<div>${s.via || auto ? `Carico i tiri: ${s.prog || 0} partite su ${ids.length}` : `<button class="btn" data-tiro-carica="${esc(p.name)}" data-n="${n}">Carica la mappa</button><br><small>${manca} partite da ESPN, circa ${fmt(manca * 0.47)} MB</small>`}</div></div>`;
    }
    const d = dati(p, n), riprova = manca ? ` <button class="btn" data-tiro-carica="${esc(p.name)}" data-n="${n}">Riprova</button>` : '';
    if (!d.mie.length) return `<div class="tvuoto">${manca ? 'ESPN non ha fornito le partite.' : 'Nessun tiro con posizione nelle partite caricate.'}${riprova}</div>`;
    return palle('Tiri di ' + p.name, d.mie, d.z, d.ref, true) + legenda(true)
      + `<p class="sub">${d.mie.length} tiri in ${d.giochi} partite. ${riassunto(d.z, d.ref)}La media è calcolata su ${d.tutte.length} tiri di tutti i giocatori nelle stesse partite, non dell'intera lega.${d.senza + d.lontani ? ` Esclusi ${d.senza + d.lontani} senza posizione o da oltre 11 metri.` : ''}${manca ? ` ${manca} partite non lette.${riprova}` : ''}</p>`;
  }
  const mappa = (p, n, auto) => `<div class="tiro" data-tiro="${esc(p.name)}" data-n="${n}" data-auto="${auto ? 1 : ''}">${interno(p, n, auto)}</div>`;
  const ridisegna = (p, n) => {
    document.querySelectorAll('.tiro').forEach(x => { if (x.dataset.tiro === p.name && x.dataset.n === String(n)) x.innerHTML = interno(p, n, x.dataset.auto); });
  };
  function carica(p, n) {   // un giocatore alla volta: GX.many limita già a 4 richieste insieme
    const k = p.name + '|' + n, s = stato.get(k); if (s && s.via && !s.finito) return;
    stato.set(k, { via: true, prog: 0 });
    coda = coda.then(() => GX.many(partite(p, n), q => { stato.get(k).prog = q; ridisegna(p, n); })).catch(() => {}).then(() => { stato.get(k).finito = true; ridisegna(p, n); });
  }
  function numeri(t) {
    if (!t.length) return '';
    const m = t.filter(x => x.ok), t3 = t.filter(x => x.v === 3), m3 = t3.filter(x => x.ok), rim = t.filter(x => T.zona(x.x, x.y, x.v) === 'rim');
    return [['Dal campo', Math.round(m.length / t.length * 100) + '%', `${m.length}/${t.length}`], ['Da tre', t3.length ? Math.round(m3.length / t3.length * 100) + '%' : '–', `${m3.length}/${t3.length}`], ['eFG%', Math.round((m.length + m3.length / 2) / t.length * 100) + '%', 'le triple valgono 1,5'], ['Sotto canestro', Math.round(rim.length / t.length * 100) + '%', 'dei suoi tiri'], ['Triple', Math.round(t3.length / t.length * 100) + '%', 'dei suoi tiri']]
      .map(([a, b, c]) => `<div><small>${a}</small><b>${b}</b><span>${c}</span></div>`).join('');
  }

  /* Preferiti: una carta per giocatore, con la sua mappa e le sue prop salvate */
  function carte(voci, seguiti) {
    const nomi = [...new Set([...voci.map(v => v.p), ...seguiti])];
    return nomi.map((p, i) => `<article class="tcard" style="${teamVars(p.team)}">
      <div class="tmap">${mappa(p, 10, i < 3)}</div>
      <div class="tinfo"><div class="aiTop">${AV(p.name, p.team, 54)}<div style="min-width:0;flex:1"><h3>${esc(p.name)}${p.doubt ? ' <span class="tag dub">IN DUBBIO</span>' : ''}</h3><div class="aiMeta">${p.team} ${p.home ? 'vs' : '@'} ${p.opp} · ore ${p.time}</div></div>
        <button class="rb favBtn ${PP.isWL(p.name) ? 'on' : ''}" data-bx="wl" data-n="${esc(p.name)}" aria-pressed="${PP.isWL(p.name)}" aria-label="Segui ${esc(p.name)}">${EYE}</button></div>
        ${voci.filter(v => v.p === p).map(v => riga(p, v)).join('') || '<p class="sub" style="margin-top:14px">Lo segui, ma non hai prop salvate. Aprilo e tocca ☆ sul mercato che ti interessa.</p>'}
        <button class="btn wide" data-p="${esc(p.name)}" data-st="${voci.find(v => v.p === p)?.s || Object.keys(p.lines)[0]}" data-sd="over">Analisi completa</button></div></article>`).join('');
  }
  function riga(p0, { s, X, fk }) {   // fk: quota salvata, con la sua linea e il confronto con le quote di adesso
    const c = conLinea(p0, s, X), p = fk && isMan(c, s) ? Object.assign(Object.create(c), { man: { ...c.man, [s]: false }, est: { ...c.est, [s]: false }, pl: { ...c.pl, [s]: true } }) : c, note = fk ? PP.notePref(fk) : '', side = fk ? 'over' : state.side, a = analyze(p, s, side), o = p.odds?.[s]?.[side], bin = STATS[s].bin, pr = a.pj ? pSide(a.pj, side) : null;
    return `<div class="fprop"><button class="fmain" data-p="${esc(p.name)}" data-st="${s}" data-sd="${side}" data-ln="${X}"><span class="fl"><small>${bin ? (side === 'over' ? 'Sì' : 'No') : side === 'over' ? 'Over' : 'Under'}</small> <b>${bin ? '' : lineTxt(p, s)}</b> ${STATS[s].label}</span>
      <span class="fs">${lineTag(p, s)} ${o ? `quota <b>${fmt(o, 2)}</b>` : 'nessuna quota'} · L10 <b style="color:${col(a.l10)}">${pct(a.l10)}</b>${note ? `<br>${note}` : ''}</span></button>
      ${bin ? '' : barsHTML(p.logs, s, p.lines[s])}<b class="fp">${votoHTML(pr)}<small>voto</small></b>
      <button class="favBtn on" ${fk ? `data-bx="unfav" data-k="${esc(fk)}"` : `data-tiro-via="${esc(p.name + '|' + s)}"`} aria-label="Togli dai preferiti: ${esc(p.name)}, ${STATS[s].label}">★</button></div>`;
  }

  /* Shot Chart della scheda: stessi disegni, con i tiri e il riferimento scelti lì */
  const grafico = (nome, tiri, z, ref, { titoli, media, difesa }) => `<div class="smap"><figure class="tiro"><figcaption>${titoli[1]}</figcaption><p class="zdet" aria-live="polite">${riassunto(z, ref, difesa)}Tocca una zona per i dettagli.</p>${zone(nome + ': percentuali per zona', z, ref, media)}${legenda(false, difesa)}</figure><figure class="tiro"><figcaption>${titoli[0]}</figcaption>${palle(nome + ': dove si tira', tiri, z, ref)}${legenda(true, difesa)}</figure></div>`;
  document.addEventListener('click', e => {
    const zz = e.target.closest?.('[data-z]'); if (zz) { zz.closest('figure').querySelector('.zdet').textContent = zz.dataset.z; return; }
    const b = e.target.closest?.('[data-tiro-carica],[data-tiro-via]'); if (!b) return;
    const d = b.dataset;
    if (d.tiroVia) { favs = favs.filter(k => k !== d.tiroVia); saveFavs(); renderFavs(); }
    else { const p = DATA.find(x => x.name === d.tiroCarica); if (p) { stato.delete(p.name + '|' + d.n); carica(p, d.n); ridisegna(p, d.n); } }
  });
  return { carte, grafico, numeri: t => `<div class="tnum">${numeri(t)}</div>`, pulisci };
})();
