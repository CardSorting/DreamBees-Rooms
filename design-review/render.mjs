import {chromium} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve('design-review');
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1050},deviceScaleFactor:1});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto('file://'+root+'/index.html');await page.evaluate(()=>document.fonts.ready);
await page.screenshot({path:root+'/board-preview.png'});
if(process.argv.includes('--pdf-only')){await page.pdf({path:root+'/DreamBees-design-review.pdf',printBackground:true,preferCSSPageSize:true,pageRanges:'1-80'});await browser.close();console.log('Exported 80 review pages from Chromium.');process.exit(0);}
const manifest=JSON.parse(await fs.readFile(root+'/screens.json','utf8'));
const audit=[];
const capture=await browser.newPage({viewport:{width:1200,height:760},deviceScaleFactor:1});
for(const s of manifest){
 await capture.setViewportSize({width:s.mobile?390:1200,height:s.mobile?844:760});
 await capture.goto('file://'+root+'/index.html?screen='+s.id);
 await capture.evaluate(()=>document.fonts.ready);
 await capture.screenshot({path:root+'/screens/'+s.id+'.png'});
 const el=capture.locator('#solo-stage .screen');
 const issue=await el.evaluate(el=>{const r=el.getBoundingClientRect();return [...el.querySelectorAll('.btn,h1,h2,.field,.notice,.agreement')].filter(x=>{if(getComputedStyle(x).display==='none')return false;const b=x.getBoundingClientRect();return b.bottom>r.bottom-3||b.right>r.right+2||b.left<r.left-2}).map(x=>x.textContent.slice(0,65))});
 if(issue.length)audit.push({id:s.id,issue});
}
await capture.close();
await page.evaluate(()=>{document.querySelectorAll('.thumb').forEach(e=>e.style.setProperty('--scale',e.clientWidth/(e.querySelector('.screen').classList.contains('mobile')?390:1200)))});
await page.pdf({path:root+'/DreamBees-design-review.pdf',printBackground:true,preferCSSPageSize:true});
await page.locator('[data-open="A01"]').first().click();await page.locator('dialog [data-target="A03"]').first().click();
const journeyClick=await page.locator('#dialog-title').textContent();await page.locator('#close').click();
await page.setViewportSize({width:390,height:844});await page.screenshot({path:root+'/board-mobile.png'});
await fs.writeFile(root+'/render-audit.json',JSON.stringify({screens:manifest.length,errors,overflow:audit,journeyClick},null,2));
console.log(JSON.stringify({screens:manifest.length,errors,overflow:audit,journeyClick}));
await browser.close();
