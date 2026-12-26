/* VNext: riquadri aggiunti (probabilità e valore, minuti attesi, distribuzione, correlazioni dello stesso giocatore, confronto, movimento quote, Lab).
   Usa le funzioni globali di index.html e le funzioni pure di engine.js. */
(() => {
const E = MNPEngine, VN = window.VN = {};
const ST = {VERIFICATO:'ok', STIMATO:'est', 'IN ARRIVO':'est',MANCANTE:'na', OBSOLETO:'old', INCOERENTE:'bad'};
const badge = s => `<span class="st ${ST[s]}">${s}</span>`;
const filtered = () => activeFilters().length + Object.keys(state.onoff).length > 0;
const day = d => dataIt(d, {day:'numeric', month:'short', year:'2-digit'});
const mname = s => STATS[s].label;

// quota letta troppo tempo fa (stessa soglia delle quote PropLine)
VN.old = ts => ts && (Date.now()/1000 - ts)/3600 > PP.info().STALE_H ? ' <span class="st old" title="Letta più di 6 ore fa: può essere cambiata">OBSOLETA</span>' : '';

/* probabilità del modello, probabilità implicita e valore atteso: tre numeri diversi, mai mescolati */
VN.valHTML = (pj, stat, side, p, a) => {
  const m = globalThis.MNP_METRICHE && MNP_METRICHE[stat];
  const val = !pj.nuovo ? '<span class="st old">NON VALIDATA</span> formula semplice: poche partite o statistica fuori dal backtest'
    : a.active ? '<span class="st est">CON FILTRI</span> i filtri cambiano il campione: probabilità non calibrata'
    : `<span class="st ok">VALIDATA</span> errore medio ${m ? fmt(m.mae.nw,2) : 'N/D'} ${STATS[stat].low} nella prova ${MNP_MODEL.meta ? esc(MNP_MODEL.meta.prova) : ''}`;
  const odd = p.odds && p.odds[stat] && p.odds[stat][side], q = pj.pmf && E.probs(pj.pmf, pj.line), pr = q && q[side];
  const imp = odd ? 1/odd : null, o = p.odds && p.odds[stat] || {}, fair = o.over && o.under && !o.mix ? (1/odd)/(1/o.over+1/o.under) : null;
  return `<div class="pval">${val}.</div>
    ${pj.pmf ? `<div class="pval">Intervallo probabile (80%): <b>${pj.p10}–${pj.p90}</b> · valore centrale <b>${pj.p50}</b>${pj.pPush?` · pari alla linea <b>${pj.pPush}%</b>`:''} · quota equa ${side==='over'?'Over':'Under'} <b>${pr>0.01?fmt((1-q.push)/pr,2):'N/D'}</b></div>` : ''}
    <div class="pval">Probabilità implicita: ${imp ? `<b>${fmt(imp*100)}%</b>${fair?` · senza margine <b>${fmt(fair*100)}%</b>`:' (margine del bookmaker incluso)'}` : '<b>N/D</b>, manca una quota'} · Valore atteso: ${imp && pr!=null ? (v=>`<b style="color:${v>0?'var(--over)':'var(--under)'}">${v>=0?'+':''}${fmt(v*100)}%</b> per euro giocato, se il modello ha ragione`)(pr*odd+q.push-1) : '<b>N/D</b>'}</div>`;
};

VN.minBox = p => {
  const l = p.logs.slice(0,82), sea = l.filter(g=>g.season===CUR_SEASON), e = E.minutes(l, MNP_MODEL.hm), r = MNP_MODEL.minErr || {p10:-7, p90:7}, cv = E.minCv(l);
  const rel = l.length<8 ? 'bassa (poche partite)' : p.doubt ? 'bassa (giocatore in dubbio)' : cv<0.15 ? 'alta' : cv<0.28 ? 'media' : 'bassa (minuti molto variabili)';
  return `<h2>Minuti attesi</h2><div class="box"><div class="projBreak">
    <div class="kpi"><b>${fmt(e)}</b><small>Stima</small></div><div class="kpi"><b>${Math.max(0,Math.round(e+r.p10))}–${Math.min(48,Math.round(e+r.p90))}</b><small>Intervallo 80%</small></div>
    <div class="kpi"><b>${fmt(avgOf(l.slice(0,5),'min'))}</b><small>Ultime 5</small></div><div class="kpi"><b>${sea.length?fmt(avgOf(sea,'min')):'N/D'}</b><small>Stagione</small></div></div>
    <p class="sub" style="margin-top:8px">${badge('STIMATO')} Affidabilità ${rel}. Calcolata sui dati del ${META && META.updated ? PP.info().when(Date.parse(META.updated)) : 'N/D'}: non tiene conto di assenze annunciate dopo.</p></div>`;
};

VN.distBox = (p, stat, side, a) => {
  if(STATS[stat].bin) return '';
  const src = games(p).logs, N = state.f.n || 10, L = p.lines[stat], logs = (perOf(stat)==='q1' ? has(src, stat) : src).slice(0, N), s = E.summary(logs, stat, L);
  if(!s.n) return '';
  const miss = perOf(stat)==='q1' ? src.slice(0, 30).filter(g=>g[stat]==null).length : 0;
  const v = logs.map(g=>g[stat]), lo = s.min, hi = s.max, w = Math.max(1, Math.ceil((hi-lo+1)/24)), bins = Array.from({length:Math.floor((hi-lo)/w)+1}, (_,i)=>({a:lo+i*w, n:v.filter(x=>x>=lo+i*w && x<lo+(i+1)*w).length})), mx = Math.max(...bins.map(b=>b.n));
  let streak = 0; const dir = v[0]>L; for(const x of v){ if((x>L)===dir && x!==L) streak++; else break; }
  const k = (t, x) => `<div class="kpi"><b>${x}</b><small>${t}</small></div>`;
  return `<h2>Distribuzione · ${mname(stat)}</h2><div class="box">
    <div class="projBreak">${k('Media', fmt(s.mean))}${k('Mediana', fv(s.median))}${k('Dev. standard', s.sd==null?'N/D':fmt(s.sd))}${k('10°–90° perc.', fmt(s.p10)+'–'+fmt(s.p90))}</div>
    <div class="dist" role="img" aria-label="Distribuzione dei valori: minimo ${lo}, massimo ${hi}">${bins.map(b=>`<i title="${b.a}${w>1?'–'+(b.a+w-1):''}: ${b.n} partite" style="height:${Math.max(3,b.n/mx*100)}%;background:${b.a>L?'var(--over)':b.a+w-1<L?'var(--under)':'var(--mid)'}"></i>`).join('')}</div>
    <div class="sub" style="display:flex;justify-content:space-between"><span>${lo}</span><span>linea ${fmt(L)}</span><span>${hi}</span></div>
    <p class="sub" style="margin-top:8px">Campione: <b>${s.n}</b> partite, dal ${day(logs[logs.length-1].date)} al ${day(logs[0].date)}${a.active?' (con i filtri attivi)':''}. Sopra la linea ${s.over}, sotto ${s.under}${s.push?`, pari ${s.push} (fuori dall'hit rate)`:''}. Serie aperta: ${streak} ${dir?'sopra':'sotto'}.${miss?` ${badge('MANCANTE')} ${miss} delle ultime 30 senza dato del 1° quarto, escluse.`:''}${s.n<10?' <span class="st old">CAMPIONE PICCOLO</span>':''}</p></div>`;
};

/* altri mercati dello stesso giocatore: le somme che contengono la stessa statistica sono correlate per costruzione, quindi escluse */
VN.corrSame = (p, stat, side) => {
  const parts = {pra:['pts','reb','ast'], pa:['pts','ast'], pr:['pts','reb'], ra:['reb','ast'], stocks:['stl','blk']}, of = s => parts[s] || [s];
  const L = p.lines[stat], base = has(p.logs, stat).filter(g=>g[stat]!==L), list = perOf(stat)==='q1' ? ['pts1q','reb1q','ast1q'] : ['pts','reb','ast','fg3','pra','pa','pr','ra','stl','blk','tov'];
  const rows = list.filter(s=>s!==stat && p.lines[s]!==undefined && !of(s).some(x=>of(stat).includes(x))).map(s=>{
    const l = base.filter(g=>g[s]!=null), hit = l.filter(g=>passes(g[stat], L, side)), both = hit.filter(g=>g[s]>p.lines[s]).length;
    return {s, n:l.length, h:hit.length, both, r:E.pearson(l.map(g=>g[stat]), l.map(g=>g[s])), all:l.filter(g=>g[s]>p.lines[s]).length};
  }).filter(x=>x.n>=5);
  if(!rows.length) return '';
  return `<h2>Mercati dello stesso giocatore</h2><div class="box"><div class="bxWrap"><table><thead><tr><th style="text-align:left">Over</th><th>Insieme</th><th>Se ${sideTxt(side)} ${fmt(L)}</th><th>Di solito</th><th>Correl.</th></tr></thead><tbody>
    ${rows.map(x=>`<tr><td class="l">${fmt(p.lines[x.s])} ${STATS[x.s].short}</td><td>${x.both}/${x.n}</td><td>${x.h?Math.round(x.both/x.h*100)+'%':'N/D'} <small>(${x.h})</small></td><td>${Math.round(x.all/x.n*100)}%</td><td><b>${x.r==null?'N/D':fmt(x.r,2)}</b></td></tr>`).join('')}</tbody></table></div>
    <p class="sub" style="margin-top:8px">«Insieme» = partite in cui sono riuscite entrambe, sulle ultime ${Math.max(...rows.map(x=>x.n))} disponibili. Correlazione da −1 a +1.${rows.some(x=>x.h<15)?' <span class="st old">POCHI CASI</span> sotto le 15 partite è solo un indizio.':''}</p></div>`;
};

/* confronto tra i giocatori seguiti, sui mercati principali del periodo scelto */
VN.cmpHTML = names => {
  const ps = names.map(n=>DATA.find(p=>p.name===n)).filter(Boolean), ms = ['pts','reb','ast','pra','pts1q','reb1q','ast1q'];
  if(ps.length<2) return '';
  return `<h2>Confronto</h2><div class="bxWrap"><table class="bxT"><thead><tr><th>Giocatore</th>${ms.map(m=>`<th>${STATS[m].short}</th>`).join('')}</tr></thead><tbody>${ps.map(p=>`<tr><td><b>${esc(p.name)}</b><div class="sub">${p.team} ${p.home?'vs':'@'} ${p.opp}</div></td>${ms.map(m=>{ const e = PP.entOf(p.name), L = e && PP.refLine(e, m), pj = L && project(p, m, p.logs), q = pj && pj.pmf && E.probs(pj.pmf, L.line);
    return q ? `<td><b>${fmt(pj.proj)}</b><div class="sub">Over ${fmt(L.line)}: <b style="color:${col(Math.round(q.over*100))}">${Math.round(q.over*100)}%</b>${L.bestDec?' a '+fmt(L.bestDec,2):''}</div></td>` : '<td class="na">N/D</td>'; }).join('')}</tr>`).join('')}</tbody></table></div><p class="sub" style="margin-top:6px">Proiezione e probabilità del modello per i giocatori seguiti (l'occhio nella scheda).</p>`;
};

/* movimento quote: solo letture vere fatte su questo dispositivo, per giocatori seguiti e quote salvate; mai sovrascritte */
const HK = 'mnp-hist', load = () => { try{ return JSON.parse(localStorage.getItem(HK)||'{}'); }catch(e){ return {}; } };
let seen = '';
const giorno = e => e.start ? new Date(e.start).toISOString().slice(0,10) : '';   
VN.record = record;
function record(){
  if(!DATA.length || !PP.ents.length) return;
  const {Q} = PP.info(), sig = (Q.acq ? Q.acq.acq_key : '') + '|' + PP.ents.reduce((n,e)=>n+e.n,0) + '|' + (localStorage.getItem('mnp-wl')||'').length + '|' + (localStorage.getItem('mnp-bfavs')||'').length; if(sig===seen) return; seen = sig;
  const H = load(), bf = new Set((()=>{ try{ return JSON.parse(localStorage.getItem('mnp-bfavs')||'[]').map(f=>f.k); }catch(e){ return []; } })()); let ch = false;
  for(const e of PP.ents) for(const L of e.lines) if(L.n && (PP.isWL(e.name) || bf.has(L.fk))) for(const [b, os] of Object.entries(L.offers)){
    const ts = Math.max(...os.map(o=>o.ts||0)), dec = Math.max(...os.map(o=>o.dec||0)); if(!ts || !dec) continue;
    const k = [e.name, giorno(e), L.mk, L.line, b].join('|'), a = H[k] || (H[k] = []);
    if(!a.length || a[a.length-1][0] < ts){ a.push([ts, dec]); ch = true; }
  }
  // shortcut: si tengono 45 giorni di letture, per non riempire la memoria del browser; per uno storico lungo serve un database
  const lim = Date.now()/1000 - 45*86400; for(const k in H) if(H[k][H[k].length-1][0] < lim){ delete H[k]; ch = true; }
  if(ch) try{ localStorage.setItem(HK, JSON.stringify(H)); }catch(e){}
}
VN.histHTML = e => {
  record(); const H = load(), w = PP.info().when, d = giorno(e);
  const rows = Object.entries(H).map(([k,a])=>[k.split('|'), a]).filter(([k,a])=>k[0]===e.name && k[1]===d && a.length>1);
  return `<details class="ppt"><summary>Movimento delle quote (${rows.length})</summary>${rows.length ? `<div class="bxWrap"><table class="bxT"><thead><tr><th>Linea</th><th>Bookmaker</th><th>Letture</th></tr></thead><tbody>${rows.map(([k,a])=>`<tr><td>${esc(mname(k[2]))} Over ${fmt(+k[3])}</td><td>${esc(PP.info().BOOKS[k[4]]||k[4])}</td><td>${a.slice(-6).map(([t,x])=>`<b title="${esc(w(t*1000))}">${fmt(x,2)}</b>`).join(' → ')}<div class="sub">${esc(w(a[0][0]*1000))} – ${esc(w(a[a.length-1][0]*1000))}</div></td></tr>`).join('')}</tbody></table></div>` : '<p class="sub">Servono almeno due letture diverse della stessa quota. Si registrano solo per i giocatori seguiti e le quote salvate, mentre l\'app è aperta. Nessun movimento viene ricostruito.</p>'}</details>`;
};

/* ---------- Lab: qualità dei dati, affidabilità del modello, bookmaker ---------- */
VN.quality = () => {
  if(window.CARICO) return [{n:'Dati statistici', s:'IN ARRIVO', t:'Caricamento in corso…'}];   // data.json non è ancora arrivato: non è un errore
  const {Q, STALE_H, when} = PP.info(), out = [], add = (n, s, t) => out.push({n, s, t}), logs = DATA.flatMap(p=>p.logs), n = logs.length;
  if(!META) add('Dati statistici', 'MANCANTE', 'data.json non caricato: nessun numero viene mostrato al suo posto.');
  else { const h = (Date.now()-Date.parse(META.updated))/36e5; add('Statistiche ESPN', h<24?'VERIFICATO':'OBSOLETO', `Aggiornate il ${when(Date.parse(META.updated))}: ${DATA.length} giocatori, ${n} partite-giocatore.`); }
  const bad = logs.filter(g=>g.pts!==2*g.fgm+g.fg3+g.ftm).length, dup = DATA.filter(p=>new Set(p.logs.map(g=>g.id)).size!==p.logs.length).length;
  if(META) add('Punti contro tiri segnati', bad?'INCOERENTE':'VERIFICATO', `${bad} righe su ${n} in cui i punti non tornano con i tiri; ${dup} giocatori con partite doppie.`);
  const q = logs.filter(g=>g.pts1q!=null), qb = META && META.q1Bad || 0, r30 = DATA.flatMap(p=>p.logs.slice(0,30)), miss = r30.filter(g=>g.pts1q==null).length;
  add('Statistiche 1° quarto', !q.length?'MANCANTE':qb/(q.length+qb)>=0.01?'INCOERENTE':'VERIFICATO', `${q.length} partite-giocatore dal play-by-play, su cui si calcola; ${qb} tolte perché il 1° quarto superava la partita intera; ${miss} mancanti nelle ultime 30, escluse dai calcoli.`);
  const est = DATA.reduce((t,p)=>t+Object.values(p.est||{}).filter(Boolean).length, 0);
  add('Linee del modello', 'STIMATO', `${est} linee calcolate dalle medie: non sono quote.${META && META.extraAdm ? ` ${META.extraAdm} linee di bookmaker non ADM scartate.` : ''}`);
  if(Q.rows.length && Q.acq){ const h = (Date.now()/1000-Q.acq.fetched_at)/3600, bo = Q.rows.filter(r=>!(r.over.decimal>1)).length, amb = PP.ents.filter(e=>e.ident==='ambigua'||e.ident==='non_associata').length;
    add('Quote PropLine', bo?'INCOERENTE':h>STALE_H?'OBSOLETO':'VERIFICATO', `Lette il ${when(Q.acq.fetched_at*1000)}; ${bo} quote non valide; ${amb} giocatori non collegati con certezza, tenuti separati.`);
  } else add('Quote PropLine', 'MANCANTE', Q.st==='login' ? 'Private: serve l\'accesso.' : 'Nessuna acquisizione disponibile.');
  const im = TR.offers(), io = im.filter(o=>(Date.now()-Date.parse(o.at))/36e5>STALE_H).length;
  add('Quote importate da te', !im.length?'MANCANTE':io?'OBSOLETO':'VERIFICATO', im.length?`${im.length} quote, di cui ${im.filter(o=>o.period==='q1').length} del 1° quarto; ${io} lette più di ${STALE_H} ore fa. La correttezza dipende da ciò che hai inserito.`:'Nessuna.');
  add('Quote del 1° quarto', PP.ents.some(e=>e.lines.some(L=>L.period==='q1'&&L.n))?'VERIFICATO':'MANCANTE', 'Punti: Snai. Per il resto DraftKings e FanDuel (USA), solo come riferimento. Puoi importare quelle italiane.');
  add('Difese per ruolo', DEF?'VERIFICATO':'MANCANTE', DEF?'Ultimi 45 giorni, partita intera (usate anche per il 1° quarto).':'Non disponibili.');
  return out;
};
/* prova dei voti: per ogni lettera, probabilità prevista e frequenza reale nella stagione mai usata per costruire il modello */
const votiHTML = (m, M) => {
  if(!m || !m.pts.voti) return '';
  const all = Object.entries(m), r = ['A','B','C','D','F'].map(k=>{ let n = 0, p = 0, h = 0; for(const [,x] of all){ const v = x.voti[k]; n += v[2]; p += v[0]*v[2]; h += v[1]*v[2]; } return [k, p/n, h/n, n]; }), few = all.filter(([,x])=>x.voti.A[2]<100).map(([s])=>mname(s));
  return `<h2>Cosa vale ogni voto</h2><div class="bxWrap"><table class="bxT" style="min-width:0"><thead><tr><th>Voto</th><th>Previsto</th><th>Successo davvero</th><th>Casi</th></tr></thead><tbody>${r.map(([k,p,h,n])=>`<tr><td><b style="color:${mCol({A:80,B:60,C:40,D:28,F:10}[k])}">${k}</b></td><td>${fmt(p*100)}%</td><td><b>${fmt(h*100)}%</b></td><td>${n.toLocaleString('it-IT')}</td></tr>`).join('')}</tbody></table></div>
  <p class="secHint">Quante volte la linea è stata superata, stagione ${esc(M.meta.prova)}, tutti i mercati insieme. Ogni partita conta più volte (più mercati e più linee) e le linee sono sintetiche, non dei bookmaker. Il modello tende a essere un po' ottimista. I voti con filtri attivi non sono stati provati a parte. Voto A poco provato (meno di 100 casi) in: ${few.map(esc).join(', ')}.</p>`;
};
VN.renderLab = () => {
  const m = globalThis.MNP_METRICHE, M = MNP_MODEL, B = MNP_BOOKS, yes = x => x==='si' ? '<b>Sì</b>' : 'Non verificato';
  const mig = m ? Object.entries(m).map(([s,x])=>[s, (1-x.brier.nw/x.brier.mix)*100]).sort((a,b)=>b[1]-a[1]) : [], top = Math.max(0.01, ...mig.map(x=>Math.abs(x[1])));
  $('labBox').innerHTML = `<h2>Qualità dei dati</h2><div class="qgrid">${VN.quality().map(x=>`<div>${badge(x.s)}<b>${x.n}</b><p>${esc(x.t)}</p></div>`).join('')}</div>
  <h2>Il modello è affidabile?</h2>${mig.length ? `<p class="secHint">Errore delle probabilità rispetto alla formula di prima: migliora in ${mig.filter(x=>x[1]>0).length} mercati su ${mig.length}, ma di poco.</p><div class="affid">${mig.slice(0,8).map(([s,x])=>`<div><span>${esc(mname(s))}</span><i class="${x<0?'no':''}" style="width:${Math.max(1,Math.abs(x)/top*100)}%"></i><b>${x<0?'+':'−'}${fmt(Math.abs(x))}%</b></div>`).join('')}</div>` : ''}
  ${votiHTML(m, M)}
  <details class="piega"><summary>Tutti i numeri della prova</summary>${m && M.meta ? `<p class="sub" style="margin:8px 0">Prova su partite mai usate per costruirlo: stagione ${esc(M.meta.prova)}. Taratura ${esc(M.meta.taratura)}, scelta ${esc(M.meta.scelta)}. <b>Linee ${esc(M.meta.linee)}</b>: la prova misura se le probabilità sono giuste, non se si guadagna. Nessun ROI è calcolabile senza quote storiche ADM.</p>
    <div class="bxWrap"><table class="bxT"><thead><tr><th>Mercato</th><th>Casi</th><th>Errore medio</th><th>prima</th><th>Brier</th><th>prima</th><th>media L10</th><th>Scarto calibrazione</th></tr></thead><tbody>${Object.entries(m).map(([s,x])=>`<tr><td><b>${esc(mname(s))}</b>${M.stats[s].ok?'':' <span class="st old">FORMULA PRECEDENTE</span>'}</td><td>${x.n}</td><td><b>${fmt(x.mae.nw,2)}</b></td><td>${fmt(x.mae.od,2)}</td><td><b>${fmt(x.brier.nw,4)}</b></td><td>${fmt(x.brier.mix,4)}</td><td>${fmt(x.brier.l10,4)}</td><td>${fmt(x.ece.nw*100)} punti</td></tr>`).join('')}</tbody></table></div>
    <p class="sub" style="margin-top:6px">Più basso è meglio in tutte le colonne. «prima» = formula dell'app pubblicata. Fonte: ${esc(M.meta.fonte)}, calcolo del ${esc(M.meta.creato)}.</p>` : '<p class="sub">Metriche non disponibili.</p>'}</details>
  <details class="piega"><summary>Bookmaker ammessi (${Object.keys(B.lista).length})</summary><div class="bxWrap"><table class="bxT"><thead><tr><th>Bookmaker</th><th>Concessione</th><th>Società</th><th>NBA partita intera</th><th>NBA 1° quarto</th><th>Quote</th></tr></thead><tbody>${Object.values(B.lista).map(b=>`<tr><td><b>${esc(b.nome)}</b><div class="sub">${esc(b.sito)}</div></td><td>${b.conc}</td><td>${esc(b.societa)}</td><td>${yes(b.nba.full)}</td><td>${yes(b.nba.q1)}</td><td>${b.auto?'automatiche':'importazione'}</td></tr>`).join('')}</tbody></table></div>
    <p class="sub" style="margin-top:6px">Concessioni lette nell'elenco ADM il ${B.verificato.split('-').reverse().join('/')}. L'elenco non riporta scadenze né mercati offerti. Goldbet e Lottomatica appartengono alla stessa società: due quote uguali non sono due conferme indipendenti. Nei mercati che gli italiani non coprono si leggono anche ${Object.values(B.esteri).map(b=>esc(b.nome)).join(', ').replace(/, ([^,]*)$/, ' e $1')}: non hanno concessione ADM e servono da riferimento.</p></details>`;
};
window.addEventListener('mnp-tr', () => { if(state.tab==='info') VN.renderLab(); });
})();
