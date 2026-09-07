import { test, expect } from '@playwright/test';
const shot=async(page,info,name)=>{await expect(page.locator('[data-game][data-ready=true]')).toBeVisible();await page.locator('img').evaluateAll(imgs=>imgs.forEach(i=>i.loading='eager'));await expect.poll(()=>page.locator('img').evaluateAll(imgs=>imgs.every(i=>i.complete&&i.naturalWidth>0))).toBe(true);await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur()});return page.screenshot({path:`.impeccable/review/build-${name}-${info.project.name}.png`,fullPage:true,animations:'disabled'});};
const origin='http://127.0.0.1:3177';
async function isolate(page){
 await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 await page.route('**/api/auth/me',r=>r.fulfill({status:401,json:{user:null}}));
 await page.route('**/api/studio/**',r=>r.fulfill({json:{data:[]}}));
 await page.route('**/api/credits',r=>r.fulfill({status:401,json:{error:'Sign in'}}));
}
async function gate(page){await page.getByRole('button',{name:'ENTER THE HIVE',exact:true}).click();await page.getByRole('button',{name:'A LITTLE DEEPER'}).click()}
async function scenario(page,value){await page.getByText('Preview scenarios',{exact:true}).click();await page.getByLabel('Exercise a state').selectOption(value);await page.getByText('Preview scenarios',{exact:true}).click()}
test('Hive keeps four distinct choices, inspection is neutral, collection survives refresh and replay asks for another entry',async({page},info)=>{
 await isolate(page);await page.goto('/dream-hive?preview=1');await shot(page,info,'hive-landing');await gate(page);await shot(page,info,'hive-gate');
 await expect(page.getByRole('button',{name:'ENTER FOR 40 CREDITS'})).toBeEnabled();
 await page.getByRole('button',{name:'ENTER FOR 40 CREDITS'}).click();
 await page.getByRole('button',{name:/SELECT ART STYLE/}).click();
 await page.getByRole('button',{name:/Surrealism The impossible/}).click();await shot(page,info,'hive-catalog');
 await page.getByRole('button',{name:'DREAM WITH THIS STYLE'}).click();
 await page.getByRole('button',{name:'MEET THE FIRST PAIR'}).click();
 await page.getByRole('button',{name:'Inspect The sleeping observatory',exact:true}).click();
 await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('button',{name:'Close dialog'}).click();
 await expect(page.getByLabel('0 of 4 visions collected')).toBeVisible();
 await page.getByRole('button',{name:'Keep The sleeping observatory'}).click();
 await expect(page.getByLabel('1 of 4 visions collected')).toBeVisible();
 await page.reload();await page.getByRole('button',{name:'RESUME YOUR VISIT'}).click();
 await expect(page.getByLabel('1 of 4 visions collected')).toBeVisible();
 await shot(page,info,'hive-pair');
 await page.getByRole('button',{name:'Keep A garden under glass'}).click();
 await page.getByRole('button',{name:'Keep A quieter kind of giant'}).click();
 await page.getByRole('button',{name:'Keep Where the garden ends'}).click();
 await expect(page.getByText('+25 Honey',{exact:true})).toBeVisible();await shot(page,info,'hive-complete');
 await page.getByRole('button',{name:'VIEW MY COLLECTION',exact:true}).click();
 await expect(page).toHaveURL(/dream-hive\/collection/);await shot(page,info,'hive-collection');await expect(page.getByRole('heading',{name:'After the rain'})).toBeVisible();
 await page.reload();await page.getByRole('button',{name:'Open After the rain',exact:true}).click();
 await expect(page.getByRole('dialog')).toBeVisible();
 await page.getByRole('button',{name:'REVISIT THIS TERRITORY'}).click();
 await expect(page.getByRole('button',{name:'ENTER FOR 40 CREDITS'})).toBeVisible();
 await expect(page.locator('.game-currency.credits b')).toHaveText('80');
 await expect(page.locator('.game-currency.honey b')).toHaveText('205');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('Hive recovers only missing visions without another entry fee',async({page})=>{
 await isolate(page);await page.goto('/dream-hive?preview=1');await scenario(page,'partial');await gate(page);
 await page.getByRole('button',{name:'ENTER FOR 40 CREDITS'}).click();await page.getByRole('button',{name:/CHAOS Let/}).click();
 await expect(page.getByText('6 visions kept.',{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'RECOVER MISSING VISIONS'}).click();
 await expect(page.getByRole('button',{name:'MEET THE FIRST PAIR'})).toBeVisible();
 await expect(page.locator('.game-currency.credits b')).toHaveText('80');
});
test('Hive insufficient Credits cannot begin a paid visit',async({page})=>{
 await isolate(page);await page.goto('/dream-hive?preview=1');await scenario(page,'insufficient');await gate(page);
 await expect(page.getByRole('button',{name:'ENTER FOR 40 CREDITS'})).toBeDisabled();await expect(page.locator('.game-currency.credits b')).toHaveText('25');
});
test('Battle entry is explicit; a live late join preserves the real timer and acknowledged vote',async({page},info)=>{
 await isolate(page);await page.goto('/tournament?preview=1');await expect(page.getByRole('heading',{name:'Night Orchard'})).toBeVisible();await shot(page,info,'battle-lobby');
 await page.getByRole('button',{name:'ENTER BATTLE',exact:true}).click();
 await expect(page.getByText('DreamBees will randomly select',{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'ENTER FOR 50 CREDITS'}).click();
 await expect(page.locator('.game-currency.credits b')).toHaveText('1,370');
 await scenario(page,'late_join');await expect(page.getByText('LIVE VOTING',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'VOTE LEFT',exact:true}).click();
 await expect(page.getByRole('button',{name:'YOUR VOTE ✓',exact:true})).toBeDisabled();
 await shot(page,info,'battle-live');
 await page.reload();await expect(page.getByRole('button',{name:'YOUR VOTE ✓',exact:true})).toBeVisible();
 await expect(page.getByText('MATCH STARTING',{exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('Tournament resolution exposes net credits and returns with settled persistent balance',async({page})=>{
 await isolate(page);await page.goto('/tournament?preview=1');await scenario(page,'finish');await page.getByRole('button',{name:'RETURN TO YOUR BATTLE'}).click();
 await page.getByRole('button',{name:'VIEW THE RESULTS'}).click();await page.getByRole('button',{name:'MEET THE TOP THREE'}).click();
 await page.getByRole('button',{name:'YOUR RESULT',exact:true}).click();await expect(page.getByRole('heading',{name:'+35 ELO'})).toBeVisible();
 await page.getByRole('button',{name:'CREDIT RESULT'}).click();await expect(page.getByText('+550 Credits net')).toBeVisible();
 await page.getByRole('button',{name:'BATTLE COMPLETE',exact:true}).click();await page.getByRole('button',{name:'BACK TO BATTLE ROYALE'}).click();
 await expect(page.locator('.game-currency.credits b')).toHaveText('1,970');
});
test('uncertain live entry is reconciled by receipt after refresh, never posted twice',async({page})=>{
 await isolate(page);let posts=0,receipts=0;const snapshot={kind:'hive',version:1,serverNow:new Date().toISOString(),viewer:{id:'player-a',name:'Mira',handle:'mira'},wallet:{credits:'120',honey:'0'},quote:{id:'quote-a',amount:'40',balanceAfter:'80',expiresAt:new Date(Date.now()+60000).toISOString(),eligible:true},styles:[],session:null,collection:[],capabilities:{entry:true,recovery:true}};
 await page.route('**/api/auth/me',r=>r.fulfill({json:{user:{id:'player-a'}}}));
 await page.route('**/api/play/hive',r=>r.fulfill({json:snapshot}));
 await page.route('**/api/play/hive/commands',r=>{posts++;return r.abort('failed')});
 await page.route('**/api/play/hive/commands/*',r=>{receipts++;return r.fulfill({json:{requestId:r.request().url().split('/').pop(),status:'pending',snapshot}})});
 await page.goto('/dream-hive');await gate(page);await page.getByRole('button',{name:'ENTER FOR 40 CREDITS'}).click();
 await expect(page.getByRole('heading',{name:'Checking this visit'})).toBeVisible();await page.reload();await gate(page);
 await expect(page.getByRole('button',{name:'ENTER FOR 40 CREDITS'})).toBeDisabled();expect(posts).toBe(1);await expect.poll(()=>receipts).toBeGreaterThan(0);
});
