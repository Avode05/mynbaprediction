/* Tracking personale di MyNbaPrediction VNext: importazione manuale delle quote, giocate registrate, note, backup.
   Prima parte: funzioni pure (MNPTrack), usate anche dai test. Seconda parte: interfaccia (TR), solo nel browser.
   Richiede bookmakers.js ed engine.js. Nessun dato personale lascia il dispositivo: la rete serve solo a leggere i risultati ESPN. */
(root => {
  // stessa normalizzazione di scripts/update-data.mjs (chiavi di q1-cache.json)
  const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '').replace(/[^a-z]/g, '');
  const nro = v => /^\d+([.,]\d+)?$/.test(String(v ?? '').trim()) ? +String(v).trim().replace(',', '.') : null;
  const mezza = l => l != null && Number.isInteger(l * 2);
  // solo per la puntata: 1.000 e 1.000,50 sono migliaia all'italiana; ciò che è ambiguo o sbagliato (1,000, 0.500, abc) vale null
  const importo = v => {
    const t = String(v ?? '').replace(/[\s€]/g, '');
    return /^[1-9]\d{0,2}(\.\d{3})+(,\d{1,2})?$/.test(t) ? +t.replace(/\./g, '').replace(',', '.') : /^\d+([.,]\d{1,2})?$/.test(t) ? +t.replace(',', '.') : null;
  };

  const COLONNE = ['giocatore', 'partita', 'data', 'mercato', 'periodo', 'linea', 'over', 'under', 'bookmaker', 'rilevata_il'];
  const MERCATI = { punti: 'pts', rimbalzi: 'reb', assist: 'ast', pra: 'pra', pa: 'pa', pr: 'pr', ra: 'ra' };
  const SIGLE = { GSW: 'GS', NOP: 'NO', SAS: 'SA', NYK: 'NY', UTA: 'UTAH', WAS: 'WSH' };   // sigle NBA → sigle ESPN usate dall'app
  const sigla = s => SIGLE[s] || s;
  const chiaveQuota = o => [o.name, o.team, o.day, o.mk, o.line, o.book].join('|');

  // per ogni giocatore/mercato/linea/bookmaker tiene solo la rilevazione più recente
  function recenti(lista) {
    const m = new Map();
    for (const o of lista) { const k = chiaveQuota(o), x = m.get(k); if (!x || o.at > x.at) m.set(k, o); }
    return [...m.values()];
  }

  function celle(riga, sep) {
    const out = []; let c = '', q = false;
    for (let i = 0; i < riga.length; i++) {
      const ch = riga[i];
      if (ch === '"') { if (q && riga[i + 1] === '"') { c += '"'; i++; } else q = !q; }
      else if (ch === sep && !q) { out.push(c); c = ''; }
      else c += ch;
    }
    return [...out, c].map(x => x.trim());
  }

  // → { righe: [{ riga, d }] } oppure { errore }
  function leggi(testo) {
    const t = String(testo ?? '').replace(/^\ufeff/, '').trim();
    if (!t) return { errore: 'nessun dato da importare' };
    if (/^[[{]/.test(t)) {
      let j; try { j = JSON.parse(t); } catch { return { errore: 'JSON non valido' }; }
      return Array.isArray(j) ? { righe: j.map((d, i) => ({ riga: i + 1, d: d && typeof d === 'object' ? d : {} })) } : { errore: 'il JSON deve essere un elenco [ … ]' };
    }
    const r = t.split(/\r?\n/), sep = r[0].includes(';') ? ';' : ',', testa = celle(r[0], sep).map(x => x.toLowerCase());
    const manca = COLONNE.filter(c => !testa.includes(c) && c !== 'over' && c !== 'under');
    if (manca.length) return { errore: 'colonne mancanti nella prima riga: ' + manca.join(', ') };
    return { righe: r.map((x, i) => ({ riga: i + 1, x })).slice(1).filter(o => o.x.trim()).map(({ riga, x }) => {
      const c = celle(x, sep); return { riga, d: Object.fromEntries(testa.map((k, i) => [k, c[i] ?? ''])), larga: c.length !== testa.length };
    }) };
  }

  // giocatori = [{ name, team, opp, home, day }], oggi = istante attuale (Date, millisecondi o ISO)
  function parseImport(testo, { giocatori, oggi = Date.now() }) {
    const { righe, errore } = leggi(testo), scarti = [], buone = [];
    if (errore) return { ok: [], scarti: [{ riga: 1, motivo: errore }] };
    const ora = +new Date(oggi);
    for (const { riga, d, larga } of righe) {
      const no = motivo => scarti.push({ riga, motivo }), s = k => String(d[k] ?? '').trim(), low = k => s(k).toLowerCase();
      if (larga) { no('numero di colonne diverso dall\'intestazione (con il separatore virgola i decimali vanno scritti col punto)'); continue; }
      const per = low('periodo'), base = Object.hasOwn(MERCATI, low('mercato')) ? MERCATI[low('mercato')] : null;
      if (!per) { no('periodo mancante: scrivi partita oppure q1'); continue; }
      if (per !== 'partita' && per !== 'q1') { no('periodo non riconosciuto: ' + per); continue; }
      if (!base) { no('mercato non riconosciuto: ' + (s('mercato') || 'vuoto')); continue; }
      if (per === 'q1' && !['pts', 'reb', 'ast'].includes(base)) { no('mercato ' + base + ' previsto solo per la partita intera'); continue; }
      const book = root.MNP_BOOKS.trova(s('bookmaker'));
      if (!book) { no('bookmaker non presente nell\'elenco ADM dell\'app: ' + (s('bookmaker') || 'vuoto')); continue; }
      const line = nro(d.linea);
      if (!mezza(line)) { no('linea non valida (serve un multiplo di 0,5): ' + (s('linea') || 'vuota')); continue; }
      const over = s('over') ? nro(d.over) : null, under = s('under') ? nro(d.under) : null;
      if (!s('over') && !s('under')) { no('manca la quota: serve almeno over o under'); continue; }
      if ((s('over') && !(over > 1)) || (s('under') && !(under > 1))) { no('quota non valida: deve essere un numero maggiore di 1'); continue; }
      const iso = s('rilevata_il').replace(' ', 'T'), ms = /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(iso) ? Date.parse(iso) : NaN;
      if (Number.isNaN(ms)) { no('rilevata_il non valida: serve data e ora, es. 2026-12-22T18:30'); continue; }
      if (ms > ora) { no('rilevata_il è nel futuro'); continue; }
      const m = s('partita').toUpperCase().match(/^([A-Z]{2,4})\s*@\s*([A-Z]{2,4})$/), day = s('data');
      if (!m) { no('partita non valida: scrivi trasferta@casa, es. BOS@LAL'); continue; }
      if (!/^\d{4}-\d\d-\d\d$/.test(day)) { no('data non valida: scrivi la giornata NBA come AAAA-MM-GG'); continue; }
      const via = sigla(m[1]), casa = sigla(m[2]), n = norm(s('giocatore'));
      const chi = n ? giocatori.filter(p => norm(p.name) === n && p.day === day && (p.home ? p.team === casa && p.opp === via : p.team === via && p.opp === casa)) : [];
      if (chi.length !== 1) { no((chi.length ? 'giocatore ambiguo in questa partita: ' : 'giocatore non trovato con questo nome in questa partita e giornata: ') + (s('giocatore') || 'vuoto')); continue; }
      buone.push({ riga, o: { name: chi[0].name, team: chi[0].team, day, mk: base + (per === 'q1' ? '1q' : ''), period: per === 'q1' ? 'q1' : 'full', line, over, under, book, at: new Date(ms).toISOString() } });
    }
    const ok = recenti(buone.map(b => b.o));
    for (const b of buone) if (!ok.includes(b.o)) scarti.push({ riga: b.riga, motivo: 'duplicato: tenuta la rilevazione più recente' });
    return { ok, scarti: scarti.sort((a, b) => a.riga - b.riga) };
  }

  /* Risultati da un summary ESPN. Un giocatore assente da players non ha giocato;
     null = dato non affidabile (minuti a zero): la giocata resta aperta. Omonimi in `omonimi`, mai in players. */
  function esiti(sum) {
    const st = sum?.header?.competitions?.[0]?.status?.type, players = {}, nomi = {}, visti = new Set(), omonimi = [];
    for (const t of sum?.boxscore?.players || []) for (const b of t.statistics || []) for (const a of b.athletes || []) {
      const n = norm(a.athlete?.displayName);
      if (visti.has(n)) { omonimi.push(n); continue; }
      visti.add(n);
      if (a.didNotPlay || !a.stats?.length) continue;
      const v = k => { const i = b.keys.indexOf(k), x = i < 0 ? NaN : parseInt(a.stats[i], 10); return Number.isNaN(x) ? null : x; };
      const due = k => { const i = b.keys.findIndex(x => x.startsWith(k + 'Made-')), x = String(a.stats[i] ?? '').match(/^(\d+)-(\d+)$/); return x ? [+x[1], +x[2]] : [null, null]; };
      if (!v('minutes')) { players[n] = null; continue; }
      const o = { pts: v('points'), reb: v('rebounds'), ast: v('assists'), stl: v('steals'), blk: v('blocks'), tov: v('turnovers'), pf: v('fouls') };
      [o.fgm, o.fga] = due('fieldGoals'); [o.fg3, o.fg3a] = due('threePointFieldGoals'); [o.ftm, o.fta] = due('freeThrows');
      const som = (...k) => k.some(x => o[x] == null) ? null : k.reduce((s, x) => s + o[x], 0);
      Object.assign(o, { pra: som('pts', 'reb', 'ast'), pa: som('pts', 'ast'), pr: som('pts', 'reb'), ra: som('reb', 'ast'), stocks: som('stl', 'blk'), pts1q: null, reb1q: null, ast1q: null });
      players[n] = o; nomi[a.athlete.id] = n;
    }
    for (const n of omonimi) delete players[n];
    // stesse regole di parseQ1 in scripts/update-data.mjs; senza azioni del 1° quarto i valori restano null, non zero
    const q1 = (sum?.plays || []).filter(p => p.period?.number === 1);
    if (q1.length) for (const o of Object.values(players)) if (o) o.pts1q = o.reb1q = o.ast1q = 0;
    const add = (id, k, v = 1) => { const o = players[nomi[id]]; if (o) o[k] += v; };
    for (const p of q1) {
      const ids = (p.participants || []).map(x => x.athlete?.id).filter(Boolean), ty = p.type?.text || '';
      if (!ids.length) continue;
      if (/Rebound/.test(ty)) add(ids[0], 'reb1q');
      else if (ty.startsWith('Free Throw')) { if (p.scoringPlay) add(ids[0], 'pts1q', p.scoreValue || 1); }
      else if (p.shootingPlay && p.scoringPlay) {
        add(ids[0], 'pts1q', p.scoreValue || 0);
        if (ids.length > 1 && /assists/.test(p.text || '')) add(ids[1], 'ast1q');
      }
    }
    return { done: !!st?.completed && visti.size > 0, players, omonimi: [...new Set(omonimi)] };
  }

  // restituisce la giocata aggiornata; se il risultato manca o non è affidabile la lascia com'è
  function chiudi(bet, res) {
    const n = norm(bet.name);
    if (bet.esito !== 'aperta' || !res?.done || res.omonimi?.includes(n)) return bet;
    const g = res.players[n], val = g?.[bet.mk];
    if (g === undefined) return { ...bet, esito: root.MNPEngine.settle(null), val: null };
    return val == null ? bet : { ...bet, esito: root.MNPEngine.settle(val, bet.line, bet.side), val };
  }

  // profitto e roi sono null (non zero) finché non c'è almeno una giocata vinta o persa con quota e puntata
  function riepilogo(bets) {
    const conta = l => {
      const n = e => l.filter(b => b.esito === e).length;
      const soldi = l.filter(b => (b.esito === 'vinta' || b.esito === 'persa') && b.odds > 1 && b.stake > 0);
      const puntato = soldi.reduce((s, b) => s + b.stake, 0), profitto = soldi.length ? soldi.reduce((s, b) => s + (b.esito === 'vinta' ? b.stake * (b.odds - 1) : -b.stake), 0) : null;
      return { n: l.length, aperte: n('aperta'), vinte: n('vinta'), perse: n('persa'), push: n('push'), nulle: n('nulla'), conPuntata: soldi.length, puntato, profitto, roi: soldi.length ? profitto / puntato : null };
    };
    return { ...conta(bets), full: conta(bets.filter(b => b.period === 'full')), q1: conta(bets.filter(b => b.period === 'q1')) };
  }

  root.MNPTrack = { COLONNE, norm, nro, mezza, importo, recenti, parseImport, esiti, chiudi, riepilogo };
})(globalThis);

/* ---------- interfaccia ---------- */
if (typeof document !== 'undefined') window.TR = (() => {
  const T = MNPTrack, B = 'mnp-bets', N = 'mnp-note', I = 'mnp-imp', ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/';
  // contenuto del backup, con i nomi mostrati all'utente; mai mnp-key (sessione)
  const PERSONALI = { [B]: 'giocate', [N]: 'note', 'mnp-favs': 'preferiti', 'mnp-bfavs': 'quote salvate', 'mnp-wl': 'giocatori seguiti', 'mnp-storico': 'storico del modello', 'mnp-lines': 'linee tue', 'mnp-presets': 'preset', [I]: 'quote importate' };
  const OGGETTI = [N, 'mnp-lines'];   // le altre chiavi sono elenchi
  const REGISTRABILI = ['pts', 'reb', 'ast', 'pts1q', 'reb1q', 'ast1q', 'pra', 'pa', 'pr', 'ra', 'fg3', 'fg3a', 'fgm', 'fga', 'ftm', 'fta', 'stl', 'blk', 'stocks', 'tov', 'pf'];
  const ESITI = { aperta: 'Aperta', vinta: 'Vinta', persa: 'Persa', push: 'Push', nulla: 'Nulla' };
  const REGOLE = 'Push e giocate nulle vanno confermati sul regolamento del tuo bookmaker: le regole cambiano da un operatore all\'altro, anche per chi non parte o non entra nel 1° quarto. I supplementari contano per la partita intera, mai per il 1° quarto.';
  const get = (k, vuoto) => { try { const x = JSON.parse(localStorage.getItem(k)); return x && Array.isArray(x) === Array.isArray(vuoto) && typeof x === 'object' ? x : vuoto; } catch { return vuoto; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { alert('Salvataggio non riuscito: memoria del browser piena o bloccata.'); return false; } };
  const bets = () => get(B, []).filter(b => b && typeof b === 'object');
  const cambia = () => window.dispatchEvent(new Event('mnp-tr'));
  const nomeBook = k => MNP_BOOKS.lista[k]?.nome || k;
  const nomeStat = k => STATS[k]?.label || k;
  const giorno = d => String(d).split('-').reverse().join('/');
  const quando = at => new Date(at).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const avviso = (m, id) => `<p id="${id}" class="sub" role="status" style="margin-top:8px${m?.err ? ';color:var(--under)' : ''}">${m ? esc(m.t) : ''}</p>`;
  const campo = 'width:100%;padding:10px;border-radius:9px;background:var(--bg2);border:1px solid var(--line);color:var(--text);font:inherit;font-size:15px';

  let scheda = null, msgScheda = null, msgGiocate = null, imp = { testo: '', msg: null, scarti: [] }, verifica = false;
  let mod = null, dopo = '';   // mod = modulo «Modifica» aperto { id, v, prima, err }: resta qui finché non si salva o annulla; dopo = selettore a cui dare il focus al prossimo disegno

  const testo = n => n == null ? '' : String(n).replace('.', ',');
  const MODULO = 'form[data-tr="modifica"]', tasto = id => `button[data-tr="modifica"][data-tr-id="${CSS.escape(id)}"]`;
  // campi comuni a «Registra giocata» e «Modifica»; book '' = bookmaker da scegliere
  const campi = (v, at = '') => `<div class="manGrid" style="margin-top:10px">
        <label>Bookmaker<select name="book"${at}>${v.book === '' ? '<option value="" selected>Scegli…</option>' : ''}${Object.entries(MNP_BOOKS.lista).map(([b, x]) => `<option value="${b}"${b === v.book ? ' selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
        <label>Giocata<select name="side"${at}><option value="over"${v.side === 'under' ? '' : ' selected'}>Over</option><option value="under"${v.side === 'under' ? ' selected' : ''}>Under</option></select></label>
        <label>Linea<input name="line"${at} inputmode="decimal" autocomplete="off" value="${esc(v.line)}"></label>
        <label>Quota<input name="odds"${at} inputmode="decimal" autocomplete="off" placeholder="es. 1,85" value="${esc(v.odds)}"></label>
        <label>Puntata € (facoltativa)<input name="stake"${at} inputmode="decimal" autocomplete="off" value="${esc(v.stake)}"></label>
      </div>`;
  // validazione unica dei campi: { err, campo } oppure { dati }
  function valida(f, stat) {
    const no = (campo, err) => ({ campo, err }), s = k => String(f[k] ?? '').trim();
    if (!Object.hasOwn(MNP_BOOKS.lista, s('book'))) return no('book', 'Scegli un bookmaker.');
    const line = T.nro(s('line')), eLinea = controllaLinea(s('line'), stat);
    if (eLinea || !T.mezza(line)) return no('line', eLinea || 'Linea non valida: serve un multiplo di 0,5.');
    if (!s('odds')) return no('odds', 'Scrivi la quota, per esempio 1,85.');
    const odds = T.nro(s('odds')), eQuota = controllaQuota(s('odds'));
    if (eQuota || !(odds > 1)) return no('odds', eQuota || 'Quota non valida: deve essere maggiore di 1.');
    const stake = s('stake') ? T.importo(s('stake')) : null;
    if (s('stake') && !(stake > 0)) return no('stake', 'Puntata non valida: scrivi per esempio 10 oppure 1.000,50, o lascia vuoto.');
    if (stake > 1e5) return no('stake', 'Puntata troppo alta: il massimo è 100.000 €.');
    return { dati: { book: s('book'), side: f.side === 'under' ? 'under' : 'over', line, odds, stake } };
  }
  // le giocate vecchie non hanno iso: si cerca la partita nei dati caricati, altrimenti decide la giornata
  function nonIniziata(b) {
    const iso = b.iso || DATA.find(p => p.iso && p.name === b.name && usDayOf(p.iso) === b.day)?.iso;
    return iso ? Date.parse(iso) > Date.now() : b.day > usDayOf(new Date().toISOString());
  }

  // stored: tutte le rilevazioni; qui solo la più recente per ogni quota
  const vive = l => { const min = usDayOf(new Date(Date.now() - 2 * 864e5).toISOString()); return l.filter(o => o && o.day >= min && MNP_BOOKS.trova(o.book)); };
  const offers = () => T.recenti(vive(get(I, [])));

  function sheetHTML(p, stat, side) {
    const k = esc(p.name + '|' + stat), nome = esc(p.name);
    const nota = get(N, {})[p.name] || '';
    if (msgScheda && msgScheda.k !== p.name + '|' + stat) msgScheda = null;
    // linea già scritta a mano: il testo generato resta quello iniziale, così putSheet non sostituisce il campo se arrivano quote nuove
    const lk = p.name + '|' + stat, campoL = [...document.querySelectorAll('#sheet form[data-tr="bet"] input[name="line"]')].find(x => x.form.dataset.trK === lk && x.value !== x.defaultValue);
    const linea = p.lines?.[stat], si = REGISTRABILI.includes(stat) && p.iso;
    scheda = { p, stat };
    return `<div class="box"><label for="trNote"><b>Nota privata su ${nome}</b></label>
      <textarea id="trNote" data-tr="note" data-tr-k="${nome}" rows="3" maxlength="2000" style="${campo};margin-top:8px;resize:vertical">\n${esc(nota)}</textarea>
      <div class="sub">Si salva da sola, solo su questo dispositivo.</div></div>
    ${si ? `<form class="box" data-tr="bet" data-tr-k="${k}" novalidate><b>Registra giocata · ${esc(nomeStat(stat))} · ${stat.endsWith('1q') ? '1° quarto' : 'partita intera'}</b>
      <div class="sub">Tieni traccia di una giocata già fatta: l'app non punta nulla. La linea proposta è quella mostrata dall'app: scrivi quella del tuo bookmaker.</div>
      ${campi({ side, line: campoL ? campoL.defaultValue : linea == null ? '' : fmt(linea), odds: '', stake: '' }, ` data-tr-k="${k}"`)}
      <div class="manActions"><button type="submit" class="btn primary">Registra giocata</button></div>${avviso(msgScheda, 'trMsgScheda')}</form>` : ''}`;
  }

  const euro = v => (v > 0 ? '+' : '') + fmt(v, 2) + ' €';
  function kpi(titolo, r) {
    if (!r.n) return '';
    const c = (v, l) => `<div class="kpi"><b>${v}</b><small>${l}</small></div>`;
    return `<h3 style="margin-top:16px;font-size:14px">${titolo}</h3><div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(84px,1fr));border-radius:12px">${c(r.n, 'Giocate')}${c(r.aperte, 'Aperte')}${c(r.vinte, 'Vinte')}${c(r.perse, 'Perse')}${c(r.push + r.nulle, 'Push / nulle')}${c(r.conPuntata ? fmt(r.puntato, 2) + ' €' : '—', 'Puntato')}${c(r.profitto == null ? '—' : euro(r.profitto), 'Profitto')}${c(r.roi == null ? '—' : fmt(r.roi * 100) + '%', 'ROI')}</div>`;
  }

  function rigaGiocata(b) {
    const chi = esc(`${b.name}, ${nomeStat(b.mk)}`), bt = (e, t) => `<button class="btn" data-tr="esito" data-tr-id="${esc(b.id)}" data-tr-v="${e}" aria-label="${t}: ${chi}">${t}</button>`;
    return `<tr><td class="ln">${esc(giorno(b.day))}<div class="sub">${esc(b.team)}${b.opp ? (b.home ? ' in casa con ' : ' a ') + esc(b.opp) : ''}</div></td>
      <td><b>${esc(b.name)}</b><div class="sub">${esc(nomeStat(b.mk))} · ${b.period === 'q1' ? '1° quarto' : 'partita intera'}</div></td>
      <td class="ln">${b.side === 'under' ? 'Under' : 'Over'} ${fmt(b.line)}</td><td class="ln">${fmt(b.odds, 2)}<div class="sub">${esc(nomeBook(b.book))}</div></td>
      <td class="ln">${b.stake ? fmt(b.stake, 2) + ' €' : '—'}</td>
      <td><b>${ESITI[b.esito] || 'Aperta'}</b><div class="sub">${b.val != null ? 'risultato ' + esc(b.val) : ''}${b.man ? 'inserito a mano' : b.esito === 'nulla' ? 'non ha giocato: da confermare' : b.esito === 'push' ? ' · da confermare' : ''}</div></td>
      <td><div style="display:flex;flex-wrap:wrap;gap:6px">${b.esito === 'aperta' ? bt('vinta', 'Vinta') + bt('persa', 'Persa') + bt('push', 'Push') + bt('nulla', 'Nulla') : bt('aperta', 'Riapri')}<button class="btn" data-tr="modifica" data-tr-id="${esc(b.id)}" aria-label="Modifica: ${chi}">Modifica</button><button class="btn" data-tr="del" data-tr-id="${esc(b.id)}" aria-label="Elimina: ${chi}">Elimina</button></div></td></tr>`;
  }

  const moduloHTML = b => `<form class="box" data-tr="modifica" data-tr-id="${esc(b.id)}" novalidate aria-label="Modifica giocata" style="margin-top:12px"><b>Modifica giocata · ${esc(b.name)} · ${esc(nomeStat(b.mk))}</b>
      <div class="sub">${esc(giorno(b.day))} · ${b.period === 'q1' ? '1° quarto' : 'partita intera'}</div>
      ${campi(mod.v)}
      <p id="trMsgMod" class="sub" role="alert" style="margin-top:8px;color:var(--under)">${esc(mod.err)}</p>
      <div class="manActions"><button type="submit" class="btn primary">Salva modifiche</button><button type="button" class="btn" data-tr="annulla">Annulla</button></div></form>`;

  // chi chiama favHTML sostituisce subito l'HTML: appena finito si rimette il focus dov'era (o dove serve)
  function rimettiFocus() {
    const a = document.activeElement, dentro = !dopo && a?.name && a.closest(MODULO), pos = dentro && a.tagName === 'INPUT' ? [a.selectionStart, a.selectionEnd] : null;
    const sel = dopo || (dentro ? `${MODULO} [name="${a.name}"]` : ''); dopo = '';
    if (sel) queueMicrotask(() => { const x = document.querySelector(sel); x?.focus({ preventScroll: !!dentro }); if (x && pos) x.setSelectionRange(...pos); });
  }

  function favHTML() {
    const l = bets().sort((a, b) => a.day < b.day ? 1 : a.day > b.day ? -1 : a.at < b.at ? 1 : -1), r = T.riepilogo(l), o = offers();
    const inMod = mod && l.find(b => b.id === mod.id); if (!inMod) mod = null;
    rimettiFocus();
    return `<h2>Le mie giocate</h2><div class="box">
      ${l.length ? `${kpi('Partita intera', r.full)}${kpi('1° quarto', r.q1)}
        <p class="sub" style="margin-top:10px">Il ROI descrive solo le giocate chiuse con puntata inserite da te (push e nulle escluse): non prevede risultati futuri.</p>${inMod ? moduloHTML(inMod) : ''}
        <div class="bxWrap" tabindex="0" role="region" aria-label="Elenco delle giocate"><table class="bxT" style="min-width:860px"><thead><tr>${['Giornata', 'Giocatore', 'Giocata', 'Quota', 'Puntata', 'Esito', 'Azioni'].map(x => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${l.map(rigaGiocata).join('')}</tbody></table></div>
        ${r.aperte ? `<div class="manActions"><button class="btn primary" data-tr="verifica"${verifica ? ' disabled' : ''}>${verifica ? 'Verifica in corso…' : 'Verifica esiti'}</button></div>` : ''}`
      : '<p>Nessuna giocata registrata. Apri la scheda di un giocatore e usa «Registra giocata».</p>'}
      ${avviso(msgGiocate, 'trMsgGiocate')}<p class="sub" style="margin-top:8px">${REGOLE}</p></div>
    <details class="piega" ${imp.msg || imp.testo ? 'open' : ''}><summary>Importa quote dei bookmaker</summary><div class="box">
      <p>Per i mercati senza raccolta automatica, come il 1° quarto, puoi caricare le quote lette da te sul sito del bookmaker.</p>
      <p class="sub" style="margin-top:8px">Colonne: ${T.COLONNE.join('; ')}. Partita come trasferta@casa (es. BOS@LAL), data = giornata NBA negli USA (AAAA-MM-GG), mercato punti, rimbalzi o assist (solo partita intera anche pra, pa, pr, ra), periodo partita o q1, rilevata_il con data e ora (es. 2026-12-22T18:30). Se usi Excel, imposta le date come testo. Va bene anche un elenco JSON con gli stessi nomi.</p>
      <label for="trImp" style="display:block;margin:12px 0 6px"><b>Incolla CSV o JSON</b></label>
      <textarea id="trImp" data-tr="imptesto" rows="5" spellcheck="false" style="${campo};resize:vertical">\n${esc(imp.testo)}</textarea>
      <label for="trFile" style="display:block;margin:12px 0 6px"><b>Oppure scegli un file</b></label>
      <input type="file" id="trFile" data-tr="impfile" accept=".csv,.json,.txt" style="max-width:100%">
      <div class="manActions" style="flex-wrap:wrap"><button class="btn primary" data-tr="importa">Importa quote</button><button class="btn" data-tr="modello">Scarica modello CSV</button>${o.length ? '<button class="btn" data-tr="svuota">Svuota quote importate</button>' : ''}</div>
      ${avviso(imp.msg, 'trMsgImp')}
      ${imp.scarti.length ? `<p style="margin-top:8px"><b>Righe scartate</b></p><ul style="margin:6px 0 0 18px">${imp.scarti.map(s => `<li>Riga ${s.riga}: ${esc(s.motivo)}</li>`).join('')}</ul>` : ''}
      ${o.length ? `<div class="bxWrap" tabindex="0" role="region" aria-label="Quote importate"><table class="bxT"><thead><tr>${['Giornata', 'Giocatore', 'Mercato', 'Linea', 'Over', 'Under', 'Bookmaker', 'Rilevata'].map(x => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${o.map(x => `<tr><td class="ln">${esc(giorno(x.day))}</td><td><b>${esc(x.name)}</b></td><td>${esc(nomeStat(x.mk))}</td><td>${fmt(x.line)}</td><td>${x.over ? fmt(x.over, 2) : '—'}</td><td>${x.under ? fmt(x.under, 2) : '—'}</td><td>${esc(nomeBook(x.book))}</td><td class="ln">${esc(quando(x.at))}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>
    </details><details class="piega"><summary>Copia di sicurezza</summary><div class="box"><p>Questi dati restano solo in questo browser. Il file di backup contiene giocate, note, preferiti (anche quote salvate e giocatori seguiti), storico del modello, linee tue, preset e quote importate. Non contiene la chiave di accesso.</p>
      <p class="sub" style="margin-top:8px">Nel file ci sono quote private: tienilo per te e non condividerlo.</p>
      <div class="manActions"><button class="btn" data-tr="esporta">Esporta backup</button></div>
      <label for="trBackup" style="display:block;margin:12px 0 6px"><b>Ripristina da un backup</b></label>
      <input type="file" id="trBackup" data-tr="ripristina" accept=".json" style="max-width:100%"></div></details>`;
  }

  function registra(form) {
    const k = form.dataset.trK, { p, stat } = scheda, di = (t, err) => { msgScheda = { k, t, err }; const x = document.getElementById('trMsgScheda'); if (x) { x.textContent = t; x.style.color = err ? 'var(--under)' : ''; } };
    if (k !== p.name + '|' + stat) return;
    const { err, campo, dati } = valida(Object.fromEntries(new FormData(form)), stat);
    if (err) { di(err, true); form.elements[campo].focus(); return; }
    const b = { id: crypto.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2), name: p.name, team: p.team, opp: p.opp, home: !!p.home, day: usDayOf(p.iso), iso: p.iso, mk: stat, period: stat.endsWith('1q') ? 'q1' : 'full', ...dati, at: new Date().toISOString(), esito: 'aperta', val: null };
    if (bets().some(x => ['name', 'day', 'mk', 'side', 'line', 'book'].every(c => x[c] === b[c])) && !confirm('Hai già registrato una giocata uguale: stesso giocatore, giornata, mercato, linea e bookmaker. Registrarla di nuovo?')) return di('Giocata non registrata: ce n\'è già una uguale in Preferiti.', true);
    if (!put(B, [...bets(), b])) return;
    form.elements.odds.value = form.elements.stake.value = '';
    di(`Giocata registrata${b.stake ? ` con puntata di ${fmt(b.stake, 2)} €` : ''}: la trovi in Preferiti.`); cambia();
  }

  function apriModifica(id) {
    const b = bets().find(x => x.id === id); if (!b) return;
    if (mod && mod.id !== id && JSON.stringify(mod.v) !== mod.prima && !confirm('Hai modifiche non salvate su un\'altra giocata. Vuoi perderle?')) return;
    if (mod?.id !== id) {
      const v = { book: Object.hasOwn(MNP_BOOKS.lista, b.book) ? b.book : '', side: b.side === 'under' ? 'under' : 'over', line: testo(b.line), odds: testo(b.odds), stake: testo(b.stake) };
      mod = { id, v, prima: JSON.stringify(v), err: '' };
    }
    dopo = MODULO + ' [name="book"]'; cambia();
  }
  function salvaModifica(form) {
    if (!mod || form.dataset.trId !== mod.id) return;
    const id = mod.id, no = (t, campo) => { mod.err = t; const x = document.getElementById('trMsgMod'); if (x) x.textContent = t; if (campo) form.elements[campo].focus(); };
    for (const k of Object.keys(mod.v)) mod.v[k] = form.elements[k].value;
    const b = bets().find(x => x.id === id); if (!b) return no('Questa giocata non esiste più.');
    const { err, campo, dati } = valida(mod.v, b.mk); if (err) return no(err, campo);
    const nuova = { ...b, ...dati };
    if (b.esito !== 'aperta' && b.val != null && !b.man) nuova.esito = MNPEngine.settle(b.val, nuova.line, nuova.side);   // l'esito messo a mano resta
    if (bets().some(x => x.id !== id && ['name', 'day', 'mk', 'side', 'line', 'book'].every(c => x[c] === nuova[c])) && !confirm('Così diventa uguale a un\'altra giocata già registrata. Salvare comunque?')) return;
    if (!put(B, bets().map(x => x.id === id ? nuova : x))) return;
    mod = null; dopo = tasto(id);
    msgGiocate = { t: `Modifiche salvate${nuova.stake ? `, puntata di ${fmt(nuova.stake, 2)} €` : ''}.${nuova.esito !== b.esito ? ` Nuovo esito: ${ESITI[nuova.esito]}.` : ''}` };
    cambia();
  }
  function segna(d) {
    const b = bets().find(x => x.id === d.trId); if (!b) return;
    if (['vinta', 'persa', 'push'].includes(d.trV) && nonIniziata(b) && !confirm(`La partita non risulta ancora iniziata. Segnare comunque la giocata come ${ESITI[d.trV]}?`)) return;
    if (put(B, bets().map(x => x.id === d.trId ? { ...x, esito: d.trV, man: d.trV !== 'aperta', val: null } : x))) cambia();
  }

  function importa(testo) {
    const giocatori = DATA.filter(p => p.iso).map(p => ({ name: p.name, team: p.team, opp: p.opp, home: p.home, day: usDayOf(p.iso) }));
    const r = T.parseImport(testo, { giocatori, oggi: Date.now() }), uguali = new Set();
    // le rilevazioni precedenti non si sovrascrivono: si toglie solo ciò che è identico
    const tutte = [...get(I, []), ...r.ok].filter(o => { const k = JSON.stringify(o); return !uguali.has(k) && uguali.add(k); });
    if (r.ok.length && !put(I, tutte)) return;
    imp = { testo: r.scarti.length ? testo : '', scarti: r.scarti, msg: { t: `Quote importate: ${r.ok.length}. Righe scartate: ${r.scarti.length}.`, err: !r.ok.length } };
    cambia();
  }

  async function verificaEsiti() {
    if (verifica) return;
    verifica = true; msgGiocate = null; cambia();
    const J = async u => { const r = await fetch(ESPN + u, { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); return r.json(); };
    const aperte = bets().filter(b => b.esito === 'aperta'), perId = {}, summary = {}; let errori = 0;
    for (const day of new Set(aperte.map(b => b.day))) {
      try {
        const ev = (await J('scoreboard?dates=' + String(day).replace(/\D/g, ''))).events || [];
        for (const b of aperte.filter(x => x.day === day)) {
          const e = ev.find(x => { const t = x.competitions[0].competitors.map(c => c.team.abbreviation); return t.includes(b.team) && t.includes(b.opp); });
          if (e?.competitions[0].status.type.completed) perId[b.id] = e.id;
        }
      } catch { errori++; }
    }
    for (const id of new Set(Object.values(perId))) try { summary[id] = T.esiti(await J('summary?event=' + id)); } catch { errori++; }
    let chiuse = 0;   // si rilegge l'elenco: può essere cambiato durante l'attesa
    const nuove = bets().map(b => { const x = perId[b.id] ? T.chiudi(b, summary[perId[b.id]]) : b; if (x !== b) chiuse++; return x; });
    const salvate = !chiuse || put(B, nuove), restano = (salvate ? nuove : bets()).filter(b => b.esito === 'aperta').length;
    verifica = false;
    msgGiocate = { t: `Giocate chiuse: ${salvate ? chiuse : 0}. Ancora aperte: ${restano}.${errori ? ' Alcuni risultati ESPN non sono stati letti: riprova più tardi.' : restano ? ' Restano aperte se la partita non è finita o il dato manca: puoi inserire l\'esito a mano.' : ''}`, err: errori > 0 };
    cambia();
  }

  function scarica(nome, testo, tipo) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([testo], { type: tipo })); a.download = nome;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  /* Convalida del backup, una voce alla volta: il contenuto finisce nell'HTML dell'app.
     Gli stessi controlli filtrano l'esportazione, così un file prodotto dall'app è sempre ripristinabile. */
  const og = x => !!x && typeof x === 'object' && !Array.isArray(x), num = Number.isFinite, opz = (x, f) => x == null || f(x), str = x => typeof x === 'string';
  const testi = (o, ...c) => og(o) && c.every(x => str(o[x])), quotaOk = x => opz(x, y => num(y) && y > 1), lineaOk = x => num(x) && x > 0 && T.mezza(x);
  const siglaOk = x => str(x) && /^[A-Z]{2,4}$/.test(x), statOk = x => str(x) && Object.hasOwn(STATS, x), nomeOk = x => str(x) && !/[<>"]/.test(x);
  const dataOk = x => str(x) && /^\d{4}-\d\d-\d\d(T[\d:.]+(Z|[+-]\d\d:?\d\d)?)?$/.test(x) && !Number.isNaN(Date.parse(x)), giornoOk = x => dataOk(x) && x.length === 10;
  const semplice = x => x == null || typeof x === 'boolean' || num(x) || (str(x) ? !/[<>"'`]/.test(x) : typeof x === 'object' && Object.entries(x).every(([k, v]) => semplice(k) && semplice(v)));   // valori dei filtri: niente caratteri da HTML
  const VOCI = {
    [B]: b => testi(b, 'id', 'name', 'team', 'day', 'mk') && ['full', 'q1'].includes(b.period) && num(b.line) && T.mezza(b.line) && num(b.odds) && b.odds > 1 && opz(b.stake, x => num(x) && x > 0) && str(b.esito) && Object.hasOwn(ESITI, b.esito) && opz(b.val, num) && opz(b.iso, dataOk),
    [N]: str,
    'mnp-favs': x => str(x) && statOk(x.split('|')[1]),
    'mnp-wl': x => testi(x, 'n') && opz(x.t, str),
    // quota null = rilevazione con il solo Under
    'mnp-bfavs': x => testi(x, 'k', 'name', 'market') && num(x.line) && T.mezza(x.line) && opz(x.event, str)
      && opz(x.snap, s => num(s.at) && og(s.offers) && Object.values(s.offers).every(o => Array.isArray(o) && o.every(y => Array.isArray(y) && opz(y[1], num)))),
    'mnp-storico': n => og(n) && giornoOk(n.d) && num(n.prima) && Array.isArray(n.picks) && n.picks.every(x => og(x) && nomeOk(x.name) && siglaOk(x.team) && siglaOk(x.opp) && statOk(x.s) && [x.X, x.pr, x.odd].every(num) && opz(x.val, num) && ['attesa', 'vinta', 'persa', 'push', 'nulla'].includes(x.esito)),
    'mnp-lines': (m, k) => k.split('|').length === 3 && og(m) && lineaOk(m.line) && quotaOk(m.over) && quotaOk(m.under),
    'mnp-presets': x => testi(x, 'name') && og(x.f) && semplice(x.f) && statOk(x.mk) && opz(x.sort, y => str(y) && semplice(y)) && opz(x.q, str) && opz(x.game, y => (str(y) || num(y)) && semplice(y))
      && opz(x.gf, y => og(y) && semplice(y)) && opz(x.onoff, y => og(y) && Object.entries(y).every(([n, v]) => nomeOk(n) && (v === 'with' || v === 'without'))) && [x.realOnly, x.over, x.dir].every(y => typeof y !== 'object' || y === null ? semplice(y) : false),
    [I]: o => og(o) && nomeOk(o.name) && siglaOk(o.team) && giornoOk(o.day) && statOk(o.mk) && o.period === (o.mk.endsWith('1q') ? 'q1' : 'full') && lineaOk(o.line) && quotaOk(o.over) && quotaOk(o.under) && str(o.book) && !!MNP_BOOKS.trova(o.book) && dataOk(o.at)
  };
  const quante = v => Array.isArray(v) ? v.length : Object.keys(v).length;
  const giusto = (k, v) => OGGETTI.includes(k) ? og(v) && Object.entries(v).every(([n, x]) => VOCI[k](x, n)) : Array.isArray(v) && v.every(x => VOCI[k](x));

  function esporta() {
    let fuori = 0; const dati = {};
    for (const k of Object.keys(PERSONALI)) {
      const v = get(k, OGGETTI.includes(k) ? {} : []);
      dati[k] = Array.isArray(v) ? v.filter(x => VOCI[k](x)) : Object.fromEntries(Object.entries(v).filter(([n, x]) => VOCI[k](x, n)));
      fuori += quante(v) - quante(dati[k]);
    }
    scarica('mynbaprediction-backup-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify({ app: 'mnp-backup', v: 1, creato: new Date().toISOString(), dati }, null, 1), 'application/json');
    if (fuori) alert(`Backup creato. Voci non valide lasciate fuori dal file: ${fuori}. Nel browser non è cambiato nulla.`);
  }
  function ripristina(testo) {
    let d; try { d = JSON.parse(testo); } catch { d = null; }
    const chiavi = d?.app === 'mnp-backup' && og(d.dati) ? Object.keys(PERSONALI).filter(k => Object.hasOwn(d.dati, k)) : [], male = chiavi.filter(k => !giusto(k, d.dati[k]));
    if (!chiavi.length || male.length) return alert(`Il file non è un backup valido di MyNbaPrediction${male.length ? ' (dati non validi: ' + male.map(k => PERSONALI[k]).join(', ') + ')' : ''}. Non è stato modificato nulla.`);
    const elenco = chiavi.map(k => `${PERSONALI[k]} (${quante(d.dati[k])})`).join(', ');
    if (!confirm(`Il backup sostituisce questi dati in questo browser: ${elenco}. Il resto non cambia. Continuare?`)) return;
    const prima = chiavi.map(k => [k, localStorage.getItem(k)]);
    if (!chiavi.every(k => put(k, d.dati[k]))) { prima.forEach(([k, v]) => v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v)); return; }
    try { sessionStorage.setItem('mnp-ripristino', `Backup ripristinato: ${elenco}.`); } catch { /* il messaggio è facoltativo */ }
    location.reload();   // l'app legge i preferiti solo all'avvio
  }
  // Excel in italiano salva spesso i CSV in windows-1252: senza questo i nomi accentati non corrisponderebbero
  const leggiFile = async f => { const b = await f.arrayBuffer(); try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); } };

  const AZIONI = {
    esito: segna,
    modifica: d => apriModifica(d.trId),
    annulla: () => { if (mod) dopo = tasto(mod.id); mod = null; cambia(); },
    del: d => { if (confirm('Eliminare questa giocata? Non si può annullare.') && put(B, bets().filter(b => b.id !== d.trId))) cambia(); },
    verifica: verificaEsiti,
    importa: () => importa(imp.testo),
    modello: () => scarica('modello-quote.csv', '\ufeff' + T.COLONNE.join(';') + '\r\n', 'text/csv'),
    svuota: () => { if (confirm('Eliminare tutte le quote importate?') && put(I, [])) { imp = { testo: imp.testo, scarti: [], msg: { t: 'Quote importate eliminate.' } }; cambia(); } },
    esporta
  };
  document.addEventListener('click', e => { const t = e.target.closest?.('button[data-tr]'); if (t) AZIONI[t.dataset.tr]?.(t.dataset); });
  document.addEventListener('submit', e => { const f = { bet: registra, modifica: salvaModifica }[e.target.dataset.tr]; if (f) { e.preventDefault(); f(e.target); } });
  document.addEventListener('input', e => {
    const t = e.target, a = t.dataset?.tr;
    if (mod && t.name && t.closest?.(MODULO)) mod.v[t.name] = t.value;
    if (a === 'imptesto') imp.testo = t.value;
    if (a === 'note') { const n = get(N, {}); if (t.value.trim()) n[t.dataset.trK] = t.value; else delete n[t.dataset.trK]; if (put(N, n)) t.defaultValue = n[t.dataset.trK] || ''; }   // il testo iniziale segue quello salvato: putSheet lascia il campo com'è
  });
  document.addEventListener('change', async e => {
    const t = e.target, a = t.dataset?.tr, f = t.files?.[0];
    if (!f || (a !== 'impfile' && a !== 'ripristina')) return;
    let testo; try { testo = await leggiFile(f); } catch { alert('File non leggibile.'); return; }
    t.value = '';
    if (a === 'impfile') importa(testo); else ripristina(testo);
  });

  return { offers, sheetHTML, favHTML };
})();
