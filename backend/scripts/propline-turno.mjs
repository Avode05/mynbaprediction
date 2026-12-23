// Serve una lettura adesso? GitHub ritarda o salta gli orari: il workflow parte spesso, ma si legge UNA volta per turno (ora italiana, legale compresa).
// Tre turni e non di piu': con 15 partite una lettura scrive circa 26.000 righe e il tetto e' 70.000 al giorno (UTC).
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const TURNI = [12, 19, 23];
// { giorno, ora } italiani di un istante in millisecondi
const roma = ms => { const [giorno, ora] = new Date(ms).toLocaleString('sv-SE', { timeZone: 'Europe/Rome' }).split(' '); return { giorno, ora: Number(ora.slice(0, 2)) }; };
// turno di oggi gia' iniziato e non ancora coperto dall'ultima lettura; null se non serve (dopo mezzanotte un turno perso non si recupera)
export function turno(adesso, ultima) {
  const r = roma(adesso), h = TURNI.filter(t => t <= r.ora).at(-1);
  if (h === undefined) return null;
  const u = roma(ultima);
  return u.giorno === r.giorno && u.ora >= h ? null : h;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let va = process.env.EVENTO !== 'schedule', perche = 'avvio manuale';
  if (!va) try {
    const r = await fetch(`${process.env.MNP_BASE}/api/public/latest`, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`stato ${r.status}`);
    const h = turno(Date.now(), ((await r.json()).acquisition?.fetched_at ?? 0) * 1000);
    va = h !== null; perche = va ? `turno delle ${h}` : 'nessun turno da coprire';
  } catch (e) { perche = `Worker non raggiungibile (${e.message}): riprova il prossimo controllo`; }
  console.log(`${va ? 'LEGGO' : 'SALTO'}: ${perche}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `va=${va ? 1 : 0}\n`);
}
