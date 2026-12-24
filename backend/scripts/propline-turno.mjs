// Serve una lettura adesso? GitHub ritarda o salta gli orari: il workflow parte spesso, ma si legge UNA volta per turno (ora italiana, legale compresa).
// Quattro turni, ma con 15 partite una lettura scrive circa 26.000 righe e il tetto e' 70.000 al giorno (UTC):
// se quella del mattino supera RIGHE_MAX si salta il turno delle 12. Con 15 partite anche tre letture superano il tetto: l'ultima puo' essere rifiutata (429) e resta valida la precedente.
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const TURNI = [8.5, 12, 19, 23];   // 8.5 = 8:30
export const RIGHE_MAX = 15_000;
// { giorno, ora } italiani di un istante in millisecondi (ora con i minuti in decimali)
const roma = ms => { const [giorno, ora] = new Date(ms).toLocaleString('sv-SE', { timeZone: 'Europe/Rome' }).split(' '); return { giorno, ora: Number(ora.slice(0, 2)) + Number(ora.slice(3, 5)) / 60 }; };
// turno di oggi gia' iniziato e non ancora coperto dall'ultima lettura; null se non serve (dopo mezzanotte un turno perso non si recupera)
export function turno(adesso, ultima, righe = 0) {
  const r = roma(adesso), h = TURNI.filter(t => t <= r.ora).at(-1);
  if (h === undefined) return null;
  const u = roma(ultima);
  if (u.giorno !== r.giorno) return h;
  if (h === 12 && u.ora >= TURNI[0] && righe > RIGHE_MAX) return null;
  return u.ora >= h ? null : h;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let va = process.env.EVENTO === 'workflow_dispatch', perche = 'avvio manuale';
  if (!va) try {
    const r = await fetch(`${process.env.MNP_BASE}/api/public/latest`, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`stato ${r.status}`);
    const a = (await r.json()).acquisition, h = turno(Date.now(), (a?.fetched_at ?? 0) * 1000, a?.rows);
    va = h !== null; perche = va ? `turno delle ${h === 8.5 ? '8:30' : h}` : 'nessun turno da coprire';
  } catch (e) { perche = `Worker non raggiungibile (${e.message}): riprova il prossimo controllo`; }
  console.log(`${va ? 'LEGGO' : 'SALTO'}: ${perche}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `va=${va ? 1 : 0}\n`);
}
