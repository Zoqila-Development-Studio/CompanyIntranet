import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
const base = process.env.REVIEW_URL || "http://127.0.0.1:5186",
  api = process.env.REVIEW_API || "http://localhost:3186/api",
  dir = process.env.REVIEW_OUTPUT || "tmp/whiteboards-review";
if (
  !path
    .resolve(dir)
    .toLowerCase()
    .startsWith((path.resolve("tmp") + path.sep).toLowerCase())
)
  throw Error("Keep review artifacts under this repository tmp directory");
fs.mkdirSync(dir, { recursive: true });
const browserTemp = path.resolve(dir, "browser-temp");
fs.mkdirSync(browserTemp, { recursive: true });
process.env.TEMP = browserTemp;
process.env.TMP = browserTemp;
const testedCommit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const evidence = {};
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const visibleElements = (scene) => scene.elements.filter((e) => !e.isDeleted);
// Excalidraw's restore path canonicalizes empty bindings and clears the
// transient freehand pointer. Compare every persistent element property.
const persistentElements = (scene) => visibleElements(scene).map(({ lastCommittedPoint, ...element }) => ({ ...element, boundElements: element.boundElements || [] }));
function assertDrawing(scene) {
  for (const type of ["text", "rectangle", "ellipse", "arrow", "freedraw", "image"])
    assert.ok(visibleElements(scene).some((e) => e.type === type), "Missing " + type);
}
function assertRoundTrip(scene, exported) {
  assert.deepEqual(persistentElements(scene), persistentElements(exported));
  for (const [id, file] of Object.entries(exported.files)) {
    assert.equal(scene.files[id].dataURL, file.dataURL);
    assert.equal(scene.files[id].mimeType, file.mimeType);
  }
  assertDrawing(scene);
}
if (
  !["localhost", "127.0.0.1"].includes(new URL(base).hostname) ||
  !["localhost", "127.0.0.1"].includes(new URL(api).hostname)
)
  throw Error("Browser review is restricted to local environments");
const checks = [],
  errors = [],
  external = [];
