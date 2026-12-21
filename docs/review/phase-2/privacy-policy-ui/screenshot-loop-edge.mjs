#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const args = parseArgs(process.argv.slice(2));
const repo = path.resolve(args.repo ?? process.cwd());
const url = required(args.url, '--url is required');
const loops = Number(args.loops ?? 3);
const waitMs = Number(args.wait ?? 1500);
const viewport = parseViewport(args.viewport ?? '1440x900');
const selector = args.selector ?? null;
const runRoot = path.join(repo, 'tmp', 'screenshot-loop', new Date().toISOString().replace(/[:.]/g, '-'));
const consoleLogPath = path.join(runRoot, 'console.jsonl');

fs.mkdirSync(runRoot, { recursive: true });

const setupModule = args.setup ? await import(pathToFileURL(path.resolve(args.setup)).href) : null;
const summary = {
  url,
  repo,
  runRoot,
  loops,
  viewport,
  selector,
  playwright: [],
  puppeteer: []
};

await runPlaywright();
await runPuppeteer();

fs.writeFileSync(path.join(runRoot, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));

async function runPlaywright() {
  const playwright = await importFrom(repo, 'playwright');
  const chromium = playwright.chromium ?? playwright.default?.chromium;
  if (!chromium) {
    throw new Error('Playwright chromium launcher was not found.');
  }
  const userDataDir = path.join(runRoot, 'playwright-user-data');
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: true,
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    viewport,
    recordHar: { path: path.join(runRoot, 'playwright.har') }
  });
  const page = context.pages()[0] ?? await context.newPage();
  wirePage(page, 'playwright');

  try {
    for (let index = 1; index <= loops; index += 1) {
      await capture(page, context, 'playwright', index);
    }
  } finally {
    await context.close();
  }
}

async function runPuppeteer() {
  const puppeteerModule = await importFrom(repo, 'puppeteer');
  const puppeteer = puppeteerModule.default ?? puppeteerModule;
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    userDataDir: path.join(runRoot, 'puppeteer-user-data'),
    defaultViewport: viewport,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage();
  wirePage(page, 'puppeteer');

  try {
    for (let index = 1; index <= loops; index += 1) {
      await capture(page, browser, 'puppeteer', index);
    }
  } finally {
    await browser.close();
  }
}

async function capture(page, context, engine, index) {
  if (setupModule?.setup) {
    await setupModule.setup(page, context, { engine, index, runRoot, phase: 'beforeNavigate' });
  }

  await page.goto(url, { waitUntil: engine === 'puppeteer' ? 'networkidle0' : 'networkidle', timeout: 45000 });

  if (selector) {
    await page.waitForSelector(selector, { timeout: 15000 });
  }

  if (setupModule?.setup) {
    await setupModule.setup(page, context, { engine, index, runRoot, phase: 'afterNavigate' });
  }

  await delay(waitMs);
  const screenshotPath = path.join(runRoot, `${engine}-loop-${String(index).padStart(2, '0')}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: false });
  const blank = await isPageVisuallyBlank(page);
  const entry = { index, screenshotPath, blank };
  summary[engine].push(entry);

  if (blank) {
    throw new Error(`${engine} loop ${index} appears visually blank: ${screenshotPath}`);
  }
}

function wirePage(page, engine) {
  page.on('console', (message) => {
    appendConsole({ engine, type: message.type(), text: message.text() });
  });
  page.on('pageerror', (error) => {
    appendConsole({ engine, type: 'pageerror', text: error.message });
  });
}

function appendConsole(entry) {
  fs.appendFileSync(consoleLogPath, `${JSON.stringify({ time: new Date().toISOString(), ...entry })}\n`);
}

async function isPageVisuallyBlank(page) {
  return page.evaluate(() => {
    const bodyText = document.body?.innerText?.trim() ?? '';
    const meaningfulElements = document.querySelectorAll('body *').length;
    const rect = document.body?.getBoundingClientRect();
    return bodyText.length === 0 && meaningfulElements < 3 && (!rect || rect.height < 20);
  });
}

async function importFrom(repoRoot, packageName) {
  try {
    return await import(packageName);
  } catch (firstError) {
    const packageRoots = [
      repoRoot,
      path.join(repoRoot, 'tmp'),
      path.join(repoRoot, 'frontend'),
      path.join(repoRoot, 'backend')
    ];

    for (const packageRoot of packageRoots) {
      try {
        const requireFromRoot = createRequire(path.join(packageRoot, 'package.json'));
        const resolved = requireFromRoot.resolve(packageName);
        return import(pathToFileURL(resolved).href);
      } catch {
        // Try the next workspace.
      }
    }

    throw firstError;
  }
}

function parseArgs(values) {
  const parsed = {};
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (!value.startsWith('--')) continue;
    const key = value.slice(2);
    const next = values[index + 1];
    if (!next || next.startsWith('--')) {
      parsed[key] = true;
    } else {
      parsed[key] = next;
      index += 1;
    }
  }
  return parsed;
}

function parseViewport(value) {
  const match = /^(\d+)x(\d+)$/.exec(value);
  if (!match) {
    throw new Error(`Invalid viewport "${value}". Use WIDTHxHEIGHT.`);
  }
  return { width: Number(match[1]), height: Number(match[2]) };
}

function required(value, message) {
  if (!value) {
    throw new Error(message);
  }
  return value;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
