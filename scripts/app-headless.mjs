// Apre una versione dell'app in un browser invisibile con i dati passati ed esegue fn nella pagina.
// Lo usano esperimento.mjs e storico-modello.mjs. Serve Playwright (installato dalla GitHub Action).
import { readFile } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);

export async function conApp(html, dataTxt, fn) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    const page = await ctx.newPage();
    await page.route('**/*', async route => {
      const u = route.request().url();
      if (u === 'http://app.local/' || u.endsWith('/index.html')) return route.fulfill({ body: html, contentType: 'text/html' });
      if (u.includes('data.json')) return route.fulfill({ body: dataTxt, contentType: 'application/json' });
      if (u.startsWith('http://app.local/')) {
        try { return route.fulfill({ body: await readFile(new URL(u.slice(17).split('?')[0], ROOT)) }); }
        catch { return route.fulfill({ status: 404, body: '' }); }
      }
      return route.abort();
    });
    await page.goto('http://app.local/');
    await page.waitForFunction('typeof META !== "undefined" && META !== null', null, { timeout: 30000 });
    return await page.evaluate(fn);
  } finally { await browser.close(); }
}
