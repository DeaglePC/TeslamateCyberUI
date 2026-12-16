/* Run with Playwright installed separately. The test reads the UI, not sample.js. */
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const playwright = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const engine = process.env.BROWSER || 'chromium';
const local = pathToFileURL(path.resolve(process.argv[2] || path.join(__dirname, 'index.html'))).href;
const round = n => Math.round(n * 100) / 100;
const sum = values => round(values.reduce((s, value) => s + value, 0));

async function verify(browser) {
  const page = await browser.newPage({locale:'zh-CN',timezoneId:'Asia/Shanghai',reducedMotion:'reduce'});
  const errors = [];
  page.setDefaultTimeout(3500);
  page.on('pageerror',e => errors.push(e.message));
  page.on('requestfailed',r => errors.push(r.url()));
  page.on('request',r => {if (/^https?:/.test(r.url())) errors.push('External request '+r.url())});
  const el = selector => page.locator(selector).first();
  const action = a => el('[data-action="'+a+'"]');
  const read = async selector => (await el(selector).innerText()).replace(/\s+/g,'');
  const click = async (...names) => {
    for (const name of names) await action(name).click();
  };
  const open = async (platform,width,height,options='solo') => {
    await page.setViewportSize({width,height});
    await page.goto(local+'?platform='+platform+'&'+options);
    await page.waitForSelector('#app > *');
    assert.equal(await el('#screen').getAttribute('data-os'),platform);
  };
  const clean = async context => {
    const issues = await page.evaluate(() => {
      const errors = [];
      const visible = document.body.innerText;
      if(/undefined|NaN|Infinity|\bnull\b/.test(visible)) errors.push('invalid data');
      for (const x of document.querySelectorAll('#tools,#app,.scroll,.hero,.facts,.tabs,.watch-ui,.appbar,.row-val,.act-body,.pref-row,.stats-view,.stat,.map-bottom,.dialog')) {
        if (x.clientWidth && x.scrollWidth > x.clientWidth+2) errors.push([x.className||x.id,x.scrollWidth,x.clientWidth]);
      }
      for (const x of document.querySelectorAll('.watch-ui,.watch-meta')) {
        if (x.clientHeight && x.scrollHeight > x.clientHeight+1) errors.push([x.className,x.scrollHeight,x.clientHeight]);
      }
      return errors;
    });
    assert.deepEqual(errors,[],context);
    assert.deepEqual(issues,[],context);
  };
  const checkCurve = async (selector,charges=0) => {
    const result=await el(selector).evaluate(g=>{
      const path=g.querySelector('.chart-line'), d=path.getAttribute('d');
      const area=g.querySelector('.chart-area').getAttribute('d');
      const mint=[...g.querySelectorAll('.charge-trace')];
      const point=g.querySelector('circle'),end=path.getPointAtLength(path.getTotalLength());
      const ticks=[...g.querySelectorAll('path[stroke="var(--line)"]')].map(p=>p.getBBox().y);
      const max=parseFloat(g.querySelectorAll('svg text')[4].textContent);
      const bounds=path.getBBox(),values=g.dataset.values.split(',').map(Number);
      const y=v=>ticks[0]+v/max*(ticks.at(-1)-ticks[0]);
      return {
        smooth:/[QC]/.test(d)&&!/NaN|Infinity/.test(d),
        sameFill:area.startsWith(d+' V'),
        highlights:mint.length,
        aligned:mint.every(part=>d.includes(part.getAttribute('d').slice(1))),
        extrema:Math.abs(bounds.y-y(Math.max(...values)))<.1&&
            Math.abs(bounds.y+bounds.height-y(Math.min(...values)))<.1,
        endpoint:Math.hypot(end.x-point.cx.baseVal.value,end.y-point.cy.baseVal.value)<.1
      };
    });
    assert.deepEqual(result,{smooth:true,sameFill:true,highlights:charges,aligned:true,extrema:true,endpoint:true},selector);
  };
  const home = async (device,w,h,opts='solo') => {
    const context = [device,w,h,opts].join('/');
    await open(device,w,h,opts);
    await clean(context);
    assert.equal(await read('.soc'),'72%',context);
    assert.equal(await read('.range'),'360km',context);
    const watch = device==='watch';
    const facts = await read(watch?'.watch-state':'.hero-readings');
    assert.match(facts,/21:00/,context);
    if(!watch){
      assert.match(facts,/7\.2kW/,context);
      assert.match(facts,/14\.4kWh/,context);
      await checkCurve('.soc-chart',3);
    }
    const label=watch?'.watch-home .watch-link':'.map-label';
    assert.equal(await read(label),'上海国金中心',context);
    const obscured = await el(label).evaluate(x => {
      const r=x.getBoundingClientRect();
      const nav=document.querySelector('.narrow .tabs');
      const bottom=nav?.getBoundingClientRect().top??innerHeight;
      return r.bottom > bottom+1 || r.left < 0 || r.right > innerWidth;
    });
    assert(!obscured,context+' — location must be visible before scrolling');
  };
  for (const screen of [
    ['mac',3440,1440],['mac',1440,900],['mac',1024,768],['mac',1280,800,'solo&theme=light&large'],
    ['ios',402,874],['ios',375,812],['ios',320,568],['ios',375,667,'solo&theme=light&large'],
    ['android',412,892],['android',1152,800],['android',360,740],['android',320,568],['ipad',1180,820],['ipad',820,1180],
    ['watch',208,248],['watch',162,197]
  ]) await home(...screen);
  console.log('✓ First screen, four primary readings and layout across 16 viewports');

  const values = async () => (await el('.bars-chart').getAttribute('data-values')).split(',').map(Number);
  const recordTotals = async () => page.locator('.row-val .num').evaluateAll(nodes=>nodes.map(x=>parseFloat(x.textContent)));
  const rows = async () => page.locator('.day-row b').evaluateAll(nodes=>nodes.map(x=>parseFloat(x.textContent)).reverse());
  await open('mac',1440,900);
  await click('span:1');
  const hist = (await el('.soc-chart').getAttribute('data-values')).split(',').map(Number);
  assert.deepEqual(hist,[71,71,65,65,59,59,54,54,48,48,72]);
  await checkCurve('.soc-chart',1);
  await el('.soc-chart').focus();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  assert.match(await read('.chart-tip'),/48%.*16:40.*充电/);
  await page.keyboard.press('ArrowRight');
  assert.match(await read('.chart-tip'),/72%.*18:40.*充电/);
  await click('nav:drive');
  assert.match(await read('.totals'),/15次·517\.8km/);
  assert.equal(sum(await recordTotals()),517.8);
  assert.equal(await read('.activity-row .num'),'24.2km');
  assert.match(await read('.detail-values'),/24\.2km.*42分.*149Wh\/km/);
  await click('tab:chart');
  await clean('weekly drive stats');
  const days = [79,46,69.2,154.8,51,51.4,66.4];
  assert.deepEqual(await values(),days);
  assert.deepEqual(await rows(),days);
  assert.equal(await read('[data-stat=default] .num'),'517.8km');
  assert.equal(await read('[data-stat=eff] .num'),'151Wh/km');
  assert.equal(await read('[data-stat=count] .num'),'15次');
  assert.equal(await read('[data-stat=min] .num'),'740分');
  await el('.bars-chart').focus();
  await page.keyboard.press('Home');
  for(let i=0;i<3;i++) await page.keyboard.press('ArrowRight');
  assert.match(await read('.chart-tip'),/154\.8km.*12月12日/);
  await click('stat:min');
  assert.equal(sum(await values()),740);
  await click('stat:count');
  assert.equal(sum(await values()),15);
  await click('stat:default','day:15');
  assert.match(await read('.totals'),/3次·66\.4km/);
  await click('tab:chart','stat:min');
  assert.deepEqual(await values(),[111]);
  await click('date','range:7','nav:charge');
  assert.equal(sum(await recordTotals()),74.4);
  assert.match(await read('.totals'),/3次·74\.4kWh/);
  await click('tab:chart');
  assert.equal(await read('[data-stat=default] .num'),'74.4kWh');
  assert.deepEqual(await values(),[0,22.8,0,37.2,0,0,14.4]);
  assert.equal(sum(await rows()),74.4);
  await click('stat:cost');
  assert.equal(sum(await values()),88.56);
  await el('.bars-chart').focus();
  await page.keyboard.press('Home');
  assert.match(await read('.chart-tip'),/暂无数据/);
  await click('date','range:0');
  assert.match(await read('.blank'),/暂无记录/);
  await click('date','custom','pick:11','pick:14','apply');
  assert.equal(await read('.date-pill'),'12/11–12/14');
  await click('nav:drive');
  assert.equal(sum(await recordTotals()),326.4);
  await click('date','range:7');
  console.log('✓ 24 h history, weekly and daily totals, tooltip, day selection and shared date range');

  const checkMap = async (where,context) => {
    const found = await el(where).evaluate(map=>{
      const rect = map.getBoundingClientRect();
      const controls = [...map.querySelectorAll('.grow-icon,.zoom,.map-credit')].map(c=>c.getBoundingClientRect());
      const marks=[...map.querySelectorAll('svg g circle')];
      const inside = marks.filter(point=>{
        const r = point.getBoundingClientRect();
        if (r.left < rect.left || r.right > rect.right || r.top < rect.top || r.bottom > rect.bottom) return false;
        return !controls.some(c=>r.left<c.right && c.left<r.right && r.top<c.bottom && c.top<r.bottom);
      });
      return inside.length;
    });
    assert.equal(found,2,context+' — route markers clipped or obstructed');
  };
  const ids = [16,15,14,13,12,11,10,8,7,6,5,3,2,1,0];
  for(const [device,w,h] of [['mac',1200,768],['ipad',820,1180],['ios',320,568],['android',412,892]]) {
    await open(device,w,h,'solo&page=drive');
    for(const id of ids){
      const key=device+'/trip-'+id;
      await click('entry:'+id);
      await checkMap('.detail-map',key);
      await clean(key);
      await el('.detail-map button').click();
      await checkMap('.bigmap',key+'/expanded');
      await page.keyboard.press('Escape');
      if(w<750) await click('back');
    }
  }
  await open('ipad',1180,820,'solo&page=drive');
  const graph=el('.detail-chart .graph');
  await checkCurve('.detail-chart .graph');
  await graph.focus();
  await page.keyboard.press('Home');
  const marker=el('.route-point');
  const start=await marker.getAttribute('cx');
  await page.keyboard.press('ArrowRight');
  assert.notEqual(await marker.getAttribute('cx'),start);
  await page.keyboard.press('End');
  assert.match(await read('.chart-tip'),/16:32/);
  await click('line:other');
  assert.match(await read('.detail-chart h3'),/电量%/);
  await checkCurve('.detail-chart .graph');
  await click('nav:charge','entry:9','line:other');
  await checkCurve('.detail-chart .graph');
  console.log('✓ Rounded history, shared fill and charge paths, exact peaks, endpoints and sample times');
  console.log('✓ 60 trips across four layouts, 120 map views, both endpoints and chart scrub');
  for(const [target,width,height] of [['ios',375,812],['android',360,740],['mac',1440,900],['ipad',1180,820]]) {
    await open(target,width,height);
    await click('current');
    assert.match(await read('.d-current'),/14\.4kWh.*7\.2kW.*21:00/);
    await click('line:other');
    assert.match(await read('.detail-chart h3'),/功率kW/);
    await el('.d-current .map-button').click();
    await click('zoom:1');
    assert.equal(await el('.bigmap .map-art').getAttribute('data-zoom'),'1.6');
    const viewport=el('.bigmap .map-art');
    await viewport.focus();
    await page.keyboard.press('ArrowDown');
    assert.match(await el('.map-canvas').getAttribute('style'),/-36px/);
    await page.keyboard.press('Home');
    assert.match(await el('.map-canvas').getAttribute('style'),/translate\(0px, 0px\)/);
    await click('zoom:-1');
    await page.keyboard.press('Escape');
    assert(await el('.d-current').isVisible());
    await page.keyboard.press('Escape');
    assert(await action('current').evaluate(e=>e===document.activeElement));
    await click('nav:settings');
    const size=()=>el('[data-action="size:large"]').evaluate(x=>parseFloat(getComputedStyle(x).fontSize));
    const regular=await size();
    await click('size:large');
    assert(await size()>regular || width<375);
    await click('unit:mi','appearance:light','nav:home');
    assert.equal(await read('.range'),'224mi');
    assert.equal(await el('html').getAttribute('data-theme'),'light');
    await clean('light, miles, larger type on '+target);
    await click('nav:drive','tab:chart');
    assert.equal(await read('[data-stat=default] .num'),'321.7mi');
    assert.equal(await read('[data-stat=eff] .num'),'243Wh/mi');
    await clean('stats in miles on '+target);
    await click('nav:charge','tab:chart');
    await clean('charge stats with larger type on '+target);
  }
  console.log('✓ Nested dialogs, focus return, units, larger type and light appearance');

  await open('mac',1280,880,'');
  for(const name of ['android','ios','ipad','watch','mac']){
    await click('device:'+name);
    assert.equal(await el('#screen').getAttribute('data-os'),name);
    await clean('preview '+name);
    if(name==='android'){
      await click('androidSize');
      assert(await el('#app > .tabs').isVisible());
      await click('nav:drive');
      assert(await el('.entries').isVisible() && await el('.record-detail').isVisible());
      await click('nav:home','androidSize');
      assert(await el('.stage-app > .tabs').isVisible());
    }
    if(name==='ipad'){
      await click('rotate');
      assert(await el('#screen').evaluate(x=>x.clientHeight>x.clientWidth));
      await click('rotate');
      assert(await el('#screen').evaluate(x=>x.clientHeight<x.clientWidth));
    }
    if(name==='watch'){
      await click('watchSize');
      assert.equal(await el('#screen').evaluate(x=>x.clientWidth),162);
      await click('current');
      assert.match(await read('.watch-meta'),/14\.4kWh.*48%→72%.*7\.2kW.*21:00/);
      await click('close','map:');
      assert.match(await read('.wmap'),/上海国金中心/);
      await click('close','wheel:1');
      assert.equal(await read('.watch-big'),'24.2km');
      await page.keyboard.press('ArrowDown');
      assert.equal(await read('.watch-big'),'14.4kWh');
      await click('watchDetail:17');
      await clean('small watch charge detail');
      await click('close','nav:home');
    }
  }
  await click('fold');
  assert(await el('.sidebar.fold').isVisible());
  for(const state of ['parked','low','noEta','stale','error','empty','tiny','loading','charging']){
    await click('scenario','mode:'+state);
    await clean('mode '+state);
    if(state==='parked')assert.match(await read('.hero'),/已停车.*16,843km/);
    if(state==='noEta'){
      assert.match(await read('.hero-readings'),/已充时长2小时/);
      assert(!/21:00/.test(await read('.hero-readings')));
    }
    if(state==='low'){
      assert.match(await read('.hero'),/电量偏低.*16%.*80km/);
      await click('lowInfo');
      assert.match(await read('.d-low'),/12月12日/);
      await page.keyboard.press('Escape');
    }
    if(state==='stale'||state==='error'){
      assert.match(await read('.problem'),/18:40/);
      await click('recover');
      assert.equal(await el('.problem').count(),0);
    }
    if(state==='empty'){
      assert.match(await read('.blank'),/暂无车辆数据/);
      assert(!await el('.soc').count());
    }
    if(state==='tiny')assert.equal(await page.locator('.activity-row').count(),1);
    if(state==='loading')assert.equal(await el('.main').getAttribute('aria-busy'),'true');
  }
  await open('ios',375,812,'');
  assert(await el('body').evaluate(x=>x.classList.contains('edge')));
  await click('edge');
  assert(!await el('body').evaluate(x=>x.classList.contains('edge')));
  await click('edge','scenario','mode:low');
  assert.match(await read('.hero'),/电量偏低.*16%.*80km/);
  await clean('narrow viewer');
  assert.deepEqual(errors,[]);
  console.log('✓ Five device selectors, tablet rotation, watch pages, nine scenarios and local-only loading');
}

(async()=>{
  const browser=await playwright[engine].launch({headless:true,...(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{})});
  try{await verify(browser);console.log('PASS · '+engine)}
  finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});

