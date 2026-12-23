# MyNbaPrediction: guida (tutto gratis)

## Come funziona
```
ESPN (gratis, senza chiave) ────► update-data.mjs ─► data.json ─► index.html (l'app)
                                                                       ▲
PropLine (quote dei bookmaker) ─► propline-sync ─► database privato ───┘ (serve l'accesso)
```
- **ESPN** fornisce partite, rose, infortunati, partite giocate (stagione attuale e precedente)
  e i box score di tutta la lega degli ultimi 45 giorni, usati per il matchup.
- **PropLine** è l'unica fonte delle quote (ogni 4 ore). Nell'app tocca **Accedi** e inserisci la password;
  senza accesso vedi solo linee **stimate**.

## Funzioni
| Funzione | Cosa fa |
|---|---|
| Hit rate L5/L10/L20 | % di partite sopra o sotto la linea |
| 👥 **Con / Senza** | scegli più giocatori (con o senza) e tutto viene ricalcolato solo sulle partite che rispettano i filtri. "Senza gli assenti di stasera" li seleziona in automatico |
| **Matchup 0-100** | quanto l'avversario concede in quella statistica al ruolo del giocatore (guardie, ali, centri), confrontato con le altre 29 squadre |
| Fiducia 0-100 | combinazione degli hit rate |
| Linee bookmaker | linea più comune tra i bookmaker e quota migliore. Interruttore "Solo linee dei bookmaker" |

## File
| File | A cosa serve |
|---|---|
| `index.html` | l'app |
| `data.json` | i dati del giorno (creato dallo script) |
| `defense-cache.json` | box score già scaricati (così ogni giorno scarica solo quelli nuovi) |
| `scripts/update-data.mjs` | scarica i dati veri |
| `.github/workflows/update-data.yml` | aggiornamento automatico giornaliero |
| `manifest.json`, `sw.js`, `icon.svg` | servono a installarla sul telefono |
| `serve.js` | per provarla sul PC: `node serve.js` → http://localhost:8080 |

---

## Inserire le linee a mano (modo attuale)
1. Tocca un giocatore per aprire la sua scheda e scegli la statistica (Punti, Rimbalzi, …).
2. Nel riquadro **✏️ Inserisci la linea del tuo bookmaker** scrivi la linea
   (o usa **−** e **+** per spostarla di 0,5) e, se vuoi, le quote over e under.
3. Premi **Salva linea** (o Invio). Hit rate, Fiducia e grafico si ricalcolano subito
   e la card mostra **MIA LINEA**.
4. **Torna alla stimata** cancella la tua linea.

- L'interruttore **"Solo le linee che ho inserito"** mostra solo le props che hai compilato.
- Le linee sono salvate **sul dispositivo** (telefono o PC) dove le scrivi e si cancellano da sole
  quando la partita è passata. Se le inserisci sul PC non le vedi sul telefono.

---

## Pubblicarla online con aggiornamento automatico (GitHub, gratis)
1. Registrati su https://github.com → **+ → New repository** → nome `mynbaprediction`, **Public** → Create.
2. **uploading an existing file**: trascina tutti i file e le cartelle **tranne `.env`**, poi Commit.
   > Se `.github` non viene caricata: **Add file → Create new file**, nome
   > `.github/workflows/update-data.yml` e incolla il contenuto.
3. **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save.**
   L'app sarà su `https://TUONOME.github.io/mynbaprediction/`.
4. **Actions** → abilita → **Aggiorna dati NBA → Run workflow**. Da ora gira ogni sera alle 22:00.

## Installarla sul telefono
- **Android (Chrome)**: menu ⋮ → *Installa app*
- **iPhone (Safari)**: Condividi → *Aggiungi alla schermata Home*

## Note
- I dati ESPN sono pubblici ma non ufficiali: possono cambiare senza avviso.
  Se un giorno non si aggiorna, guarda gli errori in **Actions**.
- Con/Senza con poche partite (meno di 5) è poco affidabile: guarda il numero 👥 sulla card.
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
- **Giocate del giorno: sospese** dal 23/12/2026 (usavano The Odds API). Le quote PropLine sono nell'app.
- **La mattina**: esiti, saldo della giornata e bankroll.
- **Comandi**: `/oggi`, `/perche 1`, `/saldo`, `/storico`, `/esperimento`, `/modifica 4 1,85 3`, `/esito 4 vinta`, `/elimina 4`, `/aiuto`.
- Il bankroll del bot sta in `bankroll.json` (**repo pubblica: visibile a tutti**).
