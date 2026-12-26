# MyNbaPrediction — note di progetto (per Claude)

App personale di props NBA in stile Props.Cash / PropsMadness, solo strumenti gratuiti.
Sito: https://avode05.github.io/mynbaprediction/ — repo pubblico `Avode05/mynbaprediction` (GitHub Pages da `main`, root, `.nojekyll`).

## Preferenze dell'utente
- Risposte brevissime, in italiano (circa -80% token).
- Solo NBA. Consigli AI **solo OVER** (i bookmaker italiani non quotano gli under).
- Vuole **5 consigli AI** (`AI_N = 5` in `index.html`), quota minima **1,70**, linea confermata da **almeno 3 bookmaker**.
- Mercati per i consigli: punti, rimbalzi, assist e combo (P+R+A, P+R, P+A, R+A), **senza ordine fisso** (scelti dai candidati migliori di ogni partita).
- Crediti Odds API da non sprecare; quando finiscono l'utente può creare lui una nuova chiave e aggiornare il secret.
- NON creare rotazione/backup automatico su più account Odds API (vietato dai termini): già rifiutato due volte.
- La chiave API la inserisce SOLO l'utente: `gh secret set ODDS_API_KEY --repo Avode05/mynbaprediction`. Mai scriverla in chat o nei file.

## File
- `index.html` — tutta l'app (JS/CSS vanilla). Schede: AI (predefinita), Home, Props, Preferiti, Info.
  - 15 statistiche: pts, reb, ast, fg3, pra, pa, pr, ra, stl, blk, stocks, tov, fant, dd, td.
  - Filtri globali `state.f` (stagione, N partite, minuti, H2H, casa/trasferta, risultato, B2B, filtro avversario `f.opp`), on/off compagni, linee manuali (localStorage `mnp-lines`).
  - `f.opp = {m, mode}`: `m` = chiave di `RANKS` oppure `'defpos'` (difesa vs ruolo, con `s` = stat). Mode `sim` = ±5 posizioni.
  - Scheda giocatore: riepilogo, grafico con dettaglio barra, proiezioni, matchup 0-100 (voti A+…F), giocatori simili, compagni, split, H2H, chip suggerite.
  - AI: `aiCandidate()` usa solo linee vere (≥3 book, quota ≥1,70), probabilità = 50% modello + 50% implicita di mercato; giudizio CONVIENE / AL LIMITE / NON CONVIENE.
- `scripts/update-data.mjs` — scarica dati ESPN (gratis, senza chiave) e quote The Odds API → `data.json`.
  - Proiezione: rate per minuto pesato su L20 × minuti attesi × correzione difesa (±12%, effetto dimezzato), distribuzione normale; `probAt` = 60% modello + 40% frequenza L20.
  - Cache difese `defense-cache.json` (45 giorni di box score). Ranks squadra: #1 = più favorevole all'OVER.
  - Quote: `getOdds(plan, used)`. Budget giornaliero = crediti rimasti / giorni a fine mese; mattina 70%, sera il resto; mercati divisi in parti uguali tra le partite; salta le partite già iniziate. Override manuale con env `ODDS_BUDGET`.
  - Linea di consenso = punto più frequente con ≥3 bookmaker; quota = mediana. Le linee vere vengono applicate a tutti i giocatori.
  - Cache quote `odds-cache.json` `{day, lines, info, at, eve}`.
- `scripts/should-update.mjs` — controllo orario: decide se aggiornare.
- `.github/workflows/update-data.yml` — cron ogni ora + `workflow_dispatch` (input `budget`). Secret `ODDS_API_KEY`.
- `serve.js` — server locale porta 8080 (`.claude/launch.json`, nome "app").

