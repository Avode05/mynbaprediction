/* Whitelist dei bookmaker: solo concessionari presenti nell'elenco ADM del gioco a distanza, letto il 22/12/2026 (Betpoint, Elabet: 23/12/2026) su
   https://www.adm.gov.it/portale/monopoli/giochi/gioco_distanza/gioco_dist_concessionari
   Tutto cio' che non e' qui dentro viene scartato (quote PropLine, linee nei dati, importazioni).
   auto = quote raccolte automaticamente (PropLine); nba = mercati NBA verificati con dati reali:
     'si' = visti in un'acquisizione reale, 'nd' = non verificato (non significa che il bookmaker non li offra).
   gruppo = stesso concessionario: le quote possono non essere indipendenti. */
globalThis.MNP_BOOKS = {
  verificato: '2026-12-22',
  fonte: 'https://www.adm.gov.it/portale/monopoli/giochi/gioco_distanza/gioco_dist_concessionari',
  lista: {
    eplay24:        { nome: 'ePlay24',      societa: 'E-play 24 Ita Limited', conc: '16004', sito: 'www.eplay24.it', gruppo: 'eplay24', auto: true, nba: { full: 'si', q1: 'nd' } },
    lottomatica:    { nome: 'Lottomatica',  societa: 'Goldbet Better Organization Italy S.p.a. (GBO Italy)', conc: '16010', sito: 'www.lottomatica.it', gruppo: 'gbo', auto: true, nba: { full: 'si', q1: 'nd' } },
    williamhill_it: { nome: 'William Hill', societa: 'William Hill Malta Plc', conc: '16044', sito: 'www.williamhill.it', gruppo: 'williamhill', auto: true, nba: { full: 'si', q1: 'nd' } },
    betpoint:       { nome: 'Betpoint',     societa: 'Betpoint S.r.l.', conc: '16034', sito: 'www.betpoint.it', gruppo: 'betpoint', auto: true, nba: { full: 'si', q1: 'nd' } },
    domusbet:       { nome: 'Domusbet',     societa: 'Domus Bet S.r.l.', conc: '16002', sito: 'www.domusbet.it', gruppo: 'domusbet', auto: false, nba: { full: 'nd', q1: 'si' } },
    goldbet:        { nome: 'Goldbet',      societa: 'Goldbet Better Organization Italy S.p.a. (GBO Italy)', conc: '16009', sito: 'www.goldbet.it', gruppo: 'gbo', auto: false, nba: { full: 'nd', q1: 'nd' } },
    snai:           { nome: 'Snai',         societa: 'Snaitech Spa', conc: '16032', sito: 'www.snai.it', gruppo: 'snai', auto: true, nba: { full: 'si', q1: 'si' } },   // automatico solo il 1° quarto
    elabet:         { nome: 'Elabet',       societa: 'Italix Gaming Limited', conc: '16036', sito: 'www.elabet.it', gruppo: 'elabet', auto: true, nba: { full: 'si', q1: 'nd' } },
    sisal:          { nome: 'Sisal',        societa: 'Sisal Italia S.p.a.', conc: '16020', sito: 'www.sisal.it', gruppo: 'sisal', auto: false, nba: { full: 'nd', q1: 'nd' } },
    eurobet:        { nome: 'Eurobet',      societa: 'Eurobet Italia S.r.l. Unipersonale', conc: '16012', sito: 'www.eurobet.it', gruppo: 'eurobet', auto: false, nba: { full: 'nd', q1: 'nd' } },
    planetwin365:   { nome: 'Planetwin365', societa: 'Pwo S.p.a.', conc: '16007', sito: 'www.planetwin365.it', gruppo: 'pwo', auto: false, nba: { full: 'nd', q1: 'nd' } },
    bet365:         { nome: 'bet365',       societa: 'Hillside (New Media Malta) Plc', conc: '16030', sito: 'www.bet365.it', gruppo: 'bet365', auto: false, nba: { full: 'nd', q1: 'nd' } },
    betflag:        { nome: 'Betflag',      societa: 'Betflag S.p.a.', conc: '16008', sito: 'www.betflag.it', gruppo: 'betflag', auto: false, nba: { full: 'nd', q1: 'nd' } }
  },
  // esteri letti da PropLine SOLO per i mercati in mk, dove gli italiani mancano o sono pochi: riferimento, senza concessione ADM, mai contati come conferma
  esteri: {
    draftkings: { nome: 'DraftKings (USA)', breve: 'DraftK.', paese: 'USA', mk: ['pts1q', 'reb1q', 'ast1q'] },
    fanduel: { nome: 'FanDuel (USA)', breve: 'FanDuel', paese: 'USA', mk: ['pts1q', 'reb1q', 'ast1q'] },
    stoiximan: { nome: 'Stoiximan (Grecia)', breve: 'Stoixim.', paese: 'Grecia', mk: ['ftm', 'fta', 'fga', 'fg3a'] }
  },
  // chiave ufficiale a partire da chiave, nome o dominio .it scritti dall'utente; null se non e' in whitelist
  trova(x) { const n = s => String(s || '').toLowerCase().replace(/^www\.|\.it$|[^a-z0-9]/g, ''), q = n(x); return q ? Object.keys(this.lista).find(k => n(k) === q || n(this.lista[k].nome) === q || n(this.lista[k].sito) === q) || null : null; }
};
