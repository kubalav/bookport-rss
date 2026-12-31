import { chromium } from 'playwright';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';

const esc = s => s.replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

const files = (await readdir('feeds')).filter(f => f.endsWith('.json'));
await mkdir('public', { recursive: true });
const browser = await chromium.launch();
let ok = 0;

for (const file of files) {
  const page = await browser.newPage();
  try {
    const cfg = JSON.parse(await readFile(`feeds/${file}`, 'utf8'));
    await page.goto(cfg.url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(cfg.item, { state: 'attached', timeout: 60000 });
    await page.waitForTimeout(3000);

    const list = await page.$$eval(cfg.item, (cards, cfg) => cards.map(card => {
      const pick = s => !s ? null : s === ':scope' ? card : card.querySelector(s);
      const a = pick(cfg.link);
      if (!a?.href) return null;
      const img = pick(cfg.image);
      const src = img && (img.getAttribute('data-src') || img.getAttribute('data-lazy-src')
        || img.getAttribute('src') || img.getAttribute('srcset')?.split(' ')[0]);
      return {
        title: a.textContent.trim() || a.title,
        link: a.href,
        content: pick(cfg.content)?.textContent.trim() ?? '',
        image: src ? new URL(src, location.href).href : ''
      };
    }).filter(Boolean), cfg);
    if (!list.length) throw new Error('Žiadne položky');

    if (cfg.detail) {
      for (const i of list.slice(0, 30)) {
        try {
          await page.goto(i.link, { waitUntil: 'domcontentloaded' });
          const el = await page.waitForSelector(cfg.detail, { state: 'attached', timeout: 15000 });
          const text = (await el.innerText()).trim();
          i.content = [i.content, text].filter(Boolean).join('\n\n');
        } catch {
          console.log(`Bez obsahu: ${i.link}`);
        }
      }
    }

    const items = list.map(i => {
      const html = (i.image ? `<img src="${esc(i.image)}"><br>` : '') + esc(i.content).replace(/\n/g, '<br>');
      return `<item><title>${esc(i.title)}</title><link>${esc(i.link)}</link>` +
        `<guid>${esc(i.link)}</guid><description>${esc(html)}</description>` +
        (i.image ? `<media:thumbnail url="${esc(i.image)}"/>` : '') + '</item>';
    }).join('\n');

    const name = file.replace(/\.json$/, '.xml');
    await writeFile(`public/${name}`, `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>
<title>${esc(cfg.title)}</title><link>${esc(cfg.url)}</link>
<description>${esc(cfg.title)}</description>
${items}
</channel></rss>
`);
    console.log(`${name}: ${list.length} položiek`);
    ok++;
  } catch (e) {
    console.log(`::warning::${file}: ${e.message.split('\n')[0]}`);
  } finally {
    await page.close();
  }
}

await browser.close();
if (!ok) throw new Error('Nevytvoril sa žiadny feed');
