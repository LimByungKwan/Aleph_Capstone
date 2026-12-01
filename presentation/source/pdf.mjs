import { chromium } from 'playwright-core';
const [,, html, pdf, pngDir] = process.argv;
const b = await chromium.launch({ channel: 'chrome', args: ['--allow-file-access-from-files'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto('file:///' + html, { waitUntil: 'networkidle' });
await p.evaluate(() => document.fonts.ready);
console.log('font ok:', await p.evaluate(() => document.fonts.check('700 20px "Pretendard Variable"')));
// overflow check
console.log(JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('.slide')].map((s, i) => {
  const r = s.getBoundingClientRect(); const bad = [];
  s.querySelectorAll('*').forEach(e => { const q = e.getBoundingClientRect(); if (q.width && (q.bottom > r.bottom - 70 || q.right > r.right + 1) && !e.closest('.foot') && getComputedStyle(e).position !== 'absolute' && e.tagName !== 'IMG') bad.push((e.className || e.tagName) + ':' + Math.round(q.bottom - r.top)); });
  return [i + 1, bad.slice(0, 4)];
}).filter(x => x[1].length))));
if (pngDir) {
  const n = await p.evaluate(() => document.querySelectorAll('.slide').length);
  for (let i = 0; i < n; i++) {
    const el = (await p.$$('.slide'))[i];
    await el.screenshot({ path: `${pngDir}/s${String(i + 1).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 80 });
  }
}
await p.emulateMedia({ media: 'print' });
await p.pdf({ path: pdf, width: '1920px', height: '1080px', printBackground: true, preferCSSPageSize: true });
await b.close();
console.log('pdf done');
