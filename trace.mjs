// what grows above the section, and when, with scroll anchoring off (WebKit's behaviour)
import { createRequire } from "node:module"; const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright"); const chromium = pw[process.env.BROWSER || "chromium"];
const [base, hash, w, anchorArg] = process.argv.slice(2);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: +w, height: w==390?844:800 } });
await p.addInitScript((off) => {
  if (off) { const add=()=>{const s=document.createElement("style");s.textContent="html,body,*{overflow-anchor:none!important}";document.documentElement.append(s)}; document.documentElement?add():new MutationObserver((_, o)=>{if(document.documentElement){o.disconnect();add()}}).observe(document,{childList:true}); }
  window.__l=[]; let last={}; const id=decodeURIComponent(location.hash.slice(1));
  addEventListener("load",()=>__l.push([Math.round(performance.now()),"LOAD"]));
  const fr=()=>{const t=document.getElementById(id)||document.querySelector(`[name="${id}"]`); if(t){
    const main=t.closest("body"); const els=[...document.querySelectorAll('[id^="page-block"],section,header,footer')];
    for(const e of els){const h=Math.round(e.getBoundingClientRect().height);const k=e.id||e.className.toString().slice(0,30)||e.tagName; if(last[k]!==undefined&&last[k]!==h)__l.push([Math.round(performance.now()),k,last[k],h]);last[k]=h}
    const y=Math.round(t.getBoundingClientRect().top); const k2=[y,Math.round(scrollY),document.documentElement.scrollHeight].join(" ");if(last.__y!==k2){__l.push([Math.round(performance.now()),"top,scrollY,height",k2]);last.__y=k2}}
    requestAnimationFrame(fr)}; requestAnimationFrame(fr);
}, anchorArg==="off");
await p.goto(base+hash,{waitUntil:"load"}); await p.evaluate(()=>document.fonts.ready.then(()=>__l.push([Math.round(performance.now()),"FONTS"])));
await p.waitForTimeout(5000);
console.log(`== ${base}${hash} ${w}`); console.log((await p.evaluate(()=>__l)).map(x=>x.join(" ")).join("\n").slice(0,3500)); await b.close();
