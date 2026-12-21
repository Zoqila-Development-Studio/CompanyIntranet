import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const fixture = JSON.parse(fs.readFileSync(new URL('./private-fixtures.json', import.meta.url), 'utf8'));
const scene = process.env.PRIVACY_UI_SCENE;
assert.ok(['admin', 'phone'].includes(scene));
const actor = fixture.actors[scene === 'admin' ? 'admin' : 'employee'];
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
export async function setup(page, context, options) {
  if (options.phase === 'beforeNavigate') {
    await page.goto(fixture.base, { waitUntil: options.engine === 'puppeteer' ? 'networkidle0' : 'networkidle' });
    if (await page.evaluate(() => !!document.querySelector('input[type=email]'))) {
      await page.evaluate(value => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        for (const [selector, text] of [['input[type=email]', value.email], ['input[type=password]', value.password]]) {
          const input = document.querySelector(selector); set.call(input, text); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Sign in').click();
      }, { email: actor.email, password: actor.password });
    }
    await page.waitForFunction(() => location.pathname === '/dashboard');
    return;
  }
  if (scene === 'admin') {
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent.trim().startsWith('06 Effective override')));
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim().startsWith('06 Effective override')).click());
    await page.waitForSelector('[role=dialog]');
    await page.waitForFunction(() => [...document.querySelectorAll('[role=dialog] label')].some(label => label.textContent.includes('Privacy display override') && label.querySelector('select')?.value === 'private'));
    await page.evaluate(() => { const select = [...document.querySelectorAll('[role=dialog] label')].find(label => label.textContent.includes('Privacy display override')).querySelector('select'); select.scrollIntoView({ block: 'center' }); select.focus(); });
  } else {
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'New booking' && !button.disabled));
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'New booking').click());
    await page.waitForSelector('[role=dialog]');
    await page.evaluate(value => {
      const select = document.querySelector('[role=dialog] select[aria-label="Booking room"]');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, value); select.dispatchEvent(new Event('change', { bubbles: true }));
    }, fixture.rooms.mandatoryPublic.id);
    await page.waitForFunction(() => { const label = [...document.querySelectorAll('[role=dialog] label')].find(label => label.textContent.includes('Private booking')); const input = label?.querySelector('input'); return input?.disabled && !input.checked; });
    await page.evaluate(value => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      const labels = [...document.querySelectorAll('[role=dialog] label')];
      for (const [labelText, text] of [['Title', 'Phone policy preview'], ['Start', value + 'T14:00'], ['End', value + 'T15:00']]) {
        const input = labels.find(label => label.textContent.trim().toLowerCase() === labelText.toLowerCase())?.querySelector('input');
        if (input) { set.call(input, text); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); }
      }
      const label = labels.find(label => label.textContent.includes('Private booking')); label.scrollIntoView({ block: 'center' });
    }, fixture.day);
  }
  await delay(450);
  const geometry = await page.evaluate(scene => {
    const dialog = document.querySelector('[role=dialog]');
    const labels = [...dialog.querySelectorAll('label')];
    const target = scene === 'admin' ? labels.find(label => label.textContent.includes('Privacy display override')).querySelector('select') : labels.find(label => label.textContent.includes('Private booking')).querySelector('input');
    const rect = target.getBoundingClientRect();
    const checked = label => labels.find(item => item.textContent.trim() === label)?.querySelector('input')?.checked;
    return { viewport: { width: innerWidth, height: innerHeight }, documentWidth: document.documentElement.scrollWidth, dialogWidth: dialog.getBoundingClientRect().width, target: { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }, enabled: checked('Allow privacy selection'), fallback: checked('Private by default'), mandatory: checked('Require privacy default for employees'), override: scene === 'admin' ? target.value : undefined, disabled: target.disabled, checked: target.checked, bodyBackground: getComputedStyle(document.body).backgroundColor };
  }, scene);
  assert.ok(geometry.documentWidth <= geometry.viewport.width + 2);
  assert.ok(geometry.dialogWidth <= geometry.viewport.width + 2);
  assert.ok(geometry.target.top >= 0 && geometry.target.bottom <= geometry.viewport.height);
  if (scene === 'admin') { assert.equal(geometry.enabled, true); assert.equal(geometry.fallback, false); assert.equal(geometry.mandatory, false); assert.equal(geometry.override, 'private'); }
  else { assert.equal(geometry.disabled, true); assert.equal(geometry.checked, false); assert.equal(geometry.bodyBackground, 'rgb(15, 23, 42)'); }
  fs.appendFileSync(path.join(options.runRoot, 'policy-geometry.jsonl'), JSON.stringify({ scene, engine: options.engine, index: options.index, ...geometry }) + '\n');
}
