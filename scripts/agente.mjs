// Agente Telegram di MyNbaPrediction (gira nella GitHub Action ogni ~20 minuti).
// - Prima delle partite manda le giocate del giorno (regole dell'esperimento, max N) con i pulsanti
//   "Ho puntato" / "Salto". Le giocate confermate finiscono in bankroll.json.
// - Segna gli esiti dai box score (defense-cache.json) e la mattina manda esiti e saldo.
// - Risponde ai comandi (/aiuto per l'elenco). Nessun modello AI: solo numeri.
// NON piazza scommesse: la puntata la fai tu sul sito del bookmaker.
//
// Secret necessario: TELEGRAM_BOT_TOKEN (da @BotFather). La chat si registra da sola con /start
// (solo la prima chat: le altre vengono ignorate). Facoltativo: TELEGRAM_CHAT_ID per fissarla.
// Prove in locale: TG_MOCK=file.json (finti messaggi, niente rete), AG_NOW=data ISO.
import { readFile, writeFile } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const P = f => new URL(f, ROOT);
const TOKEN = process.env.TELEGRAM_BOT_TOKEN, MOCK = process.env.TG_MOCK;
const NOW = process.env.AG_NOW ? Date.parse(process.env.AG_NOW) : Date.now();
if (!TOKEN && !MOCK) { console.log('Agente: TELEGRAM_BOT_TOKEN non impostato, salto.'); process.exit(0); }

const rj = async (f, d) => { try { return JSON.parse(await readFile(P(f), 'utf8')); } catch { return d; } };
const wj = (f, o) => writeFile(P(f), JSON.stringify(o, null, 1) + '\n');

// ---------- Telegram ----------
const mock = MOCK ? JSON.parse(await readFile(MOCK, 'utf8')) : null;
async function tg(method, params = {}) {
  if (mock) {
    (mock.calls ||= []).push({ method, params });
    if (method === 'getUpdates') return (mock.updates || []).filter(u => u.update_id >= (params.offset || 0));
    return { message_id: 5000 + mock.calls.length };
  }
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params),
  });
  const j = await r.json();
  if (!j.ok) throw new Error(`${method}: ${j.description}`);
  return j.result;
}

// ---------- utilità ----------
const fmt = (n, d = 1) => Number(n).toFixed(d).replace('.', ',');
const euro = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), 2) + ' €';
const h = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const usDay = t => new Date(t - 5 * 3600e3).toISOString().slice(0, 10);       // data USA (ET)
const itDay = d => d.split('-').reverse().slice(0, 2).join('/');
const itTime = iso => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
const ymd = (day, add) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + add); return d.toISOString().slice(0, 10).replace(/-/g, ''); };
const STAT_IT = { pts: 'punti', reb: 'rimbalzi', ast: 'assist', fg3: 'triple', ftm: 'tiri liberi segnati', fta: 'tiri liberi tentati', fga: 'tiri dal campo tentati', pra: 'punti+rimb.+assist', pr: 'punti+rimbalzi', pa: 'punti+assist', ra: 'rimbalzi+assist' };
const COMBO = { pra: ['pts', 'reb', 'ast'], pr: ['pts', 'reb'], pa: ['pts', 'ast'], ra: ['reb', 'ast'] };
const BOX = { pts: 4, reb: 5, ast: 6, fg3: 7, ftm: 11, fta: 12, fga: 13 };   // defense-cache: [nome, squadra, ruolo, min, pts, reb, ast, triple, ...]
const LOG = { pts: 5, reb: 6, ast: 7, fg3: 8, ftm: 15, fta: 16, fga: 17 };   // data.json logs: [id, data, avv, casa, min, pts, reb, ast, triple, ...]
const val = (row, s, I) => I[s] !== undefined ? row[I[s]] : COMBO[s].reduce((a, k) => a + row[I[k]], 0);

