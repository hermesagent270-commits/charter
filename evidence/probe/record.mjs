// Records the lease page of the door.mts harness: the page pays the first interval itself (dev mode), the door's send
// times out and the door stops the lease; the renter presses "Try again", then reloads the page.
// Usage: node record.mjs <worktree> <port> <out-dir> <label>
import { createRequire } from 'node:module';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [wt, port, outDir, label] = process.argv.slice(2);
const require = createRequire(join(wt, 'package.json'));
const { chromium } = require('playwright');
const vdir = join(outDir, `video-${label}`);
mkdirSync(vdir, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1100, height: 760 }, recordVideo: { dir: vdir, size: { width: 1100, height: 760 } } });
const page = await context.newPage();
const lease = 'c'.repeat(32);
const facts = async (step) => {
  const t = await page.evaluate(() => {
    const q = (s) => [...document.querySelectorAll(s)].map((e) => e.textContent.trim()).filter(Boolean);
    return { chip: q('.lease-head .chip'), facts: q('.fact'), legend: q('.legend span'), msgs: q('.msg') };
  });
  const line = `${step}: ${JSON.stringify(t)}`;
  console.log(line);
  return line;
};
const log = [];
await page.goto(`http://127.0.0.1:${port}/#/lease/${lease}`);
await page.getByText(/could not take this payment/).waitFor({ timeout: 20_000 });
await page.waitForTimeout(8000); // a renter reads the message; the door's 5 s status cache has expired
log.push(await facts('after first tick'));
const again = page.getByRole('button', { name: 'Try again' });
if (await again.count()) await again.click(); else console.log('no Try again button on the page');
await page.waitForTimeout(7000);
log.push(await facts('after Try again'));
await page.reload();
await page.getByText('Paid through', { exact: true }).waitFor();
await page.waitForTimeout(7000);
log.push(await facts('after reload'));
const tick = await page.evaluate(async (id) => {
  const r = await fetch(`/v1/leases/${id}/ticks`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"index":1}' });
  return `${r.status} ${await r.text()}`;
}, lease);
log.push(`door answer to the next tick (index 1): ${tick}`);
console.log(log.at(-1));
await page.waitForTimeout(500);
const video = page.video();
await context.close();
await browser.close();
renameSync(await video.path(), join(outDir, `${label}.webm`));
writeFileSync(join(outDir, `${label}.txt`), log.join('\n') + '\n');
