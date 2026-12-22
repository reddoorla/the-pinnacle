// where the page is, against the section, when the page's script starts and when it is in
import { createRequire } from "node:module";
const pw = createRequire(import.meta.url)("playwright"); const [url, id, w, h, n] = process.argv.slice(2);
const b = await pw[process.env.BROWSER].launch();
for (let k = 0; k < +n; k++) {
  const p = await b.newPage({ viewport: { width: +w, height: +h } });
  await p.addInitScript((id) => { const L = (window.__L = []);
    const off = () => { const t = document.getElementById(id); if (!t) return null; const want = scrollY + t.getBoundingClientRect().top - (parseFloat(getComputedStyle(t).scrollMarginTop) || 0); const end = document.documentElement.scrollHeight - innerHeight; return Math.round(scrollY - Math.min(want, end)); };
    const say = (m) => L.push(`${Math.round(performance.now())}ms ${m} off ${off()} y ${Math.round(scrollY)} fonts ${document.fonts.status}`);
    const o = window.addEventListener; window.addEventListener = function (t, ...a) { if (t === "touchstart") say("SCRIPT STARTS"); return o.call(this ?? window, t, ...a); };
    new PerformanceObserver(()=>{}); let H=0; const tick=()=>{ if(document.documentElement){ const t=document.getElementById(id); const h=t?Math.round(t.getBoundingClientRect().top+scrollY):-1; if(h!==H&&L.length<40){H=h; say("section now at "+h+" page "+document.documentElement.scrollHeight);} } if(performance.now()<6000) requestAnimationFrame(tick)}; requestAnimationFrame(tick); const s = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (...a) { say("AIM"); return s.apply(this, a); };
    o.call(window, "load", () => say("load")); o.call(window, "scroll", () => { if (L.length < 12) say("scroll"); }); document.fonts.ready.then(() => say("fonts ready")); }, id);
  await p.goto(`${url}#${id}`, { waitUntil: "load" }); await p.waitForTimeout(3000);
  await p.evaluate((id) => {}, id); console.log(`== load ${k}\n` + (await p.evaluate(() => __L)).join("\n") + "\nend " + (await p.evaluate((id) => { const t = document.getElementById(id); const want = scrollY + t.getBoundingClientRect().top - (parseFloat(getComputedStyle(t).scrollMarginTop) || 0); return Math.round(scrollY - Math.min(want, document.documentElement.scrollHeight - innerHeight)); }, id)));
await p.context().close(); } await b.close();