// ---------- dati ----------
const st = await rj('agente-stato.json', { offset: 0, chatId: null, inviati: {}, report: {}, chiavi: {}, creato: null });
st.chiavi ||= {}; st.ultimi ||= {};
st.creato ||= usDay(NOW);
const BK = await rj('bankroll.json', { start: 0, unit: 1, maxDay: 3, seq: 0, bets: [] });
const exp = await rj('esperimento.json', { giocate: [], giornate: {} });
const data = await rj('data.json', { players: [], games: [] });
const cache = (await rj('defense-cache.json', {})).games || {};
const oc = await rj('odds-cache.json', null);
if (process.env.TELEGRAM_CHAT_ID) st.chatId = Number(process.env.TELEGRAM_CHAT_ID);

const pl = b => b.status === 'vinta' ? b.stake * (b.odd - 1) : b.status === 'persa' ? -b.stake : 0;
const bankNow = () => BK.start + BK.bets.reduce((a, b) => a + pl(b), 0);
const stakeNow = () => BK.start ? Math.max(0.5, Math.round(bankNow() * BK.unit / 100 * 2) / 2) : null;
const send = (text, extra = {}) => st.chatId ? tg('sendMessage', { chat_id: st.chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra }) : null;
let cambiato = false;

// ---------- 1) esiti automatici del bankroll ----------
const perSquadra = {};
for (const g of Object.values(cache)) for (const t of Object.keys(g.tm || {})) (perSquadra[t + '|' + g.d] ||= []).push(g);
for (const b of BK.bets) {
  if (b.status !== 'attesa') continue;
  const partite = [ymd(b.day, 0), ymd(b.day, 1)].flatMap(d => perSquadra[b.team + '|' + d] || []);
  if (!partite.length) continue;
  const row = partite.flatMap(g => g.p).find(r => r[0] === b.name && r[1] === b.team);
  if (!row) { b.status = 'annullata'; delete b.value; }
  else { b.value = val(row, b.s, BOX); b.status = b.value > b.X ? 'vinta' : 'persa'; }
  b.auto = true; cambiato = true;
}

