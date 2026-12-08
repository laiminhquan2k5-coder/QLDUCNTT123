// node shots.mjs <appDir> <outDir> <targets.json> [name ...]
// Target: {name, account|accounts, route, statuses?, fill?: [[selector, text]], click?: [selector], hide?: [selector], waitFor?: text, shot?: selector, height?}
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, outDir, targetsPath, ...only] = process.argv.slice(2);
const targets = JSON.parse(await readFile(targetsPath, 'utf8')).filter(t => !only.length || only.includes(t.name));
const { chromium } = await import(pathToFileURL(join(appDir, 'node_modules/playwright/index.mjs')).href);
await mkdir(outDir, { recursive: true });
const data = await mkdtemp(join(tmpdir(), 'hlc-shots-'));
const server = spawn(process.execPath, ['server.mjs'], { cwd: appDir, env: { ...process.env, PORT: '0', HLC_DATA_DIR: data, HLC_SEED_SAMPLES: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
const origin = await new Promise(resolve => { let out = ''; server.stdout.on('data', b => { out += b; const m = /http:\/\/127\.0\.0\.1:\d+/.exec(out); if (m) resolve(m[0]); }); });
const browser = await chromium.launch({ channel: 'msedge', args: ['--lang=vi'] });
const errors = [];
async function open(t, account) {
  const page = await browser.newPage({ viewport: { width: t.width ?? 1366, height: t.height ?? 860 }, locale: 'vi-VN' });
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(`${t.name}: ${e.message}`));
  page.on('dialog', d => d.accept());
  await page.goto(origin);
  if (account === 'login') return { page, hash: '' };
  await page.locator('input[name=username]').fill(account);
  await page.locator('input[type=password]').first().fill('HousingDemo!2026');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.locator('.page-heading').first().waitFor();
  let hash = t.route ?? '';
  if (t.statuses) {
    const list = await page.evaluate(async () => (await (await fetch('/api/applications')).json()).applications);
    const me = await page.evaluate(async () => (await (await fetch('/api/me')).json()).user);
    const found = list.find(a => t.statuses.includes(a.status) && (t.mine === undefined || (t.mine ? true : true)));
    if (!found) { await page.close(); return null; }
    hash = hash.replace('APP', `applications/${found.id}`);
  }
  return { page, hash };
}
try {
  for (const t of targets) {
    let opened = null;
    for (const account of t.accounts ?? [t.account]) { opened = await open(t, account); if (opened) break; }
    if (!opened) { errors.push(`${t.name}: no account has ${t.statuses}`); continue; }
    const { page, hash } = opened;
    try {
      if (hash) { await page.goto(`${origin}/#/${hash}`); await page.locator('.page-heading').first().waitFor(); }
      for (const [selector, text] of t.fill ?? []) { await page.locator(selector).first().fill(text); await page.waitForTimeout(300); }
      for (const selector of t.click ?? []) { await page.locator(selector).first().click(); await page.waitForTimeout(500); }
      for (const selector of t.hide ?? []) await page.locator(selector).evaluateAll(els => els.forEach(e => { e.style.display = 'none'; }));
      if (t.waitFor) await page.getByText(t.waitFor).first().waitFor();
      await page.waitForTimeout(600);
      if (t.shot) await page.locator(t.shot).first().screenshot({ path: join(outDir, `${t.name}.png`) });
      else await page.screenshot({ path: join(outDir, `${t.name}.png`), fullPage: !!t.full });
    } catch (e) { errors.push(`${t.name}: ${e.message.split('\n')[0]}`); }
    await page.close();
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(errors.length ? errors.join('\n') : 'no errors');
