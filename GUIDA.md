# MyNbaPrediction: guida (tutto gratis)

## Come funziona
```
ESPN (gratis, senza chiave) ──────┐
                                  ├─► scripts/update-data.mjs ─► data.json ─► index.html (l'app)
The Odds API (linee bookmaker) ───┘        più volte al giorno con GitHub Actions

PropLine (quote private) ─► server privato ─► index.html, solo sui dispositivi attivati
```
- **ESPN** fornisce partite, rose, infortunati, partite giocate (stagione attuale e precedente)
  e i box score di tutta la lega degli ultimi 45 giorni, usati per il matchup.
- **The Odds API** (facoltativa) fornisce le linee dei bookmaker americani. L'app **non le mostra**, perché
  non hanno concessione ADM: servono all'esperimento e al bot Telegram. Senza quote italiane l'app usa linee **stimate**.
- **PropLine** fornisce le quote dei bookmaker italiani: vedi "Quote private".

## Quando si aggiorna (ora italiana)
GitHub controlla ogni 20 minuti se c'è qualcosa da fare. L'aggiornamento vero parte solo:
- **dopo la fine delle partite**: circa 30 minuti dopo la fine prevista dell'ultima partita della giornata;
- **alle 9, alle 16 e alle 21** (17 e 22 con l'ora legale), per le linee, se ci sono partite ancora da giocare. Se la prima partita
  inizia presto, il pomeriggio si anticipa a 3 ore prima e la sera a 1 ora prima.

Le quote PropLine hanno turni propri: **8:30, 12, 19 e 23**. Quello delle 12 si salta se la lettura
del mattino è stata molto grande. GitHub può ritardare un po' tutti questi orari.

## Funzioni
| Funzione | Cosa fa |
|---|---|
| Hit rate L5/L10/L20 | % di partite sopra o sotto la linea |
| **Con / Senza compagni** | scegli più giocatori (con o senza) e tutto viene ricalcolato solo sulle partite che rispettano i filtri. Si trova nella scheda del giocatore e in Props → Filtri. "Senza gli assenti della partita" li seleziona in automatico |
| **Matchup (lettera)** | quanto l'avversario concede in quella statistica al ruolo del giocatore (guardie, ali, centri), confrontato con le altre 29 squadre |
| **Voto (F – A+)** | probabilità stimata che la linea venga superata. Non guarda la quota |
| Linee e quote | in Props le quote dei bookmaker collegati a PropLine, le tue linee e quelle importate. Dove mancano, la linea è stimata |
| Lab | qualità dei dati, prova del modello e spiegazione di ogni voce |

## File
| File | A cosa serve |
|---|---|
| `index.html` | l'app |
| `engine.js` | i calcoli del modello (proiezioni e probabilità) |
| `model.js` | i numeri del modello e i risultati della prova |
| `bookmakers.js` | i bookmaker ammessi |
| `tracking.js` | giocate, note, importazione quote e copia di sicurezza |
| `vnext.js` | riquadri della scheda giocatore e pagina Lab |
| `tiro.js` | mappe di tiro |
| `data.json` | i dati del giorno (creato dallo script) |
| `defense-cache.json`, `q1-cache.json`, `odds-cache.json` | box score, primi quarti e linee già scaricati (così si scarica solo il nuovo) |
| `scripts/update-data.mjs` | scarica i dati veri |
| `scripts/should-update.mjs` | decide se è ora di aggiornare |
| `.github/workflows/update-data.yml` | aggiornamento automatico dei dati |
| `.github/workflows/propline-sync.yml`, `backend/scripts/` | lettura delle quote PropLine |
| `.env.example` | modello per le chiavi da usare sul PC |
| `manifest.json`, `sw.js`, `icon.svg`, `icon-180.png` | servono a installarla sul telefono e ad aprirla senza rete |
| `serve.js` | per provarla sul PC: `node serve.js` → http://localhost:8080 |

---

## Quote private
1. Apri **una volta** il link di attivazione sul dispositivo, oppure inserisci la password quando l'app la chiede.
2. Da quel momento il dispositivo si aggiorna da solo: con l'app aperta cerca quote nuove ogni 5 minuti.

- Le quote **non stanno nel repository pubblico**: arrivano da un server privato e restano nel tuo browser.
- Va fatto su ogni dispositivo. Non condividere il link: contiene la chiave di accesso.

---

## Inserire le linee a mano
1. Tocca un giocatore per aprire la sua scheda e scegli la statistica (Punti, Rimbalzi, …).
2. Nella sezione **Quote**, nel riquadro **Inserisci la linea del tuo bookmaker**, scrivi la linea
   (o usa **−** e **+** per spostarla di 0,5) e, se vuoi, le quote over e under.
3. Premi **Salva linea** (o Invio). Hit rate, voto e grafico si ricalcolano subito
   e compare l'etichetta **MIA LINEA**.
4. **Torna alla stimata** cancella la tua linea.

- L'interruttore **"Solo le mie linee"**, in **Props → Filtri**, mostra solo le props che hai compilato.
- Le linee sono salvate **sul dispositivo** (telefono o PC) dove le scrivi e si cancellano da sole
  quando la partita è passata. Se le inserisci sul PC non le vedi sul telefono.

## Copia di sicurezza
In **Preferiti → Copia di sicurezza** puoi salvare un file e ripristinarlo su un altro dispositivo.
Contiene giocate, note, preferiti, storico del modello, linee tue, preset e quote importate.
Non contiene **mai** la chiave di accesso.

---

## (Facoltativo) Linee di The Odds API per esperimento e bot
Queste linee non compaiono nell'app: le usano solo l'esperimento e il bot Telegram.
Per ogni statistica si prende la linea più comune, solo se la danno almeno 3 bookmaker, con la quota mediana.

1. Vai su https://the-odds-api.com, scegli il piano **Starter (gratis)** e inserisci la tua email.
   Ti arriva una **chiave** (una lunga serie di lettere e numeri).
2. **Sul PC:** copia `.env.example`, chiama la copia `.env`, apri con Blocco note
   e incolla la chiave dopo `ODDS_API_KEY=`. Salva.
   Poi esegui `node scripts/update-data.mjs`.
3. **Su GitHub (per l'aggiornamento automatico):** Settings → Secrets and variables → Actions →
   **New repository secret**, nome `ODDS_API_KEY`, valore la tua chiave.

⚠️ Non mettere la chiave dentro `index.html` o altri file pubblici e non condividerla:
chiunque la veda può consumare i tuoi crediti. Il file `.env` è escluso da GitHub (`.gitignore`).

### Crediti gratuiti (500 al mese)
Ogni mercato costa 1 credito per partita. Lo script divide i crediti rimasti per i giorni che mancano
a fine mese e li distribuisce tra le partite. Per ogni partita sceglie prima i mercati con i candidati migliori
tra **punti, rimbalzi, assist e le loro somme**; i tiri liberi vengono per ultimi.
Nei giorni con poche partite avrai più mercati, nei giorni pieni meno.

Non devi avviare nulla a mano: i crediti del giorno sono già divisi tra i vari aggiornamenti.
Ogni avvio manuale (**Run workflow**) può riscaricare le linee e consumare altri crediti.
Per aggiornare senza spenderne, scrivi **0** nel campo dei crediti.

---

## Pubblicarla online con aggiornamento automatico (GitHub, gratis)
1. Registrati su https://github.com → **+ → New repository** → nome `mynbaprediction`, **Public** → Create.
2. **uploading an existing file**: trascina tutti i file e le cartelle **tranne `.env`**, poi Commit.
   > Se `.github` non viene caricata: **Add file → Create new file**, nome
   > `.github/workflows/update-data.yml` e incolla il contenuto.
3. **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save.**
   L'app sarà su `https://TUONOME.github.io/mynbaprediction/`.
4. **Actions** → abilita → **Aggiorna dati NBA → Run workflow**. Da ora si aggiorna da sola (orari in "Quando si aggiorna").

## Installarla sul telefono
- **Android (Chrome)**: menu ⋮ → *Installa app*
- **iPhone (Safari)**: Condividi → *Aggiungi alla schermata Home*

## Note
- I dati ESPN sono pubblici ma non ufficiali: possono cambiare senza avviso.
  Se un giorno non si aggiorna, guarda gli errori in **Actions**.
- Con/Senza con poche partite (meno di 5) è poco affidabile: guarda il numero di partite accanto al titolo "Con / Senza compagni" nella scheda.
- L'app fa solo analisi statistica, non raccoglie scommesse né denaro. 18+, gioca responsabilmente.

---

## 🤖 Agente Telegram (giocate, esiti e saldo sul telefono)
L'agente gira nella GitHub Action ogni ~20 minuti, gratis. **Non punta al posto tuo**: ti manda le giocate, tu punti sul bookmaker e premi ✅.

### Attivarlo (una volta sola, 5 minuti)
1. Su Telegram apri **@BotFather** → scrivi `/newbot` → scegli un nome e un username (deve finire con `bot`). Ti dà un **token** (tipo `123456:ABC...`). Non condividerlo con nessuno.
2. Su GitHub: repo → **Settings → Secrets and variables → Actions → New repository secret**. Nome `TELEGRAM_BOT_TOKEN`, valore = il token. Salva.
   (Oppure dal PC: `gh secret set TELEGRAM_BOT_TOKEN --repo Avode05/mynbaprediction` e incolla il token.)
3. Su Telegram apri il tuo bot e scrivi **/start**. Entro ~20 minuti risponde: la tua chat è registrata (le altre chat vengono ignorate).
4. Scrivi **/bankroll 300** (il tuo importo) e, se vuoi, **/unita 1** (puntata = 1% del bankroll).

### Cosa fa
- **Tre volte al giorno, subito dopo le quote nuove (circa 9:00, 16:00 e 21:00; 17:00 e 22:00 con l'ora legale)**: fino a 3 giocate (regole dell'esperimento) con i pulsanti **✅ Ho puntato** / **⏭ Salto**. Negli aggiornamenti: 🆕 giocata nuova, 🔄 quota cambiata, ➖ non più consigliata. Se la prima partita è prima, pomeriggio 3 ore prima e sera 1 ora prima di essa.
- **La mattina**: esiti, saldo della giornata e bankroll.
- **Comandi**: `/oggi`, `/perche 1`, `/saldo`, `/storico`, `/esperimento`, `/modifica 4 1,85 3`, `/esito 4 vinta`, `/elimina 4`, `/aiuto`.
- Il bankroll del bot sta in `bankroll.json` (**repo pubblica: visibile a tutti**). È separato da QuotaLab: le giocate confermate su Telegram non compaiono lì da sole.
