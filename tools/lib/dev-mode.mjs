/**
 * QA tools that drive developer-only surfaces (Music Lab, KODIAK PACKS row, Title MUSEUM chip) against a production-style build
 * must unlock dev mode (src/systems/DevMode.js). This wraps a Playwright browser so every page/context it creates starts with
 * localStorage 'bb.devMode' = '1'. Dev-server runs are already dev mode; this is harmless there.
 */
export function enableDevMode(browser) {
  const init = () => { try { localStorage.setItem('bb.devMode', '1'); } catch { /* storage blocked */ } };
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...a) => { const c = await newContext(...a); await c.addInitScript(init); return c; };
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (...a) => { const p = await newPage(...a); await p.addInitScript(init); return p; };
  return browser;
}
