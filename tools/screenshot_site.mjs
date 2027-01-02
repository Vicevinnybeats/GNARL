/**
 * Screenshots the marketing site at desktop and phone sizes, one picture
 * per section, each taken once the 3D unit's camera has arrived there.
 *
 * The camera's move is a function of time, so a fixed wait would be a
 * guess at the frame rate - and under software GL a wrong one (CLAUDE.md
 * §10). The page reports window.gnarlSite.isSettled(); this asks it, after
 * a short pause so the scroll handler has run and the answer is not the
 * previous section's.
 *
 *   cd site && npm run build
 *   (cd dist && python3 -m http.server 4174 --bind 127.0.0.1 &)
 *   node ../tools/screenshot_site.mjs <output-directory>
 */
import { chromium } from 'playwright';

const OUT = process.argv[2] ?? '.';
const URL = process.env.GNARL_SITE_URL ?? 'http://127.0.0.1:4174/index.html';

const browser = await chromium.launch({
  executablePath: process.env.GNARL_CHROMIUM ?? '/opt/pw-browsers/chromium',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

const DEVICES = [
  { name: 'desktop', viewport: { width: 1440, height: 900 } },
  { name: 'mobile', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];

const errors = [];

for (const device of DEVICES) {
  const page = await browser.newPage({ ...device, deviceScaleFactor: Number(process.env.GNARL_SCALE ?? 1) });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${device.name}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${device.name}: ${e}`));

  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => window.gnarlSite?.ready);

  const ids = await page.evaluate(() => [...document.querySelectorAll('[data-pose]')].map((s) => s.id));
  for (const [i, id] of ids.entries()) {
    await page.evaluate((sid) => {
      const s = document.getElementById(sid);
      if (!s) return;
      const y = s.offsetTop + s.offsetHeight / 2 - window.innerHeight / 2;
      document.documentElement.style.scrollBehavior = 'auto';
      window.scrollTo(0, Math.max(0, y));
    }, id);
    await page.waitForTimeout(700);
    await page.waitForFunction(() => window.gnarlSite?.isSettled() ?? true, null, { timeout: 60000, polling: 250 }).catch(() => {
      errors.push(`${device.name}: ${id} never settled`);
    });
    await page.waitForTimeout(300);
    const file = `${OUT}/${device.name}-${String(i).padStart(2, '0')}-${id}.png`;
    await page.screenshot({ path: file });
    console.log(file);
  }
  await page.close();
}

await browser.close();
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
