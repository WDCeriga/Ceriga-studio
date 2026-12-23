
  import { createRoot } from "react-dom/client";
  import App from "./app/App.tsx";
  import "./styles/index.css";
  import "./styles/responsive-layout.css";
  import "./styles/ipad-workspaces.css";
  import "./styles/focus-final.css";

  import { installAppScale } from "./app/lib/appScale";
  import { installSvgScreenMatrixFix } from "./app/lib/svgScreenMatrix";
  import { installIosKeyboardBridge } from "./app/lib/iosKeyboardBridge";

  // Restore imported typefaces for every editor, including labels and packaging.
  void import("./app/components/builder/printsStudio/designLibrary").then(({hydrateFontLibrary})=>hydrateFontLibrary()).catch(()=>{console.warn("Saved fonts could not be restored; reopen the font library to retry.")});

  const markPointerFocus = () => {
    document.documentElement.dataset.focusOrigin = "pointer";
  };
  const markKeyboardFocus = (event: KeyboardEvent) => {
    if (event.key === "Tab") {
      document.documentElement.dataset.focusOrigin = "keyboard";
    } else if (event.key === "Delete" || event.key === "Backspace") {
      const target = event.target as HTMLElement | null;
      if (!target?.closest("input, textarea, [contenteditable=true]")) markPointerFocus();
    }
  };
  document.addEventListener("pointerdown", markPointerFocus, true);
  document.addEventListener("keydown", markKeyboardFocus, true);
  if (import.meta.hot) import.meta.hot.dispose(() => {
    document.removeEventListener("pointerdown", markPointerFocus, true);
    document.removeEventListener("keydown", markKeyboardFocus, true);
  });
  // A newer version was deployed while this tab was open, and a feature loaded on click (Share, exports...) asked for
  // a file that no longer exists. Offer a reload instead of failing as if the connection were down.
  const offerReload = () => {
    void import("sonner").then(({ toast }) => toast("Ceriga has just been updated.", {
      id: "ceriga-updated", duration: Infinity, description: "Reload to keep going with the latest version.",
      action: { label: "Reload", onClick: () => {const url=new URL(window.location.href);url.searchParams.set('_ceriga_refresh',Date.now().toString(36));window.location.replace(url.href);} },
    }));
  };
  window.addEventListener("vite:preloadError", offerReload);
  // A tab left open across a deploy keeps running the old version: check now and then, and offer a reload.
  const running = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.getAttribute("src");
  if (running) {
    let last = 0, told = false;
    const check = () => {
      if (told || document.visibilityState !== "visible" || Date.now() - last < 60_000) return;
      last = Date.now();
      void fetch("/", { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).then((html) => {
        const live = html.match(/\/assets\/index-[^"']+\.js/)?.[0];
        if (live && !running.endsWith(live) && !told) { told = true; offerReload(); }
      }).catch(() => {});
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.setInterval(check, 5 * 60_000);
  }
  // Size the whole app like the Builders (95% on a laptop, scaled for smaller and bigger screens).
  // iPad Safari: drawing tools land under the Pencil (see svgScreenMatrix.ts). localStorage ceriga.svgfix=1 tests it elsewhere.
  installSvgScreenMatrixFix((() => { try { return localStorage.getItem("ceriga.svgfix") === "1"; } catch { return false; } })());
  installIosKeyboardBridge();
  const removeAppScale = installAppScale();
  if (import.meta.hot) import.meta.hot.dispose(removeAppScale);
  createRoot(document.getElementById("root")!).render(<App />);