## Orari automatici (ora italiana)
- **Dal 24/12/2026**: passata americana del mattino alle **9:00 italiane** (prima 10:00), anche con l'ora legale. PropLine alle **8:30**, 12, 19 e 23: parte anche dopo ogni "Aggiorna dati NBA" (`workflow_run`) e salta le 12 se la lettura del mattino supera 15.000 righe (tetto D1 70.000 al giorno).
- **Giocatori per squadra** (24/12/2026): i primi 6 per minuti più chi gioca almeno 15 minuti (massimo 11). Chi è Out per ESPN ma ha `returnDate` (`/injuries`) entro il giorno della partita resta visibile, segnato in dubbio.
- **Props, riquadro `#ppCtl`** (24/12/2026): partite PropLine fuori dalla giornata di `data.json` (es. domani) e «Quote da controllare» (`anomalie()`): quota almeno 20% sopra la mediana degli altri (minimo 3 bookmaker), oppure Over pagato almeno l'8% più di quello di una linea più alta nello stesso bookmaker.
- **Dal 6/12/2026: tre passate di quote** alle 10, 16 e 21 italiane (pomeriggio 3 h e sera 1 h prima della prima partita se questa è prima). Budget giornaliero invariato: dopo l'ultima partita fino al 20% (dal 24/12/2026), mattina fino al 40%, pomeriggio fino al 70%, sera il resto (`getOdds(plan, used, quota)`, `odds-cache.json.pass`). Le righe sotto su 10:00/19:00 sono la versione precedente.
- **10:00** quote del mattino (dalle 9 UTC).
- **19:00** seconda passata delle quote; se la prima partita inizia alle 19 o prima → **3 ore prima** della prima partita.
- **Statistiche e quote**: 30 minuti dopo la fine stimata dell'ultima partita (inizio + 2,5 h + 30 min; dal 24/12/2026, prima 3 ore). Il cron gira ogni 20 minuti, quindi l'attesa reale è 30-50 minuti. In questo avvio le quote si scaricano anche fuori orario (`post=true` → `ODDS_FORCE`) e la cache è segnata `pass: -1`, così la passata normale delle 9 italiane le rifà.
- Avvio manuale: Actions → "Aggiorna dati NBA" → Run workflow (campo crediti, es. 20). Ogni avvio manuale riscarica le quote e consuma crediti.
- I cron di GitHub possono ritardare fino a ~1 ora.

## Crediti The Odds API
- Piano gratuito 500/mese; 1 credito per mercato per partita (lista eventi gratis).
- Situazione al 15/11/2026: 348 rimasti (circa 60 sprecati in prove manuali il 14/11).

## Note tecniche ambiente (Windows)
- git: `C:\Program Files\Git\cmd`, gh: `C:\Program Files\GitHub CLI\gh.exe` (in Bash aggiungerli al PATH).
- File con fine riga CRLF: nelle modifiche via script normalizzare `\r\n`.
- Se `git pull --rebase` dà "Filename too long": `git config core.longpaths true`, poi `git fetch` + `git rebase origin/main`.
- La rete a volte non raggiunge github.com: riprovare il push più tardi.
- Commit con firma: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Non usare l'email personale dell'utente.

