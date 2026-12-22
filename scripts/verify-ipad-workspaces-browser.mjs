import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createServer } from "vite";
const { chromium,webkit } = await import(pathToFileURL(process.env.CERIGA_PLAYWRIGHT_MODULE||resolve("node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs")).href);
const port = Number(process.env.IPAD_TEST_PORT ?? 5203);
const server = await createServer({ cacheDir: resolve(".tmp-ipad-cache-" + port), server: { host: "127.0.0.1", port, strictPort: true, fs: { allow: [process.cwd(), realpathSync(resolve("node_modules"))] }, watch: { ignored: ["**/performance-dist/**"] } } });
await server.listen();
const browser = process.env.IPAD_WEBKIT_SMOKE?await webkit.launch({headless:true}):await chromium.launch({ headless: true, ...(process.platform==='win32'?{executablePath:process.env.CHROME_EXECUTABLE||"C:/Program Files/Google/Chrome/Application/chrome.exe"}:{}) });
const results = [];
try {
  for (const viewport of process.env.IPAD_WEBKIT_SMOKE||process.env.IPAD_KEYBOARD_ONLY?[{width:820,height:1180}]:process.env.IPAD_MINI_ONLY ? [{width:744,height:1133}] : process.env.IPAD_QUICK || process.env.IPAD_EXTRA_ONLY ? [{ width: 820, height: 1180 }, { width: 1024, height: 768 }] : [{ width: 744, height: 1133 }, { width: 820, height: 1180 }, { width: 1024, height: 1366 }, { width: 1024, height: 768 }, { width: 1180, height: 820 }, { width: 1366, height: 1024 }]) {
    const c = await browser.newContext({ viewport, screen: viewport, hasTouch: true, deviceScaleFactor: 1 });
    await c.addInitScript(() => {
      localStorage.setItem("user", JSON.stringify({ email: "layout@example.invalid", name: "Layout test", role: "brand" }));
      localStorage.setItem("ceriga_onboarding_done", "true");
      localStorage.setItem("ceriga.device", "tablet");
      localStorage.setItem("ceriga_language", "en");
    });
    await c.route("https://**/*", (r) => r.abort());
    const errors = [];
    const p = await c.newPage();
    p.on("pageerror", (error) => errors.push(error.message));
    p.setDefaultTimeout(9e4);
    p.on("dialog", (d) => d.accept());
    for (const [name, route] of process.env.IPAD_WEBKIT_SMOKE?[["labels-studio","/labels"],["packaging-studio","/packaging"],["techpack","/studio/design-tech-pack"]]:process.env.IPAD_EXTRA_ONLY ? [["labels-studio", "/labels"], ["packaging-studio", "/packaging"], ...["ts-001", "tr-001", "tk-001"].flatMap((id) => ["artwork", "labels", "packaging"].map((section) => [id + "-" + section, "/builder/" + id + "?builder=redesign&section=" + section])), ...["fit", "materials", "construction", "order"].map((section) => ["hoodie-" + section, "/builder/hd-001?builder=redesign&section=" + section]), ["photo-import", "/builder/ts-001?builder=redesign&import=photo"], ["design-import", "/builder/ts-001?builder=redesign&import=design"], ["real-view", "/create/real-view"]] : [["artwork", "/builder/hd-001?builder=redesign&section=artwork"], ["labels", "/builder/hd-001?builder=redesign&section=labels"], ["packaging", "/builder/hd-001?builder=redesign&section=packaging"], ["artwork-studio", "/artwork"], ["labels-studio", "/labels"], ["packaging-studio", "/packaging"], ["techpack", "/studio/design-tech-pack"], ["techpack-intake", "/studio/tech-pack"]]) {
      if(process.env.IPAD_ARTWORK_ONLY&&name!=="artwork")continue;
      if(process.env.IPAD_KEYBOARD_ONLY&&!["labels-studio","packaging-studio"].includes(name))continue;
    const target='http://127.0.0.1:'+port+route;
    try{await p.goto(target,{waitUntil:'domcontentloaded'})}catch(error){
      // Windows can briefly suspend the headless browser's network. Retry only
      // that infrastructure condition; application errors remain failures.
      if(!String(error).includes('ERR_NETWORK_IO_SUSPENDED'))throw error;
      console.log('Retrying suspended browser IO',name);await p.waitForTimeout(500);await p.goto(target,{waitUntil:'domcontentloaded'});
    }
      await p.locator(".ceriga-builder-shell,.pk,.ds,.tpx,.mrv").first().waitFor();
      await p.waitForTimeout(500);
      if (["labels-studio", "packaging-studio"].includes(name) && viewport.width < viewport.height) {
      assert.equal(await p.locator('.pk').getAttribute('data-panel-expanded'),'false','Portrait starts canvas-first');
      const preview=await p.locator('.pk-canvas').boundingBox(),top=await p.locator('.pk-top').boundingBox();
      assert(preview.height>(viewport.height-top.height)*.75,'Canvas has most of the available height');
      assert(top.height<90,'Compact studio header stays in one row');
      await p.locator('.ipad-panel-toggle').click();
    }
      if (name === "labels-studio") {
        await p.getByRole("button", { name: "Add main label", exact: true }).click();
        await p.getByRole("button", { name: "Design", exact: true }).click();
      }
      if (name === "packaging-studio") await p.getByRole("button", { name: "Design", exact: true }).click();
      if (name === "techpack") {
        await p.getByRole("button", { name: /Complete my tech pack/ }).click();
        await p.locator(".ds-layout").waitFor();
      }
      await p.waitForTimeout(300);
      await p.screenshot({ path: `ipad-verified-${name}-${viewport.width}.png` });
      const metrics = await p.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth + 2 || [...document.querySelectorAll(".ds,.pk,.tpx,.mrv")].some((n) => n.scrollWidth > n.clientWidth + 3), text: [...document.querySelectorAll("h1,h2,h3,label,summary,button span")].filter((n) => {
        const b = n.getBoundingClientRect();
        return b.width > 15 && b.height > 8 && b.top < innerHeight && b.bottom > 0 && n.scrollWidth > n.clientWidth + 4;
      }).slice(0, 20).map((n) => ({ text: n.textContent.slice(0, 80), class: n.className, width: n.clientWidth, scroll: n.scrollWidth })), buttons: [...document.querySelectorAll("button")].filter((n) => n.getBoundingClientRect().width > 0).map((n) => n.getAttribute("aria-label") || n.textContent).slice(-30) }));
      if(name==='artwork'&&viewport.width<viewport.height){
      assert.equal(await p.locator('.mobile-builder-dock').count(),0,'Tablet must not mount phone navigation');
      const canvas=await p.locator('.builder-workspace').boundingBox();assert(canvas.height>viewport.height*.65,'Tablet canvas uses the screen instead of reserving phone sheet space');
      assert(await p.getByRole('button',{name:'Pencil tool',exact:true}).isVisible(),'Drawing tools remain available on small tablets');
    }
    assert.deepEqual(metrics.text,[],name+' has no clipped control text at '+viewport.width);
    assert.equal(metrics.overflow, false, `${name} has no page overflow at ${viewport.width}`);
      assert.equal(await p.locator(".ceriga-recovery").count(), 0, "Page must not crash");
      if (["labels-studio", "packaging-studio"].includes(name)) {
        const canvas = p.locator(".pk-canvas"), toggle = p.locator(".ipad-panel-toggle");
        if (viewport.width < viewport.height) {
          const before = await canvas.boundingBox();
          await toggle.click();
          await p.locator(".pk[data-panel-expanded=false]").waitFor();
          const expanded = await canvas.boundingBox();
          assert(expanded.height > before.height + 100, "Putting controls away gives space to the canvas");
          await toggle.click();
          await p.locator(".pk[data-panel-expanded=true]").waitFor();
        }
        if(name==='labels-studio'&&viewport.width<viewport.height){
        await p.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,value:640});visualViewport.dispatchEvent(new Event('resize'))});
        await p.waitForTimeout(100);
        const visible=await p.locator('.pk').boundingBox();assert(visible.y+visible.height<=642,'Controls follow visible viewport above keyboard');
        await p.evaluate(()=>{delete visualViewport.height;visualViewport.dispatchEvent(new Event('resize'))});await p.waitForTimeout(100);
      }
      const surface = p.locator("[data-surface-pan-viewport]").first(), bar = p.locator("[data-shared-surface-editor]>.artwork-canvas-tools").first();
        if (await surface.count() && await bar.count()) {
          const board = await surface.boundingBox(), tools = await bar.boundingBox();
          assert(board.y >= tools.y + tools.height - 2, "Artwork board starts below its touch tools");
        }
      }
      if (name === "techpack") {
        await p.getByRole("button", { name: "View design", exact: true }).click();
        assert(await p.locator(".ds-reference").isVisible(), "Original design can be opened");
        await p.getByRole("button", { name: "Hide design", exact: true }).click();
        const header = await p.locator(".ds-top").boundingBox(), nav = await p.locator(".ds-nav").boundingBox();
        assert(nav.y >= header.y + header.height - 2, "Section tabs do not overlap the header");
      }
      results.push({ name, ...viewport, ...metrics });
      console.log("PASS", name, viewport.width);
    }
    assert.deepEqual(errors, [], "No runtime errors in tablet workspaces");
    await c.close();
  }
  await fs.writeFile(process.env.IPAD_WEBKIT_SMOKE?"ipad-webkit-results.json":process.env.IPAD_KEYBOARD_ONLY?"ipad-keyboard-results.json":process.env.IPAD_EXTRA_ONLY ? "ipad-extra-workspace-results.json" : "ipad-workspace-results.json", JSON.stringify(results, null, 2));
} finally {
  await browser.close();
  await server.close();
}
