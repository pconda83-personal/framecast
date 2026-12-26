// Draws the names "Framecast" and "Framecast Go" as on Steam: the Righteous font (SIL Open Font License 1.1) in the
// logo's colours. Pictures, so a visitor's browser never asks Google for the font. Needs the internet:
//   node scripts/make-name.js     writes site/img/name.webp and name-go.webp
const path = require('path');
const puppeteer = require('puppeteer-core');
const { findBrowser } = require('../app/paths');

const NAMES = { 'name.webp': 'Framecast', 'name-go.webp': 'Framecast Go' };
const COLOURS = '#22d3ee, #6366f1, #d946ef'; // left to right, as in site/logo.svg

(async () => {
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: true });
  for (const [file, name] of Object.entries(NAMES)) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 300, deviceScaleFactor: 2 });
    await page.setContent(
      `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Righteous&text=Framecast%20Go">
      <style>body { margin: 0; background: transparent }
        span { display: inline-block; font: 120px/1 Righteous; white-space: nowrap; padding: 4px 4px 0;
          background: linear-gradient(90deg, ${COLOURS}) text; color: transparent }</style><span>${name}</span>`,
      { waitUntil: 'networkidle0' },
    );
    if (!(await page.evaluate(async () => (await document.fonts.load('80px Righteous')).length)))
      throw new Error('Righteous did not load: is there internet?');
    const box = await (await page.$('span')).boundingBox();
    await page.screenshot({
      path: path.join(__dirname, '..', 'site', 'img', file),
      type: 'webp',
      quality: 95,
      omitBackground: true,
      clip: box,
    });
    console.log(file, Math.round(box.width) + ' x ' + Math.round(box.height));
  }
  await browser.close();
})();