## Esperimento "soldi finti" (dal 6/12/2026)
- `scripts/esperimento.mjs` gira nella Action dopo "Scarica i dati" (step con `continue-on-error`): segna gli esiti dai box score di `defense-cache.json` e, prima della prima partita della giornata, registra le giocate in `esperimento.json` usando la logica vera di `index.html` (`aiCandidate`) in Chromium headless (Playwright 1.63.0, installato al volo nell'Action).
- **Regole fisse, NON modificarle** (decise il 6/12/2026): probabilità ≥ 57%, quota ≥ 1,70, puntata 7 € (quota 1,70–1,82) o 6 € (≥ 1,83), vincita netta ≥ puntata − 1,5 €. Per provare regole diverse creare un nuovo esperimento separato.
- Giocate di una giornata bloccate all'inizio della prima partita; giocatore che non gioca = annullata (rimborso).
- Scheda "Test" nell'app (sola lettura). Obiettivo 300 giocate prima di trarre conclusioni.
- Simulazione 14/11–5/12 con le stesse regole: 46 giocate, 52,2% vinte (pareggio 53,8%), −10,25 € su 290 € (dati già usati per scegliere le regole: solo riferimento).
- Backup del 6/12/2026 prima di queste modifiche: branch `backup-2026-12-06`.

## Bankroll (dal 6/12/2026: collegato a QuotaLab)
- La scheda «Il mio bankroll» è stata tolta: il bankroll ora è quello di QuotaLab (https://avode05.github.io/betanalytics-app/, repo `Avode05/betanalytics-app`). Stesso sito → stesso `localStorage`, chiave `ql-v1`.
- Nelle card dei Consigli AI e dell'esperimento: sezione «💰 Puntata X% di Y €» (percentuale e base del bankroll attivo in QuotaLab) + pulsante «➕ Aggiungi a QuotaLab» (`bkButton`, `bkAdd`).
- Esiti automatici dai box score di `defense-cache.json` (`bkSettle`, anche QuotaLab lo fa). Il vecchio `mnp-bankroll` viene spostato una volta in QuotaLab (`qlMigrate`).
- La scheda in basso ora si chiama «Test» e mostra solo l'esperimento.

## Agente Telegram (dal 6/12/2026)
- `scripts/agente.mjs`, step "Agente Telegram" a ogni avvio dell'Action (anche quando non si aggiornano i dati). Senza secret `TELEGRAM_BOT_TOKEN` esce subito.
- Bot API con `getUpdates` (niente webhook): risposte con ritardo ~20 min. Prima chat che scrive /start = chat registrata (`agente-stato.json`), le altre ignorate. Facoltativo secret `TELEGRAM_CHAT_ID`.
- Giocate: le prime `maxDay` dell'esperimento del giorno (prob × quota), solo partite non iniziate, inviate dopo ogni passata delle quote (`odds-cache.json.pass` 0/1/2) quando l'esperimento ha registrato dopo `odds-cache.at`. I pulsanti (`p|giorno|passata|i`) puntano a una copia della giocata in `agente-stato.json.chiavi`, quindi valgono anche se la giocata sparisce dopo. Marcatori 🆕 / 🔄 / ➖ rispetto al messaggio precedente (`ultimi`).
- Il bot ha un suo bankroll in `bankroll.json` (repo PUBBLICA, scelta dell'utente), SEPARATO da QuotaLab (che vive nel localStorage del browser): l'app non lo mostra. Un'eventuale importazione in QuotaLab andrebbe fatta nella repo `Avode05/betanalytics-app`.
- Nessun modello AI: solo comandi. Prove locali: `TG_MOCK=mock.json AG_NOW=... node scripts/agente.mjs`.
- Backup prima dell'agente: branch `backup-2026-12-06-agente`.

## Tiri liberi (dal 6/12/2026)
- Nuovi mercati `ftm` (tiri liberi segnati) e `fta` (tentati). Odds API: `player_frees_made`, `player_frees_attempts`.
- Log giocatore (`data.json`): tiri liberi in fondo, indici 15 (segnati) e 16 (tentati). Box score `defense-cache.json`: indici 11 e 12 (CACHE_V 4: alla prima esecuzione la cache dei 45 giorni si riscarica).
- Linee stimate solo per chi tira almeno 2 liberi a partita (ultime 20). Classifica difese: `fta` = tiri liberi tentati concessi.
- Credito: i mercati dei tiri liberi si scaricano DOPO quelli principali (punti, rimbalzi, assist, combo), quindi solo se avanzano crediti.
- Consigli AI: possono includerli. Esperimento soldi finti: NO (`REGOLE.statistiche` = mercati del 6/12), quindi nemmeno il bot Telegram li manda.
- Tiri dal campo tentati `fga` (dal 6/12/2026): log indice 17, box score indice 13 (CACHE_V 5), classifica difese `fga` = tiri dal campo concessi. La Odds API NON ha un mercato FGA (solo `player_field_goals`, senza made/attempted): linea solo STIMATA, niente quote, quindi niente Consigli AI né esperimento sui FGA. Il bookmaker italiano va confrontato a mano (o con le linee manuali dell'app).

## Props correlate e Live (dall'8/12/2026)
- Backup prima di queste modifiche: branch `backup-2026-12-08`.
- **Props correlate** (`corrRows`, `corrBox`, scheda giocatore dopo «simili»): per gli altri giocatori della stessa partita di stasera (`gameId`), nelle partite giocate insieme (stesso id nei log), % Over della loro linea quando il giocatore supera la sua, contro la % di sempre. Mostra al massimo 6 righe con ≥5 casi, ≥50% e almeno +10 punti. Statistiche: pts, reb, ast, fg3, pra. Tocco su una riga → scheda di quella prop.
- **Live** (`liveUpdate`, `parseBox`, `renderLive`, `#liveBox` in cima alla scheda AI): Consigli AI + preferiti con valore attuale dal box score ESPN (`site.api.espn.com`, CORS aperto, gratis), barra verso la linea, «mancano N» / presa / persa. Ogni 60 s a partita in corso, ogni 5 min prima, poi si ferma. Nessuna chiave, nessun credito Odds API.
- `sw.js` (cache `mnp-v5`): non mette più in cache le richieste verso altri siti (i box score live riempivano la cache ogni giorno).
- ESPN risponde 403 ai browser headless: per provare il live in Playwright servire le risposte salvate con `page.route`.

## Correzioni dell'8/12/2026 (backup: branch `backup-2026-12-08-fix`)
- Date dei log = data USA (New York) con `etDay(meta.gameDate)`, non più UTC: prima le partite serali finivano nel giorno dopo e riposo/back-to-back erano sbagliati di un giorno. `tonightRest` usa la data USA della partita (`usDayOf(p.iso)`).
- Esiti (esperimento e bankroll del bot): solo il box score della giornata della giocata (`g.d` della cache è già la data USA). Prima si guardava anche il giorno dopo: in un back-to-back poteva usare la partita sbagliata.
- Nota: QuotaLab nell'app (`bkSettle`) usa `p.day` = data UTC, quindi guarda ancora giorno e giorno dopo: non toccato.
- Le partite dell'All-Star Game (avversari STARS, STRIPES, WORLD) entrano nei log: da escludere se serve.

## Consigli AI automatici in QuotaLab (dal 12/12/2026)
- `scripts/esperimento.mjs` salva anche i 5 Consigli AI dell'app (`aiPicks()`) in `consigli-ai.json` `{giornata, aggiornato, picks}` a ogni passata con quote prima della prima partita (10, 16, 21). Lo step "Salva" lo committa.
- QuotaLab (`aiImport()` in `loadData`) li sincronizza a ogni passata: aggiunge i nuovi, toglie quelli usciti (se in attesa e importati in automatico), aggiorna le quote; quelli cancellati a mano non tornano. Senza budget impostato non importa (avviso).
- Serve aprire QuotaLab (o l'app) dopo le 10: QuotaLab vive nel localStorage del browser, l'Action non può scriverci.
- Stake dei Consigli AI (dal 12/12/2026): `aiStake(pr, odd)` in `index.html`, valore stimato e = prob × quota − 1: e ≥ 12% alto 10%, ≥ 9% medio/alto 8%, ≥ 6% medio 6%, ≥ 3% medio/basso 4%, sotto basso 2% del bankroll. Mostrato nelle card AI; la puntata della card usa quella % (`qlStake(S, bk, force)`); il campo «Puntata %» del bankroll è nascosto in quelle card. Va anche in `consigli-ai.json` (`pct`).

## Storico Consigli AI (12/12/2026)
- `scripts/storico-ai.mjs` (una tantum) ricostruisce i Consigli AI di ogni giornata dal 13/11 dalla cronologia git di `data.json` (ultima istantanea con quote prima della prima partita, con l'`index.html` di quel commit) → `storico-ai.json` con stake ed esito. Mancano 26/11, 2/12, 9/12 (nessuna istantanea valida). Il 13/11 e il 14/11 l'app dava 1 e 9 consigli.
- QuotaLab (`aiStorico()`) li importa UNA volta (`S.aiStorico`) in un bankroll nuovo «Storico Consigli AI» (budget = quello del bankroll attivo, 100 se vuoto), puntata = pct% del budget iniziale. Scelta dell'utente: NON nel bankroll vero.
- Le giocate aggiunte col pulsante dalle card AI salvano `mnp.pct`; la base è il saldo attuale; QuotaLab poi ricalcola con il saldo del giorno (`aiRestake`).

## Campi in più nei log (13/12/2026)
- Log giocatore (`data.json`): indici 18 tiri dal campo segnati (`fgm`), 19 triple tentate (`fg3a`), 20 falli (`pf`), in fondo per non spostare gli altri. Linee solo STIMATE per `fgm`, `fg3a`, `pf` (nessun mercato Odds API): le usa PropBoard (https://avode05.github.io/propboard/, repo `Avode05/propboard`), dal 13/12/2026 anche l'app (`STATS` fgm, fg3a, pf; nessun «giocatori simili» per loro perché i box score della difesa non li hanno).
- Rimbalzi offensivi/difensivi: NON nel game log ESPN (solo nei box score), quindi non disponibili.

## Avvio esterno con cron-job.org (13/12/2026)
- GitHub salta spesso i cron: cron-job.org chiama ogni 20 minuti `POST https://api.github.com/repos/Avode05/mynbaprediction/actions/workflows/update-data.yml/dispatches` con body `{"ref":"main","inputs":{"auto":"1"}}` (header `Authorization: Bearer <token>`, token fine-grained solo su questa repo con Actions: Read and write, scadenza 1 anno: rinnovarlo).
- `auto=1` segue gli orari automatici e non forza le quote. Le esecuzioni partite così risultano `workflow_dispatch` in Actions.
- App collegate (stessi dati, nessun credito in più): PropBoard (`Avode05/propboard`) legge `data.json` e `consigli-ai.json`; BetLog (`Avode05/betlog`) importa `consigli-ai.json` e segna gli esiti da `defense-cache.json`.

## Scheda Bacheca (13/12/2026)
- Nuova scheda «Bacheca» (`#tab-board`, `renderBoard`, `BOARD`): tutte le props di stasera e tutte le statistiche in una tabella, hit rate L5/L10/L20/stagione/H2H sui log senza filtri, media L10, Proiezione (`project(p, s, logs)` sui log senza filtri: valore, scarto dalla linea, probabilità del lato scelto; ordinata per probabilità), Matchup con voto a lettera (`matchup()` + `gradeHTML`, rank vs ruolo). Filtri: cerca, partita, statistica, solo linee bookmaker, L10 minimo. Ordinamento con `th[data-bth]`; riga → `openSheet`. Over/Under = `state.side` della scheda Props. Presa da PropBoard.
- Scheda «Matchup» (`renderMU`, `#tab-mu`) eliminata il 13/12/2026 su richiesta: il voto del matchup ora è una colonna della Bacheca.

## Match analyst (13/12/2026)
- Scheda «Analyst» (`#tab-ma`, `renderMA`, `maTeam`, `maMismatch`): una scheda per partita di stasera, SOLO dai dati (scelta dell'utente: niente agente AI che scrive testi, niente quota Claude). Ispirata al Match analyst della chat «Masterchef City» (Serie A).
- Per squadra: record e ultime 5, ritmo, pregi (prime 8 della lega) e difetti (ultime 8) in attacco (ATT) e difesa (DIF), ruolo a cui concede di più, assenti. Per partita: «Dove si decide» (attacco forte contro la stessa voce di una difesa debole, scarto ≥ 8 posizioni), scenario (ritmo medio, punteggio stimato = ritmo × (ORtg proprio + DRtg avversario)/2, ±1,5 per il fattore campo), «Chi può incidere» (prop principale con proiezione più alta, impatto ALTO se ≥65% e matchup ≥ B, MEDIO se ≥55%).
- Dati nuovi in `defense` (da `scripts/update-data.mjs`, stessi box score dei 45 giorni): `off[squadra][voce] = [valore, rank]` (1 = migliore; ortg, net, pts, reb, oreb, ast, fg3a, fta, paint, fb, tov con tov 1 = meno palle perse) e `rec[squadra] = {w, l, last}` (`last` = ultime 5, 1 = vittoria, dalla più recente).
- Avvio manuale con crediti = 0 (`ODDS_BUDGET=0`, dal 13/12/2026): usa le linee di oggi in `odds-cache.json` invece di forzare un nuovo scaricamento (prima un avvio così azzerava le linee reali in `data.json`).
- **Props del 1° quarto** (dal 19/12/2026): schede «Punti 1Q», «Rimbalzi 1Q», «Assist 1Q» (`pts1q`, `reb1q`, `ast1q`). Dati dal play-by-play ESPN (`summary?event=`, periodo 1): `parseQ1`/`attachQ1` in `scripts/update-data.mjs`, cache `q1-cache.json` (30 partite per giocatore, si scarica una partita una volta sola). Nel log compatto di `data.json` sono le colonne 21, 22, 23 (`null` se manca il dato); il parser è stato controllato sui totali di partita intera contro i log (punti, tiri liberi e tiri dal campo 100%, rimbalzi e assist 99,7%). Solo linee stimate (nessun credito Odds API); matchup e «Def vs ruolo» usano i dati difensivi di partita intera (`dstat()` in `index.html`). Le proiezioni 1Q sono la media pesata delle ultime partite, senza scalare per i minuti. Non fanno parte dei consigli AI (`AI_STATS`).
- **Linee vere del 1° quarto** (dal 19/12/2026): `book-lines.json` (Domusbet, letto dal feed pubblico del sito, senza login, solo quota Over perché il 1° quarto non ha Under) sostituisce le stime di `pts1q/reb1q/ast1q` in `data.json` (`est:false`, `odds[s].book:'Domusbet'`). Si applica solo se il file è più giovane di 18 ore (`at`); poi tornano le stime. Non è aggiornato dall'Action: va riletto a mano (feed `getTorneoCentrale` NBA, tournamentId 177, poi `getEvento` con idAggregata 2621 punti 1Q, 2949 rimbalzi 1Q, 2950 assist 1Q).

## Esperimento riparato e storico fisso (26/12/2026)
- Dal 22/12 `scripts/esperimento.mjs` andava in errore: la nuova `index.html` non ha più `implied` (e poi `aiStake`) e `aiCandidate` ha regole diverse. `continue-on-error` nascondeva il problema. Giornate dal 23 al 25/12 non registrate: non si ricostruiscono a posteriori.
- Ora l'esperimento usa `scripts/app-esperimento.html`, copia di `index.html` al commit 305865b: NON modificarla. Anche `consigli-ai.json` (QuotaLab, BetLog, PropBoard) viene da lì: può essere diverso dalle linee mostrate in Home.
- «Come ha fatto il modello» legge `storico-modello.json`: `serate[giornata USA] = {primaPartita, salvata, picks}`, con `esito` attesa / vinta / persa / push / nulla. `scripts/storico-modello.mjs` salva `aiPicks()` di `index.html` (senza accesso, quindi senza quote private) fino all'inizio della prima partita, poi aggiunge solo i risultati da ESPN.
- Serate 22, 23 e 25/12 recuperate dalla cronologia git (`origine`): `index.html` e `data.json` dell'ultimo commit prima della prima partita.
- `scripts/app-headless.mjs`: apertura dell'app in Chromium, comune ai due script.
- Se uno dei due script fallisce, i dati si salvano lo stesso ma l'esecuzione della Action diventa rossa.
