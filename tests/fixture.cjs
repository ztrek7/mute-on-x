// Run with a fresh unpacked extension and exclusively routed, offline X pages.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const http2 = require("node:http2");
const { X509Certificate, createHash } = require("node:crypto");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const extension = path.resolve(process.env.EXTENSION_DIR || path.join(__dirname, "../extension"));
const { serveFilters, testFilters } = require("./filters.cjs");
const nativeMenu = process.argv.includes("--native-menu");

async function run() {
  const html = await fs.readFile(path.join(__dirname, "x.html"), "utf8");
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "mute-on-x-"));
  let context;
  let server;
  const saves = [], unexpected = [];
  const hits = [];
  const visits = [];
  try {
    // Map x.com to a private HTTPS fixture, including first loads and redirects.
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes",
      "-subj", "/CN=x.com", "-addext", "subjectAltName=DNS:x.com,DNS:api.x.com", "-days", "1",
      "-keyout", "key.pem", "-out", "cert.pem"], { cwd: profile, stdio: "ignore" });
    const cert = await fs.readFile(path.join(profile, "cert.pem"));
    const key = await fs.readFile(path.join(profile, "key.pem"));
    const spki = new X509Certificate(cert).publicKey.export({ type: "spki", format: "der" });
    const fingerprint = createHash("sha256").update(spki).digest("base64");
    server = http2.createSecureServer({ cert, key }, async (request, response) => {
      response.setHeader("Cache-Control", "no-store");
      if (require("./account.cjs").serve(request, response, visits, hits)) return;
      response.setHeader("Set-Cookie", "ct0=fixture-only; Domain=x.com; Path=/; Secure; SameSite=Strict");
      if (require("./review.cjs").serveReview(request, response, visits)) return;
      if (serveFilters(request, response, hits)) return;
      if (request.url === "/fixture/save") {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        saves.push(JSON.parse(Buffer.concat(chunks)));
        return response.end("{}");
      }
      if (request.method !== "GET" || request.url.includes("mutes/keywords")) unexpected.push(request.url);
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end(html);
    });
    await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
    // Brave Origin on Linux asks about its free tier on every fresh profile.
    await fs.writeFile(path.join(profile, "Local State"), JSON.stringify({
      brave: { origin: { free_tier_accepted: true } }
    }));
    const upgrade = process.argv.includes("--review=count-upgrade");
    const installed = upgrade ? path.join(profile, "unpacked-extension") : extension;
    if (upgrade) {
      assert.ok(process.env.PRIOR_EXTENSION_DIR, "set PRIOR_EXTENSION_DIR to an extracted previous ZIP");
      await fs.cp(path.resolve(process.env.PRIOR_EXTENSION_DIR), installed, {recursive:true});
    }
    const launch = () => chromium.launchPersistentContext(profile, {
      executablePath: process.env.BROWSER_BIN || chromium.executablePath(),
      locale: "en-US",
      headless: !nativeMenu,
      ignoreDefaultArgs: ["--disable-extensions", "--disable-background-timer-throttling",
        "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],
      env: Object.fromEntries(["PATH", "LANG", "DISPLAY", "XAUTHORITY"].filter(k => process.env[k])
        .map(k => [k, process.env[k]]).concat([["HOME", profile], ["XDG_CONFIG_HOME", profile]])),
      args: ["--lang=en-US", `--disable-extensions-except=${installed}`, `--load-extension=${installed}`,
        "--no-proxy-server", "--disable-background-networking", "--disable-quic",
        `--ignore-certificate-errors-spki-list=${fingerprint}`,
        `--host-resolver-rules=MAP x.com 127.0.0.1:${server.address().port}, MAP api.x.com 127.0.0.1:${server.address().port}, MAP * ~NOTFOUND`]
    });
    context = await launch();
    const source = await context.newPage();
    await source.goto("https://x.com/home");
    let worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", { timeout: 8000 });
    const tab = await worker.evaluate(async () => {
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      return { id: active.id, windowId: active.windowId };
    });
    const observer = context.pages().find(page => page !== source);
    await observer.goto(new URL("/filters.html", worker.url()).href);
    await observer.evaluate(() => {
      document.title = "Fixture observer";
      window.events = [];
      chrome.tabs.onCreated.addListener(t => events.push({ type: "create", id: t.id, active: t.active, win: t.windowId }));
      chrome.tabs.onRemoved.addListener(id => events.push({ type: "remove", id }));
      chrome.tabs.onActivated.addListener(t => events.push({ type: "activate", id: t.tabId }));
      chrome.windows.onFocusChanged.addListener(id => events.push({ type: "focus", id }));
    });
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    async function until(check, message, timeout = 8000) {
      const end = Date.now() + timeout;
      do {
        const result = await check();
        if (result) return result;
        await delay(60);
      } while (Date.now() < end);
      assert.fail(message);
    }
    async function click(selector, position) {
      await source.bringToFront();
      await source.locator(selector).click({ button: "right", position });
    }
    // Headless has no browser-chrome menu. Dispatch its documented payload to
    // the registered handler, retaining the real trusted pointer event and tab APIs.
    const dispatch = selectionText => worker.evaluate(({ tab, selectionText }) =>
      handleMenu({ menuItemId: "mute-on-x", pageUrl: "https://x.com/home", frameId: 0, selectionText }, tab),
      { tab, selectionText });
    async function checkFilters() {
      await observer.evaluate(() => chrome.storage.local.set({hideUnverified:true}));
      await require("./layout.cjs").testLayout({ source, observer, until });
      await observer.evaluate(() => Promise.all([chrome.storage.session.remove("feedLocationCache"),chrome.storage.local.remove(["feedVerifiedLocations","feedRequestCooldown"])]));
      hits.length = 0;
      await testFilters({ source, observer, worker, hits, until });
      const popupUrl = observer.url();
      await context.close();
      context = await launch();
      const popup = await context.newPage();
      await popup.goto(popupUrl);
      await until(async () => await popup.locator("#usOnly").isChecked() && await popup.locator("#hideNonEnglish").isChecked(),
        "both persisted through full isolated Brave restart");
      console.log("PASS persistent popup switches across a full Brave Origin restart");
    }
    if (process.argv.includes("--categories-only")) {
      await require("./categories.cjs")({source, observer, until});
      return;
    }
    const review = process.argv.find(arg => arg.startsWith("--review="));
    if (upgrade) {
      await require("./count-upgrade.cjs")({source, observer, until, replace:async () => {
        // Replace only the disposable copy. The worker filename changes in 2.0.
        await fs.rm(installed,{recursive:true});
        await fs.cp(extension, installed, {recursive:true});
      }});
      return;
    }
    if (review) {
      const restart = async () => {
        const observerUrl=observer.url();
        await context.close();
        context=await launch();
        const warmObserver=context.pages()[0];
        await warmObserver.goto(observerUrl);
        const warmSource=await context.newPage();
        return {source:warmSource,observer:warmObserver};
      };
      await require("./review.cjs").runReview({source,observer,until,visits,restart},review.split("=")[1]);
      assert.deepEqual(saves, []);
      assert.deepEqual(unexpected, []);
      return;
    }
    if (process.argv.includes("--layout-only")) {
      await observer.evaluate(() => chrome.storage.local.set({hideUnverified:true}));
      await require("./layout.cjs").testLayout({ source, observer, until });
      return;
    }
    if (process.argv.includes("--filters-only")) {
      await checkFilters();
      return;
    }
    if (nativeMenu) {
      // Verify the registered menu can wake a suspended background worker.
      const cdp = await context.newCDPSession(source);
      const targets = async () => (await cdp.send("Target.getTargets")).targetInfos;
      const current = (await targets()).find(t => t.type === "service_worker" && t.url === worker.url());
      assert.ok(current);
      await cdp.send("Target.closeTarget", {targetId:current.targetId});
      await until(async () => !(await targets()).some(t => t.targetId === current.targetId), "worker stopped");
      await cdp.detach();
    }
    await click("#word", {x:12,y:8});
    if (nativeMenu) execFileSync("python3", [path.join(__dirname, "native_menu.py")], { stdio: "inherit" });
    else await dispatch();
    const form = await until(() => context.pages().find(p=>p.url()==="https://x.com/settings/add_muted_keyword"),"review tab");
    await until(async()=>await form.locator('[name="keyword"]').inputValue()==="nebula","prefill");
    assert.equal(await form.locator("select").inputValue(),"7 days");
    assert.equal(await form.getByLabel("Notifications").isChecked(),false);
    assert.deepEqual(saves, []);
    if (nativeMenu) worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", {timeout:8000});
    await form.close();
    await source.bringToFront();
    await dispatch();
    assert.equal(context.pages().length,2,"one-use capture");
    await source.locator("textarea").selectText();
    await click("textarea",{x:12,y:9});
    if (nativeMenu) await source.keyboard.press("Escape");
    await dispatch("selected phrase");
    const formPage = await until(() => context.pages().find(p => p.url().endsWith("/settings/add_muted_keyword")), "second review tab");
    await until(async()=>await formPage.locator('[name="keyword"]').inputValue()==="selected phrase","phrase");
    assert.deepEqual(saves,[]);
    await formPage.getByLabel("Notifications").check();
    await formPage.locator("select").selectOption({label:"Forever"});
    await formPage.getByRole("button",{name:"Save"}).click();
    await until(()=>saves.length===1,"explicit Save only");
    assert.deepEqual(saves,[{term:"selected phrase",checks:[true,true],duration:"Forever"}]);
    await formPage.close();
    await source.bringToFront();
    await click('input[type="password"]');
    if (nativeMenu) await source.keyboard.press("Escape");
    await dispatch("synthetic");
    assert.equal(context.pages().length,2);
    for (const [selection,reported] of [["my phrase","another phrase"], ["x".repeat(141),"x".repeat(141)]]) {
      await source.locator("textarea").fill(selection);
      await source.locator("textarea").selectText();
      await click("textarea",{x:12,y:9});
      if (nativeMenu) await source.keyboard.press("Escape");
      await dispatch(reported);
      assert.equal(context.pages().length,2,"ignore stale or excessive selections");
    }
    assert.equal(saves.length,1);
    assert.deepEqual(unexpected,[]);
    console.log("PASS review-only handoff, one-use term, cancellation, scope, duration, explicit Save and ignored password");
    if (!process.argv.includes("--mute-only")) await checkFilters();
  } finally {
    try { await context?.close(); }
    finally {
      server?.close();
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
