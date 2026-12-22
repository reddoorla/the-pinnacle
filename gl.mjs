import { createRequire } from "node:module"; const pw=createRequire(import.meta.url)("playwright");
const b=await pw.firefox.launch(process.env.WEBGL?{firefoxUserPrefs:{"webgl.force-enabled":true,"webgl.disabled":false,"webgl.out-of-process":false,"gfx.webrender.software":true}}:{});
const p=await b.newPage({viewport:{width:1280,height:900}}); await p.goto("https://media-studios.netlify.app/#contact"); await p.waitForTimeout(5000);
console.log("GL", process.env.WEBGL??"off", await p.evaluate(()=>({webgl2:!!document.createElement("canvas").getContext("webgl2"),map:Math.round(document.getElementById("burbank_map").getBoundingClientRect().height),canvas:!!document.querySelector("#burbank_map canvas")}))); await b.close();
