import {chromium} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve('design-review/battle-royale');
const browser=await chromium.launch({headless:true});
if(process.argv.includes('--check-replay')){
 const p=await browser.newPage({viewport:{width:1440,height:1020}});const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto('file://'+root+'/index.html');await p.locator('#replay-play').click();await p.waitForTimeout(2500);console.log(JSON.stringify({status:await p.locator('.reel-status').textContent(),errors:errs}));await browser.close();process.exit(0);
}
if(process.argv.includes('--motion-video')){
 const context=await browser.newContext({viewport:{width:1360,height:860},recordVideo:{dir:root+'/motion-export',size:{width:1360,height:860}}});
 const movie=await context.newPage();await movie.goto('file://'+root+'/index.html');await movie.evaluate(()=>document.fonts.ready);
 await movie.evaluate(()=>{const r=document.querySelector('.reel');document.body.replaceChildren(r);r.style.padding='0';r.style.width='1360px';r.style.height='860px';const w=r.querySelector('.reel-window');w.style.width='1360px';w.style.height='860px';document.querySelector('#replay-play').click();r.querySelector('.reel-controls').style.display='none';const status=r.querySelector('.reel-status');status.style.cssText='position:absolute;bottom:0;left:0;right:0;margin:0;padding:8px 20px;background:#0e181eee;color:#d4dfc6;font:11px Inter;z-index:20';fit()});
 await movie.waitForFunction(()=>document.querySelector('.reel-status').textContent.includes('Beat 35 / 35'),{},{timeout:70000});
 await movie.waitForTimeout(2000);const video=movie.video();await context.close();await video.saveAs(root+'/Battle-Royale-motion-study.webm');await browser.close();console.log('Motion study recorded.');process.exit(0);
}
if(process.argv.includes('--pdf-only')){
 const exportPage=await browser.newPage({viewport:{width:1440,height:1020}});await exportPage.goto('file://'+root+'/index.html');await exportPage.evaluate(()=>document.fonts.ready);await exportPage.pdf({path:root+'/Battle-Royale-design-review.pdf',printBackground:true,preferCSSPageSize:true});await browser.close();console.log('PDF exported.');process.exit(0);
}
const page=await browser.newPage({viewport:{width:1440,height:1020},deviceScaleFactor:1});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const manifest=JSON.parse(await fs.readFile(root+'/screens.json','utf8'));
const capture=await browser.newPage({viewport:{width:1360,height:860},deviceScaleFactor:1});
const bounds=[];
for(const s of manifest){
 await capture.setViewportSize({width:s.mobile?390:1360,height:s.mobile?844:860});
 await capture.goto('file://'+root+'/index.html?screen='+s.id);
 await capture.evaluate(()=>document.fonts.ready);
 await capture.screenshot({path:root+'/screens/'+s.id+'.png'});
 const issues=await capture.locator('#solo .screen').evaluate(el=>{let r=el.getBoundingClientRect();return [...el.querySelectorAll('h1,h2,.button,.clock,.person,.money-lines,.credit-breakdown')].filter(x=>{let b=x.getBoundingClientRect();if(!b.width||!b.height||getComputedStyle(x).display==='none')return false;return b.bottom>r.bottom-9||b.right>r.right+2||b.left<r.left-2;}).map(x=>({text:x.textContent.slice(0,55),bottom:Math.round(x.getBoundingClientRect().bottom)}))});
 if(issues.length)bounds.push({id:s.id,issues});
}
await capture.close();
await page.goto('file://'+root+'/index.html');await page.evaluate(()=>document.fonts.ready);
await page.screenshot({path:root+'/board-preview.png'});
await page.locator('[data-open="S01"]').first().click();await page.locator('dialog [data-go="S02"]').first().click();const hotspot=await page.locator('#lightbox-title').textContent();await page.locator('#lightbox-close').click();
await page.locator('#replay-step').click();const reel=await page.locator('.reel-status').textContent();await page.locator('#replay-reduced').click();const reduced=await page.locator('#replay-reduced').getAttribute('aria-pressed');
await page.pdf({path:root+'/Battle-Royale-design-review.pdf',printBackground:true,preferCSSPageSize:true});
await page.setViewportSize({width:390,height:844});await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:root+'/board-mobile.png'});
const baseline=JSON.parse(await fs.readFile(root+'/source-baseline.json','utf8'));const crypto=await import('node:crypto');const changed=[];for(const [p,h] of Object.entries(baseline)){if(crypto.createHash('sha256').update(await fs.readFile(p)).digest('hex')!==h)changed.push(p)}
const audit={screens:manifest.length,errors,bounds,hotspot,reel,reduced,productionFilesChanged:changed};await fs.writeFile(root+'/render-audit.json',JSON.stringify(audit,null,2));console.log(JSON.stringify(audit));await browser.close();