// ---------- giocate del giorno (dalle regole dell'esperimento) ----------
const oggi = usDay(NOW);
function giocateDi(day) {
  return exp.giocate.filter(x => x.giornata === day)
    .sort((a, b) => b.prob * b.quota - a.prob * a.quota || b.prob - a.prob)
    .slice(0, BK.maxDay || 3);
}
function inizio(x) {
  const g = (data.games || []).find(g => g.home === x.squadra || g.away === x.squadra);
  return g ? Date.parse(g.time) : null;
}
function oraPartita(x) {
  const g = (data.games || []).find(g => g.home === x.squadra || g.away === x.squadra);
  return g ? itTime(g.time) : null;
}
function forma(x) {
  const p = (data.players || []).find(p => p.name === x.giocatore && p.team === x.squadra);
  if (!p || !p.logs?.length) return null;
  const l10 = p.logs.slice(0, 10).map(a => val(a, x.stat, LOG));
  return { sopra: l10.filter(v => v > x.linea).length, n: l10.length, media: l10.reduce((a, v) => a + v, 0) / l10.length, min: p.logs.slice(0, 10).reduce((a, g) => a + (g[4] || 0), 0) / Math.min(10, p.logs.length) };
}
const key = (day, x) => `${day}|${x.giocatore}|${x.stat}|${x.linea}`;
const bkKey = b => `${b.day}|${b.name}|${b.s}|${b.X}`;
function testoGiocata(x, i) {
  const f = forma(x), ora = oraPartita(x);
  return `<b>${i + 1}) ${h(x.giocatore)}</b> (${x.squadra} vs ${x.avversario}${ora ? ' · ore ' + ora : ''})\n` +
    `Over <b>${fmt(x.linea)}</b> ${STAT_IT[x.stat] || x.stat} · quota <b>${fmt(x.quota, 2)}</b>\n` +
    `Probabilità app ${fmt(x.prob)}% · mercato ${x.mercato != null ? fmt(x.mercato) + '%' : '—'} · pareggio ${fmt(100 / x.quota)}%` +
    (f ? `\nUltime ${f.n}: sopra ${f.sopra}/${f.n} · media ${fmt(f.media)} · ${fmt(f.min, 0)} minuti` : '');
}
const PASSATE = ['☀️ Giocate del mattino', '🌇 Aggiornamento del pomeriggio', '🌙 Ultimo aggiornamento'];
async function mandaGiocate(day, forza = false, pass = 'x') {
  const lista = giocateDi(day).filter(x => !inizio(x) || inizio(x) > NOW), stake = stakeNow();
  const prima = st.ultimi[day] || {}, titolo = PASSATE[pass] || '🏀 Giocate di stasera';
  if (!forza) { st.inviati[day] ||= {}; st.inviati[day][pass] = new Date(NOW).toISOString(); }
  if (!lista.length) { await send(`${titolo} <b>(${itDay(day)})</b>: nessuna giocata rispetta le regole. Meglio non forzare.`); return; }
  const via = Object.keys(prima).filter(k => !lista.some(x => key(day, x) === k));
  await send(`${titolo} <b>(${itDay(day)})</b>\n` +
    (stake ? `Bankroll ${fmt(bankNow(), 2)} € · puntata consigliata <b>${fmt(stake, 2)} €</b> (${fmt(BK.unit)}%)` : '⚠️ Imposta il bankroll con /bankroll 300 (il tuo importo) per avere la puntata consigliata.') +
    (via.length ? `\n➖ Non più consigliate: ${via.map(k => h(k.split('|')[1])).join(', ')}` : '') +
    `\nPremi ✅ solo DOPO aver puntato davvero sul tuo bookmaker. Nessuna giocata è sicura · 18+`);
  (st.chiavi[day] ||= {})[pass] = lista.map(x => ({ k: key(day, x), x })); // copia delle giocate di questo messaggio: i pulsanti valgono anche se dopo la lista cambia
  for (const [i, x] of lista.entries()) {
    const gia = BK.bets.find(b => bkKey(b) === key(day, x)), k = key(day, x);
    const novita = !Object.keys(prima).length ? '' : !(k in prima) ? '🆕 ' : prima[k] !== x.quota ? `🔄 quota era ${fmt(prima[k], 2)} · ` : '';
    await send((novita ? novita + '\n' : '') + testoGiocata(x, i) + (gia ? `\n✔ Già nel bankroll (#${gia.n})` : ''), gia ? {} : {
      reply_markup: { inline_keyboard: [[{ text: `✅ Ho puntato${stake ? ' ' + fmt(stake, 2) + ' €' : ''}`, callback_data: `p|${day}|${pass}|${i}` }, { text: '⏭ Salto', callback_data: `s|${day}|${pass}|${i}` }]] },
    });
  }
  st.ultimi[day] = Object.fromEntries(lista.map(x => [key(day, x), x.quota]));
}
function riepilogo() {
  const dec = BK.bets.filter(b => b.status === 'vinta' || b.status === 'persa');
  const w = dec.filter(b => b.status === 'vinta').length, staked = dec.reduce((a, b) => a + b.stake, 0), prof = dec.reduce((a, b) => a + pl(b), 0);
  const att = BK.bets.filter(b => b.status === 'attesa').length;
  return `💰 Bankroll <b>${fmt(bankNow(), 2)} €</b> (iniziale ${fmt(BK.start, 2)} €)\n` +
    `Profitto ${euro(prof)}${staked ? ` · yield ${prof >= 0 ? '+' : ''}${fmt(prof / staked * 100)}%` : ''}\n` +
    `Vinte ${w} su ${dec.length}${dec.length ? ` (${fmt(w / dec.length * 100)}%, pareggio ${fmt(dec.reduce((a, b) => a + 1 / b.odd, 0) / dec.length * 100)}%)` : ''} · in attesa ${att}` +
    (dec.length < 100 ? `\n<i>Meno di 100 giocate: il risultato dipende soprattutto dalla fortuna.</i>` : '');
}
const rigaBet = b => `#${b.n} ${h(b.name)} Over ${fmt(b.X)} ${STAT_IT[b.s] || b.s} @ ${fmt(b.odd, 2)} · ${fmt(b.stake, 2)} € → ` +
  (b.status === 'attesa' ? 'in attesa' : b.status === 'annullata' ? 'annullata' : `${b.status === 'vinta' ? '✅' : '❌'} ${euro(pl(b))}${b.value != null ? ` (fatto ${b.value})` : ''}`);
