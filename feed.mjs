import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const URL_NOVINKY = 'https://www.bookport.cz/knihy/novinky/?sort=Newest';

const esc = s => s.replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(URL_NOVINKY, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.bookitem .bookitem-title a', { timeout: 60000 });

const books = await page.$$eval('.bookitem', cards => cards.map(card => {
  const a = card.querySelector('.bookitem-title a');
  const img = card.querySelector('.bookitem-cover img');
  const src = img?.getAttribute('data-src') || img?.getAttribute('src');
  return a && {
    title: a.textContent.trim(),
    link: a.href,
    author: card.querySelector('.bookitem-author')?.textContent.trim() ?? '',
    image: src ? new URL(src, location.href).href : ''
  };
}).filter(Boolean));

await browser.close();
if (!books.length) throw new Error('Nenašli sa žiadne knihy');

const items = books.map(b => {
  const html = `${b.image ? `<img src="${esc(b.image)}"><br>` : ''}${esc(b.author)}`;
  return `<item>
<title>${esc(b.title)}</title>
<link>${esc(b.link)}</link>
<guid>${esc(b.link)}</guid>
<description>${esc(html)}</description>
${b.image ? `<media:thumbnail url="${esc(b.image)}"/>` : ''}
</item>`;
}).join('\n');

await mkdir('public', { recursive: true });
await writeFile('public/feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
<title>Bookport – novinky</title>
<link>${esc(URL_NOVINKY)}</link>
<description>Nové knihy na Bookporte</description>
${items}
</channel>
</rss>
`);
console.log(`Hotovo, počet kníh: ${books.length}`);
