import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createServer } from "vite";
const { chromium, webkit } = await import(pathToFileURL(process.env.CERIGA_PLAYWRIGHT_MODULE || resolve("node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs")).href);
const engine = process.env.TABLET_ENGINE ?? "chromium";
const port = Number(process.env.TABLET_PORT ?? 5200);
const server = await createServer({ server: { host: "127.0.0.1", port, strictPort: true, fs: { allow: [process.cwd(), realpathSync(resolve("node_modules"))] }, watch: { ignored: ["**/performance-dist/**"] } } });
await server.listen();
const b = await (engine === "webkit" ? webkit.launch({ headless: true }) : chromium.launch({ headless: true, ...process.platform === "win32" ? { executablePath: process.env.CHROME_EXECUTABLE ?? "C:/Program Files/Google/Chrome/Application/chrome.exe" } : {} }));
const results = [];
try {
  for (const viewport of process.env.ORIENTATION === "landscape" ? [{ width: 1180, height: 820 }] : process.env.ORIENTATION === "portrait" ? [{ width: 820, height: 1180 }] : [{ width: 1180, height: 820 }, { width: 820, height: 1180 }]) for (const preset of process.env.PRESETS?.split(",") ?? ["ts-001", "hd-001", "tr-001", "tk-001", "standalone"]) {
    console.log("SCENARIO", preset, viewport);
    const errors = [];
    const c = await b.newContext({ viewport, screen: viewport, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    await c.addInitScript(() => {
      localStorage.setItem("user", JSON.stringify({ email: "touch-test@example.invalid", name: "Touch test", role: "brand" }));
      localStorage.setItem("ceriga_onboarding_done", "true");
      localStorage.setItem("ceriga.device", "tablet");
      localStorage.setItem("ceriga_language", "en");
    });
    if(engine==='webkit')await c.addInitScript(()=>{
    // Synthetic events cannot acquire native capture. Keep target routing in the
    // replay driver; trusted Chromium tests exercise real browser capture.
    Element.prototype.setPointerCapture=function(){};
    Element.prototype.releasePointerCapture=function(){};
  });
  await c.route("https://**/*", (r) => r.abort());
    const p = await c.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", (d) => d.accept());
    p.setDefaultTimeout(9e4);
    await p.goto(preset === "standalone" ? `http://127.0.0.1:${port}/artwork` : `http://127.0.0.1:${port}/builder/${preset}?builder=redesign&section=artwork`);
    await p.locator(".print-design-canvas").waitFor();
    await p.waitForTimeout(1e3);
    console.log("READY",preset,engine);
    const client = engine === "chromium" ? await c.newCDPSession(p) : null;
    const dispatch = async (type, points) => {
      if (client) return client.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((point, i) => ({ id: i + 1, x: point.x, y: point.y, radiusX: 2, radiusY: 2, force: 0.6 })) });
      return p.evaluate(async ({ type: type2, points: points2 }) => {
        const active = window.__tabletContacts ??= /* @__PURE__ */ new Map();
        const makeTouch = (id, row) => ({ identifier: id, target: row.target, clientX: row.x, clientY: row.y, pageX: row.x, pageY: row.y, screenX: row.x, screenY: row.y, radiusX: 2, radiusY: 2, force: 0.6 });
        const target = active.values().next().value?.target ?? document.elementFromPoint(points2[0]?.x ?? 0, points2[0]?.y ?? 0);
        const changed = [];
        for (let i = 0; i < points2.length; i++) {
          const id = i + 1, point = points2[i], previous = active.get(id), row = { ...point, target: previous?.target ?? document.elementFromPoint(point.x, point.y) };
          active.set(id, row);
          if (!previous || type2 === "touchMove") {
            row.target.dispatchEvent(new PointerEvent(previous ? "pointermove" : "pointerdown", { bubbles: true, cancelable: true, pointerId: id, pointerType: "touch", isPrimary: id === 1, button: 0, buttons: 1, clientX: point.x, clientY: point.y, pressure: 0.6 }));
            changed.push(makeTouch(id, row));
            // Native pointer events are separate tasks. Give React the same
            // chance to install the first finger's editor before adding another.
            if(!previous)await new Promise(resolve=>setTimeout(resolve,0));
          }
        }
        for (const [id, row] of [...active]) if (id > points2.length) {
          row.target.dispatchEvent(new PointerEvent(type2 === "touchCancel" ? "pointercancel" : "pointerup", { bubbles: true, cancelable: true, pointerId: id, pointerType: "touch", isPrimary: id === 1, button: 0, buttons: 0, clientX: row.x, clientY: row.y }));
          changed.push(makeTouch(id, row));
          active.delete(id);
        }
        const touches = [...active].map(([id, row]) => makeTouch(id, row));
        const touchEvent=new Event({touchStart:'touchstart',touchMove:'touchmove',touchEnd:'touchend',touchCancel:'touchcancel'}[type2],{bubbles:true,cancelable:true});
        Object.defineProperties(touchEvent,{touches:{value:touches},targetTouches:{value:touches},changedTouches:{value:changed}});
        target?.dispatchEvent(touchEvent);
      }, { type, points });
    };
    const drag = async (a2, z) => {
      await dispatch("touchStart", [a2]);
      const steps=engine==='webkit'?4:16;
      for (let i = 1; i <= steps; i++) {
        await dispatch("touchMove", [{ x: a2.x + (z.x - a2.x) * i / steps, y: a2.y + (z.y - a2.y) * i / steps }]);
        await p.waitForTimeout(16);
      }
      await dispatch("touchEnd", []);
      await p.waitForTimeout(150);
    };
    if (process.env.TABLET_BRUSH_ONLY === "1") {
      await p.getByRole("button", { name: "Eraser tool", exact: true }).tap();
      const brush=p.getByRole('button',{name:'Use Pen brush',exact:true});
      if(!await brush.isVisible())await p.locator('.tablet-drawer-bar').click();
      await brush.tap();
      await p.waitForTimeout(500);
      const zone2 = await p.locator("[data-print-design-zone]").boundingBox();
      const start2 = { x: zone2.x + zone2.width * 0.42, y: zone2.y + zone2.height * 0.45 };
      const drawings = p.locator("[data-print-id][data-artwork-type=drawing]");
      await drag(start2, { x: start2.x + 60, y: start2.y + 40 });
      await drawings.first().waitFor();
      const count2 = await drawings.count();
      const ink = () => drawings.evaluateAll((nodes) => nodes.map((n) => n.querySelector("[data-vector-drawing]")?.outerHTML ?? n.querySelector("img")?.getAttribute("src")));
      await p.waitForTimeout(300);
      const saved2 = await ink();
      assert(saved2.some(Boolean), "Brush produces visible saved artwork");
      await dispatch("touchStart", [start2]);
      await dispatch("touchMove", [{ x: start2.x + 10, y: start2.y + 5 }]);
      await dispatch("touchStart", [{ x: start2.x + 10, y: start2.y + 5 }, { x: start2.x + 60, y: start2.y }]);
      await dispatch("touchMove", [{ x: start2.x - 20, y: start2.y }, { x: start2.x + 85, y: start2.y }]);
      await dispatch("touchEnd", []);
      await p.waitForTimeout(300);
      assert.equal(await drawings.count(), count2, "Pinch does not save unfinished brush stroke");
      assert.deepEqual(await ink(), saved2, "Pinch keeps existing brush ink unchanged");
      const fit=p.getByRole('button',{name:'Fit to canvas',exact:true});
      if(!await fit.isVisible())await p.getByRole('button',{name:'Show view controls',exact:true}).tap();
      await fit.tap();
      await p.waitForTimeout(200);
      const fresh = await p.locator("[data-print-design-zone]").boundingBox();
      const next = { x: fresh.x + fresh.width * 0.48, y: fresh.y + fresh.height * 0.5 };
      await drag(next, { x: next.x + 50, y: next.y + 30 });
      await p.waitForTimeout(300);
      assert.notDeepEqual(await ink(), saved2, "Brush resumes after zoom without losing saved strokes");
      assert.deepEqual(errors, [], "No runtime errors");
      results.push({ engine, preset, ...viewport, passed: true, checks: ["brush touch stroke", "pinch cancels brush draft", "saved ink preserved", "brush resumes"] });
      console.log("PASS BRUSH", preset, viewport);
      await c.close();
      continue;
    }
    await p.getByRole("button", { name: "Shape tool", exact: true }).tap();
    if(viewport.width<viewport.height)assert.equal(await p.locator('.ceriga-builder-shell[data-drawer]').first().getAttribute('data-drawer'),'peek','Choosing a drawing tool keeps the canvas-first layout');
    const box = await p.locator("[data-print-design-zone]").boundingBox();
    assert(box, "Canvas zone is visible");
    const a = { x: box.x + box.width * 0.42, y: box.y + box.height * 0.45 };
    await drag(a, { x: a.x + 65, y: a.y + 55 });
    const object = p.locator("[data-print-id][data-artwork-type=shape]").first();
    await object.waitFor();
    if(viewport.width<viewport.height)assert.equal(await p.locator('.ceriga-builder-shell[data-drawer]').first().getAttribute('data-drawer'),'peek','Completing artwork does not open the inspector');
    const geometry = () => object.evaluate((n) => ["left", "top", "width", "height", "transform"].map((k) => n.style[k]));
    const before = await geometry();
    const ob = await object.boundingBox();
    await p.getByRole("button", { name: "Select artwork", exact: true }).tap();
    await drag({ x: ob.x + ob.width / 2, y: ob.y + ob.height / 2 }, { x: ob.x + ob.width / 2 + 35, y: ob.y + ob.height / 2 + 20 });
    assert.notDeepEqual(await geometry(), before, "Touch drag changes artwork position");
    const dragged = await geometry();
    const grip = await p.getByRole("button", { name: "Resize SE", exact: true }).boundingBox();
    assert(grip.width >= 43, "Tablet resize target is at least 44 pixels");
    await drag({ x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 }, { x: grip.x + grip.width / 2 + 28, y: grip.y + grip.height / 2 + 22 });
    assert.notEqual((await geometry())[2], dragged[2], "Touch resize changes artwork width");
    const saved = await geometry(), currentBox = await object.boundingBox();
    const inverse = () => object.evaluate((n) => getComputedStyle(n).getPropertyValue("--artwork-ui-inverse"));
    const zoomBefore = await inverse();
    const center = { x: currentBox.x + currentBox.width / 2, y: currentBox.y + currentBox.height / 2 };
    await dispatch("touchStart", [{ x: center.x - 25, y: center.y }, { x: center.x + 25, y: center.y }]);
    for (let i = 1; i <= 12; i++) {
      await dispatch("touchMove", [{ x: center.x - 25 - i * 2, y: center.y }, { x: center.x + 25 + i * 2, y: center.y }]);
      await p.waitForTimeout(16);
    }
    await dispatch("touchEnd", []);
    await p.waitForTimeout(250);
    assert.deepEqual(await geometry(), saved, "Pinching must preserve artwork geometry");
    assert.notEqual(await inverse(), zoomBefore, "Pinch changes zoom");
    await p.getByRole("button", { name: "More tools", exact: true }).tap();
    await p.getByRole("menuitem", { name: /^Pencil/ }).tap();
    const zone = await p.locator("[data-print-design-zone]").boundingBox();
    const start = { x: Math.max(100, zone.x + zone.width * 0.45), y: Math.max(150, Math.min(viewport.height - 180, zone.y + zone.height * 0.4)) };
    const shapes = p.locator("[data-print-id][data-artwork-type=shape]");
    const count = await shapes.count();
    await drag(start, { x: start.x + 45, y: start.y + 35 });
    assert.equal(await shapes.count(), count + 1, "Pencil stroke commits on lift without Done");
    await dispatch("touchStart", [start]);
    await dispatch("touchMove", [{ x: start.x + 8, y: start.y + 5 }]);
    await dispatch("touchStart", [{ x: start.x + 8, y: start.y + 5 }, { x: start.x + 50, y: start.y }]);
    await dispatch("touchMove", [{ x: start.x - 20, y: start.y }, { x: start.x + 75, y: start.y }]);
    await dispatch("touchEnd", []);
    await p.waitForTimeout(300);
    assert.equal(await shapes.count(), count + 1, "Pinch cancels unfinished pencil stroke");
    await drag(start, { x: start.x + 38, y: start.y + 25 });
    assert.equal(await shapes.count(), count + 2, "Drawing resumes after pinch");
    assert.deepEqual(errors, [], "No runtime errors");
    results.push({ engine, input: engine === "chromium" ? "trusted touch" : "simulated Pointer/Touch events", preset, ...viewport, passed: true, checks: ["shape", "drag", "resize", "pinch preserves geometry", "pencil auto commit", "pinch cancels draft", "draw after pinch"] });
    console.log("PASS", preset, viewport);
    await c.close();
  }
  await fs.writeFile(`tablet-artwork-${engine}${process.env.TABLET_BRUSH_ONLY ? "-brush" : ""}-results.json`, JSON.stringify(results, null, 2));
} catch(error) {
  console.error("TABLET TEST FAILED",error);
  throw error;
} finally {
  await b.close();
  await server.close();
}
