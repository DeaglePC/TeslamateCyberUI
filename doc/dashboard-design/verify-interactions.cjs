/* Local smoke checks for the renderer, gestures, visual fallbacks, and native bridge. */
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const assert = require('node:assert/strict');
const local = pathToFileURL(path.join(__dirname,'index.html')).href;
const engine = process.env.BROWSER || 'chromium';
const playwright = require(process.env.PLAYWRIGHT_PATH || 'playwright');

async function run(browser) {
  const page=await browser.newPage({locale:'zh-CN',viewport:{width:402,height:874}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('requestfailed',e=>errors.push(e.url()));
  page.on('request',e=>{if(/^https?:/.test(e.url()))errors.push(e.url())});
  page.setDefaultTimeout(9000);
  const visit=async (state='ios&solo')=>page.goto(local+'?platform='+state);
  const get=s=>page.locator(s).first();
  const button=v=>get('button[data-action="'+v+'"]');
  const click=async (...ids)=>{for(const id of ids)await button(id).click()};
  const wait=async()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const sample=async()=>{
    await wait();
    return get('[data-vehicle].live canvas').evaluate(canvas=>{
      const c=document.createElement('canvas');c.width=48;c.height=32;
      const ctx=c.getContext('2d');ctx.drawImage(canvas,0,0,c.width,c.height);
      const data=ctx.getImageData(0,0,c.width,c.height).data;
      const result={red:0,total:0,hash:0};
      for(let i=0;i<data.length;i+=4){
        if(data[i+3]<180)continue;
        if(data[i]>data[i+1]+43)result.red++;
        result.total++;
        result.hash=(Math.imul(result.hash,31)+data[i])|0;
      }
      return result;
    })
  };
  await visit();
  await page.waitForSelector('.vehicle-art.live canvas',{timeout:25000});
  const before=await sample();
  assert(before.total>220 && before.red<20,JSON.stringify(before));
  assert.equal(await get('.vehicle-art img').getAttribute('src'),'assets/model-silver.webp');
  const hero=get('.vehicle-art');
  const box=await hero.boundingBox();
  const point={x:box.x+box.width*.21,y:box.y+box.height*.36};
  await page.mouse.move(point.x,point.y);
  await page.mouse.down();
  await page.mouse.move(point.x+box.width*.39,point.y+20,{steps:6});
  await page.mouse.up();
  await wait();
  assert.equal(await get('.dialog').count(),0);
  const after=await sample();
  assert.notEqual(before.hash,after.hash);
  assert(Math.abs(Number(await hero.getAttribute('data-angle'))-(41+235*.39))<2);
  await hero.press('Home');
  await wait();
  assert.equal(await hero.getAttribute('data-angle'),'41.0');
  await hero.click();
  await click('paint:red');
  const red=await sample();
  assert(red.total>220 && red.red>70,JSON.stringify(red));
  await click('paint:silver');
  const silver=await sample();
  assert(silver.total>220 && silver.red<20,JSON.stringify(silver));
  await get('.info-image').press('ArrowRight');
  await wait();
  assert.equal(await get('.info-image').getAttribute('data-angle'),'56.0');
  await get('.info-image').press('ArrowLeft');
  await get('.info-image').press('ArrowLeft');
  await wait();
  assert.equal(await get('.info-image').getAttribute('data-angle'),'26.0');
  await click('resetCar','paint:graphite','paint:white','close');
  await wait();
  assert.equal(await hero.getAttribute('data-angle'),'41.0');
  assert.equal(await get('.vehicle-art img').getAttribute('src'),'assets/model-white.webp');
  assert.equal(await page.locator('canvas').count(),1);
  assert((await sample()).red<20);
  console.log('✓ Nonempty WebGL frame, real viewpoint change, all paints, keyboard, reset and canvas reuse');

  const material=()=>get('html').getAttribute('data-material');
  assert.equal(await material(),'glass');
  const blur=()=>get('.tabs').evaluate(n=>getComputedStyle(n).backdropFilter||getComputedStyle(n).webkitBackdropFilter);
  assert.match(await blur(),/blur/);
  const home=await button('nav:home').boundingBox(),charge=await button('nav:charge').boundingBox();
  await page.mouse.move(home.x+home.width/2,home.y+home.height/2);
  await page.mouse.down();
  await page.mouse.move(charge.x+charge.width/2,charge.y+charge.height/2,{steps:5});
  assert(await get('.tabs.dragging').isVisible());
  await page.mouse.up();
  assert.equal(await button('nav:charge').getAttribute('aria-pressed'),'true');
  await click('nav:settings','material:off');
  assert.equal(await material(),'solid');
  assert.equal(await blur(),'none');
  await click('material:auto','nav:drive');
  await page.emulateMedia({contrast:'more'});
  await page.waitForSelector('html[data-material=solid]');
  await page.emulateMedia({contrast:'no-preference',reducedMotion:'reduce'});
  await page.waitForSelector('html[data-material=glass]');
  await click('nav:charge');
  assert.equal(await get('.lens').evaluate(n=>n.getAnimations().length),0);
  await visit('watch&small');
  assert(!await get('canvas').count());
  await click('vehicle');
  await page.waitForSelector('.watch-garage .live canvas',{timeout:25000});
  assert((await sample()).total>120);
  const angle=await get('.watch-garage [data-vehicle]').getAttribute('data-angle');
  await click('wheel:1');
  await wait();
  assert.notEqual(await get('.watch-garage [data-vehicle]').getAttribute('data-angle'),angle);
  await click('close');
  assert(await get('.watch-reading').isVisible());
  console.log('✓ Watch on-demand 3D view and digital crown simulation');
  await visit('android&solo&poster');
  assert.equal(await material(),'platform');
  assert(!await get('.lens').count());
  console.log('✓ Sliding tab, opaque override, higher contrast, reduced motion and Android navigation');

  await page.addInitScript(()=>{
    const media=window.matchMedia.bind(window);
    window.matchMedia=q=>q.includes('prefers-reduced-transparency')?{matches:true,addEventListener(){}}:media(q);
    const getContext=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(name,...args){
      return name==='webgl2'?null:getContext.call(this,name,...args);
    };
  });
  await visit();
  await page.waitForSelector('html[data-model-state=poster]');
  assert.equal(await material(),'solid');
  assert.equal(await get('.vehicle-art img').getAttribute('src'),'assets/model-silver.webp');
  assert(await get('.vehicle-art img').evaluate(img=>img.complete&&img.naturalWidth>0));
  await hero.click();
  assert.match(await get('.orbit-hint').innerText(),/静态预览/);
  await click('paint:silver','close','nav:drive');
  assert(await get('.entries').isVisible());
  assert.deepEqual(errors,[]);
  console.log('✓ No WebGL and reduced transparency retain the dashboard and vehicle details');

  // Verify the web end of the bridge. The macOS binary also exercises the real WKWebView.
  const native=await browser.newPage({viewport:{width:390,height:790}});
  await native.addInitScript(()=>{
    window.cyberNative='ios';window.sent=[];
    window.webkit={messageHandlers:{cyberTabs:{postMessage:m=>window.sent.push(m)}}};
  });
  await native.goto(local+'?poster');
  assert(await native.locator('.onboarding').isVisible());
  assert(!await native.locator('.tabs').count());
  assert.equal(await native.evaluate(()=>window.sent.at(-1).show),false);
  await native.evaluate(()=>window.cyberNavigate('drive'));
  assert.equal(await native.locator('#url').inputValue(),'');
  await native.locator('[data-action="cfg:example"]').click();
  await native.locator('#cfgSubmit').click();
  await native.waitForSelector('.hero');
  assert.equal(await native.evaluate(()=>window.sent.at(-1).show),true);
  assert.equal(await native.locator('html').getAttribute('data-material'),'native');
  assert(!await native.locator('.tabs').isVisible());
  assert(!await native.locator('.sysbar,.home-indicator').count());
  await native.evaluate(()=>window.cyberNavigate('drive'));
  assert.equal(await native.evaluate(()=>window.sent.at(-1).active),'drive');
  await native.locator('[data-action="entry:16"]').click();
  assert.equal(await native.evaluate(()=>window.sent.at(-1).show),false);
  await native.locator('[data-action="back"]').click();
  assert.equal(await native.evaluate(()=>window.sent.at(-1).show),true);
  await native.evaluate(()=>window.cyberNavigate('settings'));
  await native.locator('[data-action="cfg:database"]').click();
  assert.equal(await native.evaluate(()=>window.sent.at(-1).show),false);
  await native.locator('button[data-action="close"]').click();
  assert.equal(await native.evaluate(()=>window.sent.at(-1).show),true);
  console.log('✓ Native first run, one tab bar, records and settings sheets');
}
(async()=>{
  const browser=await playwright[engine].launch({headless:true,...(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{})});
  try{await run(browser);console.log('PASS · '+engine)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