const AIUTO = `<b>Comandi</b>
/oggi – giocate di stasera con i pulsanti
/perche 1 – dettagli della giocata 1 di stasera
/saldo – bankroll e statistiche
/storico – ultime 10 giocate
/esperimento – risultati dell'esperimento soldi finti
/bankroll 300 – imposta il bankroll iniziale
/unita 1 – puntata in % del bankroll (0,5–2)
/max 3 – massimo giocate al giorno
/modifica 4 1,85 3 – giocata #4: quota 1,85 e puntata 3 €
/esito 4 vinta – correggi l'esito (vinta, persa, annullata, attesa)
/elimina 4 – togli la giocata #4
<i>Rispondo ogni ~20 minuti (gira su GitHub). Non punto al posto tuo.</i>`;

// ---------- 2) messaggi e pulsanti ricevuti ----------
const num = s => { const x = parseFloat(String(s).replace(',', '.')); return isFinite(x) ? x : null; };
let updates = [];
try { updates = await tg('getUpdates', { offset: st.offset, timeout: 0, allowed_updates: ['message', 'callback_query'] }); }
catch (e) { console.log('Agente: getUpdates non riuscito:', e.message); }
for (const u of updates) {
  st.offset = u.update_id + 1; cambiato = true;
  const chat = u.message?.chat?.id ?? u.callback_query?.message?.chat?.id;
  if (!st.chatId && u.message?.text?.startsWith('/start')) {
    st.chatId = chat;
    await send(`👋 Ciao! Questa chat è registrata: riceverai qui le giocate, gli esiti e il saldo.\n\n${AIUTO}`);
    continue;
  }
  if (chat !== st.chatId) continue; // bot privato: ignora le altre chat
  if (u.callback_query) {
    const q = u.callback_query, [azione, day, pass, i] = q.data.split('|'), e = st.chiavi[day]?.[pass]?.[+i], x = e && (exp.giocate.find(y => y.giornata === day && key(day, y) === e.k) || e.x);
    let risposta = 'Giocata non trovata';
    if (x && azione === 'p') {
      const gia = BK.bets.find(b => bkKey(b) === key(day, x));
      if (gia) risposta = `Già registrata (#${gia.n})`;
      else if (BK.bets.filter(b => b.day === day).length >= BK.maxDay) risposta = `Limite di ${BK.maxDay} giocate al giorno`;
      else {
        const b = { id: `${Date.now()}-${BK.seq + 1}`, n: ++BK.seq, day, name: x.giocatore, team: x.squadra, opp: x.avversario, s: x.stat, X: x.linea,
          odd: x.quota, stake: stakeNow() || x.puntata, status: 'attesa', added: new Date(NOW).toISOString(), via: 'telegram' };
        BK.bets.push(b); risposta = `Registrata #${b.n}: ${fmt(b.stake, 2)} € @ ${fmt(b.odd, 2)}`;
        await tg('editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
        await send(`✅ ${risposta}. Quota o puntata diversa? Scrivi /modifica ${b.n} quota puntata (es. /modifica ${b.n} 1,85 ${fmt(b.stake, 0)})`);
      }
    } else if (x && azione === 's') {
      risposta = 'Saltata';
      await tg('editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    }
    await tg('answerCallbackQuery', { callback_query_id: q.id, text: risposta }).catch(() => {});
    continue;
  }
  const t = (u.message?.text || '').trim(), [cmd0, ...arg] = t.split(/\s+/), cmd = cmd0.toLowerCase().replace(/@.*/, '');
  const trova = n => BK.bets.find(b => b.n === Number(n));
  if (cmd === '/start' || cmd === '/aiuto' || cmd === '/help') await send(AIUTO);
  else if (cmd === '/oggi') await mandaGiocate(oggi, true);
  else if (cmd === '/perche') {
    const x = giocateDi(oggi)[(+arg[0] || 1) - 1];
    if (!x) await send('Nessuna giocata con quel numero stasera. Scrivi /oggi.');
    else {
      const f = forma(x), sopra = f ? f.sopra / f.n * 100 : null;
      await send(testoGiocata(x, (+arg[0] || 1) - 1) + `\n\n<b>Perché è stata scelta</b>\n` +
        `• Passa i filtri dei Consigli AI (linea di ${x.bookmaker || '≥3'} bookmaker, minuti stabili, non in dubbio)\n` +
        `• Probabilità app ${fmt(x.prob)}% ≥ 57% (metà modello statistico, metà quote del mercato)\n` +
        `• Quota ${fmt(x.quota, 2)}: per andare in pari serve vincere il ${fmt(100 / x.quota)}%\n` +
        (sopra != null ? `• Forma: sopra la linea in ${f.sopra} delle ultime ${f.n} (${fmt(sopra, 0)}%)\n` : '') +
        `<i>Attenzione: nel test sulle settimane passate il modello ha sovrastimato le probabilità.</i>`);
    }
  }
  else if (cmd === '/saldo') await send(BK.start ? riepilogo() : 'Bankroll non impostato. Scrivi /bankroll seguito dal tuo importo, es. /bankroll 300');
  else if (cmd === '/storico') { const l = [...BK.bets].sort((a, b) => b.n - a.n).slice(0, 10); await send(l.length ? '<b>Ultime giocate</b>\n' + l.map(rigaBet).join('\n') : 'Nessuna giocata ancora.'); }
  else if (cmd === '/esperimento') {
    const R = exp.riepilogo || {};
    await send(`🧪 <b>Esperimento soldi finti</b> (regole fisse dal 6/12)\nGiocate decise ${R.decise || 0} su 300 necessarie\n` +
      (R.decise ? `Vinte ${fmt(R.percVinte)}% (pareggio ${fmt(R.pareggio)}%) · saldo ${euro(R.saldo)} · ROI ${fmt(R.roi)}%` : 'Ancora nessun esito.'));
  }
  else if (cmd === '/bankroll') { const v = num(arg[0]); if (v > 0) { BK.start = Math.round(v * 100) / 100; await send(`Bankroll iniziale impostato a ${fmt(BK.start, 2)} €. Puntata consigliata ${fmt(stakeNow(), 2)} € (${fmt(BK.unit)}%).`); } else await send('Scrivi l\'importo, es. /bankroll 300'); }
  else if (cmd === '/unita') { const v = num(arg[0]); if (v >= 0.25 && v <= 5) { BK.unit = v; await send(`Puntata impostata al ${fmt(v)}% del bankroll${BK.start ? ` = ${fmt(stakeNow(), 2)} €` : ''}.${v > 2 ? '\n⚠️ Sopra il 2% il rischio di svuotare il bankroll cresce molto.' : ''}`); } else await send('Scrivi una percentuale tra 0,25 e 5, es. /unita 1'); }
  else if (cmd === '/max') { const v = Math.round(num(arg[0])); if (v >= 1 && v <= 10) { BK.maxDay = v; await send(`Massimo ${v} giocate al giorno.`); } else await send('Scrivi un numero tra 1 e 10, es. /max 3'); }
  else if (cmd === '/modifica') {
    const b = trova(arg[0]), q = num(arg[1]), s = num(arg[2]);
    if (!b || !(q > 1)) await send('Uso: /modifica numero quota [puntata], es. /modifica 4 1,85 3');
    else { b.odd = q; if (s > 0) b.stake = s; await send('Aggiornata: ' + rigaBet(b)); }
  }
  else if (cmd === '/esito') {
    const b = trova(arg[0]), e = (arg[1] || '').toLowerCase();
    if (!b || !['vinta', 'persa', 'annullata', 'attesa'].includes(e)) await send('Uso: /esito numero vinta|persa|annullata|attesa');
    else { b.status = e; b.auto = false; delete b.value; await send('Aggiornata: ' + rigaBet(b)); }
  }
  else if (cmd === '/elimina') { const b = trova(arg[0]); if (!b) await send('Uso: /elimina numero'); else { BK.bets = BK.bets.filter(x => x !== b); await send(`Eliminata la giocata #${b.n}.`); } }
  else await send('Non ho capito. Scrivi /aiuto per i comandi. (Non uso un modello AI: rispondo solo ai comandi.)');
}

// ---------- 3) giocate dopo ogni passata delle quote (10, 16 e 21 italiane) ----------
// si mandano quando l'esperimento ha registrato le giocate DOPO la passata delle quote di oggi
const gg = exp.giornate?.[oggi];
if (st.chatId && gg?.registrata && oc?.day === oggi) {
  const pass = oc.pass ?? (oc.eve ? 2 : 0);
  if (typeof st.inviati[oggi] !== 'object' || st.inviati[oggi].at) st.inviati[oggi] = {}; // vecchio formato
  if (!st.inviati[oggi][pass] && Date.parse(gg.registrata) >= Date.parse(oc.at)) { await mandaGiocate(oggi, false, pass); cambiato = true; }
}

// ---------- 4) esiti e saldo della giornata precedente ----------
if (st.chatId) {
  const giorni = [...new Set([...BK.bets.map(b => b.day), ...exp.giocate.map(x => x.giornata)])]
    .filter(d => d < oggi && d >= st.creato && !st.report[d]).sort();
  for (const d of giorni) {
    const mie = BK.bets.filter(b => b.day === d), sp = exp.giocate.filter(x => x.giornata === d);
    if (mie.some(b => b.status === 'attesa') || sp.some(x => x.esito === 'attesa')) continue; // esiti non ancora arrivati
    const dayPL = mie.reduce((a, b) => a + pl(b), 0), expPL = sp.reduce((a, x) => a + (x.risultato || 0), 0);
    await send(`📊 <b>Esiti del ${itDay(d)}</b>\n` +
      (mie.length ? mie.map(rigaBet).join('\n') + `\nGiornata: <b>${euro(dayPL)}</b>\n\n` + (BK.start ? riepilogo() : '') : 'Non avevi giocate nel bankroll.') +
      (sp.length ? `\n\n🧪 Esperimento: ${sp.filter(x => x.esito === 'vinta').length}/${sp.filter(x => x.esito !== 'annullata').length} vinte, ${euro(expPL)} nella giornata · totale ${euro(exp.riepilogo?.saldo || 0)}` : ''));
    st.report[d] = new Date(NOW).toISOString(); cambiato = true;
  }
}

// pulizia: tieni solo gli ultimi 30 giorni di promemoria
for (const k of ['inviati', 'report', 'chiavi', 'ultimi']) for (const d of Object.keys(st[k])) if (d < usDay(NOW - 30 * 864e5)) delete st[k][d];
await wj('agente-stato.json', st);
await wj('bankroll.json', BK);
if (mock) await writeFile(MOCK, JSON.stringify(mock, null, 1));
console.log(`Agente: ${updates.length} messaggi letti, chat ${st.chatId ? 'registrata' : 'non ancora registrata (scrivi /start al bot)'}${cambiato ? ', dati aggiornati' : ''}.`);