let browser, p, context;
const runId = Date.now();
const log = (x) => {
  checks.push(x);
  console.log("PASS", x);
};
const saved = async (page) => {
  await page.waitForTimeout(1100);
  await page.locator('[data-save-status="saved"]').waitFor({ timeout: 20000 });
};
async function login(
  page,
  email = process.env.REVIEW_USER_EMAIL || "user@company.com",
  password = process.env.REVIEW_USER_PASSWORD || "user123",
) {
  await page.goto(base);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/dashboard");
}
async function document(page, id) {
  return page
    .evaluate(
      async ({ api, id }) => {
        const r = await fetch(api + "/whiteboards/" + id, {
          headers: {
            Authorization: "Bearer " + localStorage.getItem("auth_token"),
          },
        });
        return r.json();
      },
      { api, id },
    )
    .then((x) => x.data);
}
async function untilDocument(page, id, predicate) {
  for (let i = 0; i < 120; i++) {
    const d = await document(page, id);
    if (d && predicate(d)) return d;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw Error("Document did not reach expected state");
}
const watch = (page) => {
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (
      /^https?:/.test(r.url()) &&
      !["localhost", "127.0.0.1"].includes(new URL(r.url()).hostname)
    )
      external.push(r.url());
  });
  page.on("dialog", (d) => d.accept());
};
async function stroke(page, tool, x, y, dx, dy) {
  await page
    .getByTestId("toolbar-" + tool)
    .locator("xpath=..")
    .click();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 12 });
  await page.mouse.up();
}
try {
  browser = await chromium.launch();
  context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  p = await context.newPage();
  watch(p);
  await login(p);
  await p.goto(base + "/profile");
  await p
    .getByRole("link", { name: "Open My Whiteboards", exact: true })
    .click();
  await p
    .getByRole("heading", { name: "My Whiteboards", exact: true })
    .waitFor();
  log("profile and main library navigation");
  await p
    .getByRole("button", {
      name: /New whiteboard|Create your first whiteboard/,
    })
    .first()
    .click();
  await p.getByTestId("toolbar-rectangle").waitFor();
  const id = p.url().split("/").pop();
  const title = "Depot planning " + runId;
  await p.getByLabel("Whiteboard title").fill(title);
  await stroke(p, "rectangle", 400, 310, 260, 150);
  await p.getByTestId("toolbar-text").locator("xpath=..").click();
  await p.mouse.click(430, 350);
  await p.locator("textarea").last().fill("Depot planning\nIdeas → action");
  await p.keyboard.press("Escape");
  await stroke(p, "arrow", 690, 385, 160, 0);
  await stroke(p, "ellipse", 900, 330, 220, 120);
  await stroke(p, "freedraw", 430, 540, 200, 40);
  await p
    .locator('input[aria-label="Add image"]')
    .setInputFiles(path.resolve("public/logo.png"));
  await untilDocument(
    p,
    id,
    (d) =>
      d.scene.elements.some((e) => e.type === "image" && !e.isDeleted) &&
      d.scene.elements.some(
        (e) => e.type === "text" && e.text.includes("Depot planning"),
      ),
  );
  await saved(p);
  let original = await document(p, id);
  assert.ok(Object.keys(original.scene.files).length);
  assertDrawing(original.scene);
  evidence.created = { id, revision: original.revision, types: visibleElements(original.scene).map((e) => e.type) };
  const deniedContext = await browser.newContext();
  const deniedPage = await deniedContext.newPage();
  watch(deniedPage);
  await login(deniedPage, process.env.REVIEW_OTHER_EMAIL || "editor@company.com", process.env.REVIEW_OTHER_PASSWORD || "editor123");
  const denial = await deniedPage.evaluate(async ({ api, id, files }) => {
    const headers = { Authorization: "Bearer " + localStorage.getItem("auth_token") };
    const list = await fetch(api + "/whiteboards", { headers }).then((r) => r.json());
    const paths = ["/whiteboards/" + id, ...files.map((file) => "/whiteboards/" + id + "/files/" + file)];
    const statuses = await Promise.all(paths.map(async (path) => ({ path, status: (await fetch(api + path, { headers })).status })));
    return { listed: list.data.some((b) => b.id === id), statuses };
  }, { api, id, files: Object.keys(original.scene.files) });
  assert.equal(denial.listed, false);
  for (const result of denial.statuses) assert.equal(result.status, 404);
  await deniedPage.goto(base + "/whiteboards/" + id);
  await deniedPage.getByRole("alert").filter({ hasText: "Whiteboard not found" }).waitFor();
  assert.equal(await deniedPage.locator(".excalidraw").count(), 0);
  await deniedPage.screenshot({ path: dir + "/second-account-denied.png" });
  evidence.secondAccount = denial;
  await deniedContext.close();
  log("second signed-in account cannot list or open the board or download its image files");
  log(
    "text, shapes, arrow, freehand and validated image persist with confirmed autosave",
  );
  await p.getByTestId("button-undo").click();
  await untilDocument(
    p,
    id,
    (d) => !d.scene.elements.some((e) => e.type === "image" && !e.isDeleted),
  );
  await p.getByTestId("button-redo").click();
  await untilDocument(p, id, (d) =>
    d.scene.elements.some((e) => e.type === "image" && !e.isDeleted),
  );
  log("undo and redo");
  const zoomButton = p.getByRole("button", { name: /Zoom in/ }).first();
  await zoomButton.click();
  await untilDocument(p, id, (d) => d.scene.appState.zoom.value > 1);
  await stroke(p, "hand", 800, 650, 70, 30);
  await saved(p);
  log("desktop pan and zoom");
  await p.screenshot({ path: dir + "/editor-desktop.png" });
  let downloadPromise = p.waitForEvent("download");
  await p.getByRole("button", { name: ".excalidraw", exact: true }).click();
  let download = await downloadPromise;
  const drawingPath = dir + "/roundtrip.excalidraw";
  await download.saveAs(drawingPath);
  const exported = JSON.parse(fs.readFileSync(drawingPath, "utf8"));
  assert.equal(exported.type, "excalidraw");
  assert.ok(Object.keys(exported.files).length);
  assertRoundTrip((await document(p, id)).scene, exported);
  downloadPromise = p.waitForEvent("download");
  await p.getByRole("button", { name: "PNG", exact: true }).click();
  download = await downloadPromise;
  await download.saveAs(dir + "/export.png");
  assert.equal(
    fs
      .readFileSync(dir + "/export.png")
      .subarray(1, 4)
      .toString(),
    "PNG",
  );
  log("editable Excalidraw and PNG exports");
  await p
    .locator('input[aria-label="Import drawing"]')
    .setInputFiles(drawingPath);
  await saved(p);
  await untilDocument(p, id, (d) =>
    d.scene.elements.some((e) => e.type === "image" && !e.isDeleted),
  );
  assertRoundTrip((await document(p, id)).scene, exported);
  log("editor Excalidraw export/import round trip");
  await p.getByRole("button", { name: "My Whiteboards", exact: true }).click();
  await p
    .getByRole("heading", { name: "My Whiteboards", exact: true })
    .waitFor();
  let card = p
    .locator("article")
    .filter({ has: p.getByRole("heading", { name: title, exact: true }) });
  await card.getByRole("button", { name: "Rename", exact: true }).click();
  await p
    .getByRole("dialog")
    .getByLabel("Whiteboard title")
    .fill(title + " renamed");
  await p.getByRole("button", { name: "Save title", exact: true }).click();
  await p.getByRole("dialog").waitFor({ state: "hidden" });
  log("revision-checked rename in library");
  card = p.locator("article").filter({
    has: p.getByRole("heading", { name: title + " renamed", exact: true }),
  });
  await card
    .getByRole("button", {
      name: "Duplicate " + title + " renamed",
      exact: true,
    })
    .click();
  await p.getByTestId("toolbar-rectangle").waitFor();
  const copyId = p.url().split("/").pop();
  await saved(p);
  const copy = await document(p, copyId);
  assert.equal(
    Object.keys(copy.scene.files).length,
    Object.keys(exported.files).length,
  );
  await p.getByLabel("Whiteboard title").fill("Copy to delete " + runId);
  await untilDocument(p, copyId, (d) => d.title === "Copy to delete " + runId);
  await saved(p);
  await p.getByRole("button", { name: "My Whiteboards", exact: true }).click();
  await p
    .getByRole("button", {
      name: "Delete Copy to delete " + runId,
      exact: true,
    })
    .click();
  await p.getByRole("button", { name: "Keep whiteboard", exact: true }).click();
  await p
    .getByRole("button", {
      name: "Delete Copy to delete " + runId,
      exact: true,
    })
    .click();
  await p
    .getByRole("button", { name: "Delete whiteboard", exact: true })
    .click();
  await p.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal(
    await p
      .getByRole("heading", { name: "Copy to delete " + runId, exact: true })
      .count(),
    0,
  );
  log("duplication and confirmed deletion with keep option");
  await p.getByLabel("Import Excalidraw drawing").setInputFiles(drawingPath);
  await p.getByTestId("toolbar-rectangle").waitFor();
  await saved(p);
  assertRoundTrip((await document(p, p.url().split("/").pop())).scene, exported);
  log("library Excalidraw import creates an independent board");
  await p.goto(base + "/whiteboards/" + id);
  await p.getByTestId("toolbar-rectangle").waitFor();
  await saved(p);
  const tab2 = await context.newPage();
  watch(tab2);
  await tab2.goto(base + "/whiteboards/" + id);
  await tab2.getByTestId("toolbar-rectangle").waitFor();
  await saved(tab2);
  const sharedIds = new Set(visibleElements((await document(p, id)).scene).map((e) => e.id));
  await p.bringToFront();
  await stroke(p, "rectangle", 700, 740, 100, 60);
  await p.getByLabel("Whiteboard title").fill("Tab A " + runId);
  const tabA = await untilDocument(p, id, (d) => d.title === "Tab A " + runId && visibleElements(d.scene).length === sharedIds.size + 1);
  await saved(p);
  await tab2.bringToFront();
  await stroke(tab2, "ellipse", 850, 740, 100, 60);
  await tab2.getByLabel("Whiteboard title").fill("Tab B unsaved " + runId);
  await tab2.locator('[data-save-status="conflict"]').waitFor();
  assert.equal((await document(p, id)).title, "Tab A " + runId);
  await tab2.screenshot({ path: dir + "/save-conflict.png" });
  await tab2
    .getByRole("button", { name: "Save as separate board", exact: true })
    .click();
  await tab2.waitForURL(
    (u) => u.pathname.startsWith("/whiteboards/") && !u.pathname.endsWith(id),
  );
  await tab2.getByTestId("toolbar-rectangle").waitFor();
  await saved(tab2);
  const tabB = await document(tab2, tab2.url().split("/").pop());
  assert.equal(tabB.title, "Tab B unsaved " + runId + " (recovered copy)");
  assertDrawing(tabB.scene);
  const tabAChanges = visibleElements(tabA.scene).filter((e) => !sharedIds.has(e.id));
  const tabBChanges = visibleElements(tabB.scene).filter((e) => !sharedIds.has(e.id));
  assert.deepEqual(tabAChanges.map((e) => e.type), ["rectangle"]);
  assert.deepEqual(tabBChanges.map((e) => e.type), ["ellipse"]);
  assert.notEqual(tabAChanges[0].id, tabBChanges[0].id);
  assert.deepEqual(persistentElements((await document(p, id)).scene), persistentElements(tabA.scene));
  evidence.conflict = { original: id, recovered: tabB.id, originalTitle: tabA.title, recoveredTitle: tabB.title, originalAddedElement: tabAChanges[0].id, recoveredAddedElement: tabBChanges[0].id };
  log("two-tab drawing/title conflict preserves each tab's distinct work in separate boards");
  await tab2.close();
  await p.bringToFront();
  const failureRoute = async (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            success: false,
            message: "Synthetic review save failure",
          }),
        })
      : route.continue();
  await p.route("**/api/whiteboards/" + id, failureRoute);
  await p.getByLabel("Whiteboard title").fill("Retry saved " + runId);
  await p.locator('[data-save-status="failed"]').waitFor();
  assert.equal((await document(p, id)).title, "Tab A " + runId);
  await p.screenshot({ path: dir + "/save-failure.png" });
  await p.unroute("**/api/whiteboards/" + id, failureRoute);
  await p
    .getByRole("button", { name: "Retry save", exact: true })
    .first()
    .click();
  await untilDocument(p, id, (d) => d.title === "Retry saved " + runId);
  await saved(p);
  log("failed autosave never reports Saved; explicit retry succeeds");
  let active = 0,
    maxActive = 0,
    writes = 0;
  const delay = async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    active++;
    maxActive = Math.max(maxActive, active);
    writes++;
    await new Promise((r) => setTimeout(r, 1800));
    await route.continue();
    active--;
  };
  await p.route("**/api/whiteboards/" + id, delay);
  await p.getByLabel("Whiteboard title").fill("Delayed first " + runId);
  await p.getByRole("button", { name: "Save", exact: true }).click();
  await p.locator('[data-save-status="saving"]').waitFor();
  await p.getByLabel("Whiteboard title").fill("Delayed latest " + runId);
  await untilDocument(p, id, (d) => d.title === "Delayed latest " + runId);
  await saved(p);
  await p.unroute("**/api/whiteboards/" + id, delay);
  assert.equal(maxActive, 1);
  assert.ok(writes >= 2);
  log("edits during a slow save serialize and persist the latest snapshot");
  await context.setOffline(true);
  await p.getByLabel("Whiteboard title").fill("Recovered offline " + runId);
  await p.locator('[data-save-status="failed"]').waitFor();
  await context.setOffline(false);
  await untilDocument(p, id, (d) => d.title === "Recovered offline " + runId);
  await saved(p);
  log("offline save failure recovers automatically when online");
  await p.getByRole("button", { name: "My Whiteboards", exact: true }).click();
  await p
    .getByRole("heading", { name: "My Whiteboards", exact: true })
    .waitFor();
  await p
    .getByRole("heading", { name: "Recovered offline " + runId, exact: true })
    .waitFor();
  await p.screenshot({ path: dir + "/library-desktop.png", fullPage: true });
  const beforeReopen = await document(p, id);
  await p.getByRole("button", { name: /User menu/ }).click();
  await p.getByRole("menuitem", { name: "Log out", exact: true }).click();
  await p.waitForURL(base + "/");
  await browser.close();
  browser = await chromium.launch({ channel: "msedge" });
  context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  p = await context.newPage();
  watch(p);
  await login(p);
  await p.goto(base + "/whiteboards/" + id);
  await p.getByTestId("toolbar-rectangle").waitFor();
  await saved(p);
  const reopened = await document(p, id);
  assert.equal(reopened.revision, beforeReopen.revision, "Reopening must not write an unchanged scene");
  assert.deepEqual(reopened.scene, beforeReopen.scene);
  assertDrawing(reopened.scene);
  const fileId = visibleElements(reopened.scene).find((e) => e.type === "image").fileId;
  const imageResponse = await p.request.get(api + "/whiteboards/" + id + "/files/" + fileId, {
    headers: { Authorization: "Bearer " + await p.evaluate(() => localStorage.getItem("auth_token")) },
  });
  assert.equal(imageResponse.status(), 200);
  assert.equal(hash(await imageResponse.body()), hash(fs.readFileSync("public/logo.png")));
  const decoded = await p.evaluate(async (dataURL) => {
    const bitmap = await createImageBitmap(await fetch(dataURL).then((r) => r.blob()));
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  }, reopened.scene.files[fileId].dataURL);
  assert.ok(decoded.width > 0 && decoded.height > 0);
  evidence.reopened = { revision: reopened.revision, unchangedScene: true, imageSHA256: hash(await imageResponse.body()), decoded };
  assert.equal(reopened.title, "Recovered offline " + runId);
  assert.ok(
    reopened.scene.elements.some((e) => e.type === "image" && !e.isDeleted),
  );
  assert.ok(
    reopened.scene.elements.some(
      (e) => e.type === "text" && e.text.includes("Depot planning"),
    ),
  );
  await p.screenshot({ path: dir + "/editor-edge.png" });
  log(
    "sign out and reopen text/shapes/image in a fresh Microsoft Edge browser",
  );
  await browser.close();
  browser = await chromium.launch();
  context = await browser.newContext({
    viewport: { width: 1024, height: 1366 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  p = await context.newPage();
  watch(p);
  await login(p);
  await p.goto(base + "/whiteboards");
  await p
    .getByRole("heading", { name: "My Whiteboards", exact: true })
    .waitFor();
  await p
    .getByRole("heading", { name: "Recovered offline " + runId, exact: true })
    .waitFor();
  await p.screenshot({ path: dir + "/library-tablet.png", fullPage: true });
  await p.goto(base + "/whiteboards/" + id);
  await p.getByTestId("toolbar-freedraw").waitFor();
  await saved(p);
  let countBefore = (await document(p, id)).scene.elements.filter(
    (e) => !e.isDeleted,
  ).length;
  await p.getByTestId("toolbar-freedraw").locator("xpath=..").click();
  const cdp = await context.newCDPSession(p);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 400, y: 800, force: 0.7, radiusX: 3, radiusY: 3 }],
  });
  for (let i = 1; i <= 12; i++)
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        {
          x: 400 + i * 12,
          y: 800 + Math.sin(i / 2) * 30,
          force: 0.7,
          radiusX: 3,
          radiusY: 3,
        },
      ],
    });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await untilDocument(
    p,
    id,
    (d) => d.scene.elements.filter((e) => !e.isDeleted).length > countBefore,
  );
  await saved(p);
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  await p.screenshot({ path: dir + "/editor-tablet.png" });
  log(
    "tablet touch freehand and full-height layout without horizontal overflow",
  );
  assert.equal(errors.length, 0, errors.join("\n"));
  assert.equal(
    external.length,
    0,
    "Unexpected external editor requests: " + external.join(","),
  );
  log("no uncaught page errors or external editor asset/storage requests");
  fs.writeFileSync(
    dir + "/browser-results.json",
    JSON.stringify(
      {
        testedCommit,
        completedAt: new Date().toISOString(),
        evidence,
        checks,
        errors,
        externalRequests: external,
        originalBoard: id,
        browsers: ["Chromium", "Microsoft Edge"],
        tablet: "1024x1366 synthetic touch; no physical stylus",
      },
      null,
      2,
    ),
  );
  console.log("ALL", checks.length, "checks passed");
} catch (e) {
  if (p)
    await p
      .screenshot({ path: dir + "/failure-debug.png", fullPage: true })
      .catch(() => {});
  fs.writeFileSync(
    dir + "/browser-failure.json",
    JSON.stringify({ error: e.message, checks, errors, external }, null, 2),
  );
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
}
