/* Exercise the initial connection, map preferences and database footprint from file://.
   Fixtures are deliberately fictitious. No credentials or live endpoints are required. */
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const playwright=require(process.env.PLAYWRIGHT_PATH||'playwright');
const engine=process.env.BROWSER||'chromium';
const url=page=>pathToFileURL(path.resolve(__dirname,page)).href;
const index=url('index.html');

async function verify(browser){
  const p=await browser.newPage({locale:'zh-CN',timezoneId:'Asia/Shanghai',reducedMotion:'reduce'});
  p.setDefaultTimeout(4400);
  const errors=[];
  p.on('requestfailed',r=>{if(!r.failure()?.errorText.includes('cancelled'))errors.push(r.url())});
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('external request')});
  p.on('pageerror',e=>errors.push(e.message));
  const el=s=>p.locator(s).first();
  const act=id=>el('button[data-action="'+id+'"]');
  const tap=async(...buttons)=>{for(const id of buttons)await act(id).click()};
  const visible=async selector=>el(selector).waitFor({state:'visible'});
  const absent=async selector=>el(selector).waitFor({state:'hidden'});
  const read=async selector=>(await el(selector).innerText()).replace(/\s+/g,'');
  const outcome=async value=>el('#outcome').selectOption(value);
  const fill=async(id,value)=>el('#'+id).fill(value);
  const submit=async()=>el('#cfgSubmit').click();
  const open=async(os,width,height,options='solo&poster&state=setup')=>{
    await p.setViewportSize({width,height});
    await p.goto(index+'?platform='+os+'&'+options);
    await visible('#app > *');
  };
  const clean=async context=>{
    const bad=await p.evaluate(()=>{
      const result=[];
      for(const el of document.querySelectorAll('#screen,#app,.main,.setup-grid,.setup-fields,.cfg-form,.cfg-field,.dialog-body,.watch-ui,.watch-extra,.panel,.cfg-row,.cfg-source,.cfg-note,.cfg-primary,.cfg-demo select,.cfg-demo,.watch-extra-title,.watch-meta>div')){
        if(el.clientWidth&&el.scrollWidth>el.clientWidth+2)result.push([el.className||el.id,el.clientWidth,el.scrollWidth]);
        if(el.matches('.watch-ui,.watch-extra')&&el.scrollHeight>el.clientHeight+1)result.push(['height',el.className,el.clientHeight,el.scrollHeight]);
      }
      const controls=[...document.querySelectorAll('.cfg-form [id]')].map(e=>e.id);
      if(new Set(controls).size!==controls.length)result.push('duplicate form IDs');
      const bounds=sel=>document.querySelector(sel)?.getBoundingClientRect();
      const size=bounds('.cfg-bytes'),navigation=bounds('.stage-app > .tabs');
      if(size&&navigation&&size.bottom>navigation.top)result.push(['storage obscured',size.bottom,navigation.top]);
      const bottom=bounds('.onboarding .home-indicator');
      const last=bounds('.onboarding #outcome');
      if(bottom&&last&&bottom.top<last.bottom-4&&bottom.top>last.top+4)result.push(['gesture area',bottom.top,last.top,last.bottom]);
      return result;
    });
    assert.deepEqual(bad,[],context+': '+JSON.stringify(bad));
    assert.deepEqual(errors,[]);
  };
  const noSecrets=async()=>{
    assert(await p.evaluate(()=>{
      const markup=document.documentElement.outerHTML;
      const data=[location.href,document.cookie,JSON.stringify(localStorage),JSON.stringify(sessionStorage),markup];
      return !data.some(value=>value.includes('secret_fixture_'))&&
        ![...document.querySelectorAll('input')].some(input=>input.value.includes('secret_fixture_'));
    }),'secrets are absent after save or cancellation');
  };

  await p.setViewportSize({width:1320,height:946});
  await p.goto(url('setup.html'));
  await visible('#url');
  assert.equal(await el('#url').inputValue(),'');
  assert(!await el('.tabs,.hero,.map-canvas,.sidebar').count());
  await p.evaluate(()=>window.cyberNavigate('charge'));
  assert(await el('.onboarding').isVisible());
  await submit();
  assert.match(await read('#urlError'),/请填写/);
  assert.equal(await el('#url').getAttribute('aria-invalid'),'true');
  for(const bad of ['host:8080','javascript:alert(1)','file:///etc/','http://','http://a:70000',
    'https://user:pwd@host','https://host/?apikey=no','http://<script>','https://host/#anything','https://exa mple.com']){
    await fill('url',bad);await submit();
    assert.match(await read('#urlError'),/http:/);
  }
  await tap('cfg:example');await outcome('offline');await submit();
  await visible('#url[aria-invalid=true]');
  assert.match(await read('#urlError'),/超时/);
  assert.equal(await el('#url').inputValue(),'https://cyberui.example.com');
  await outcome('auth');await submit();
  await visible('#serverKey[aria-invalid=true]');
  assert.match(await read('#serverKeyError'),/要求身份验证/);
  assert.equal(await read('#keyRequirement'),'必填');
  assert(await el('#serverKey').evaluate(e=>e.required));
  await fill('serverKey','secret_fixture_auth');
  await tap('cfg:reveal');
  assert.equal(await el('#serverKey').getAttribute('type'),'text');
  await tap('cfg:reveal','theme');
  assert.equal(await el('#serverKey').getAttribute('type'),'password');
  assert.equal(await el('#serverKey').inputValue(),'secret_fixture_auth');
  await submit();await visible('#serverKey[aria-invalid=true]');
  assert.match(await read('#serverKeyError'),/无效/);
  await fill('url','https://My.Example.com:8443/tesla/api/v1///');
  assert.equal(await read('#keyRequirement'),'选填');
  await outcome('ok');
  await el('#serverKey').press('Enter');
  await visible('.cfg-form[aria-busy=true]');
  assert(await el('#cfgSubmit').isDisabled());
  await visible('.hero');await noSecrets();
  await tap('nav:settings');
  assert.match(await read('.cfg-panel'),/https:\/\/my.example.com:8443\/tesla.*已配置/);
  console.log('✓ Empty address, format, timeout, authentication, masking, keyboard submit and URL normalization');

  await tap('cfg:serverKey');await visible('#retainServer');
  await fill('url','http://127.0.0.1:8080');
  await visible('#serverKey');assert.equal(await el('#serverKey').inputValue(),'');
  await outcome('offline');await submit();await visible('[aria-invalid=true]');
  await p.keyboard.press('Escape');
  assert.match(await read('.cfg-panel'),/my.example.com:8443.*已配置/);
  assert(await act('cfg:serverKey').evaluate(e=>e===document.activeElement));
  await tap('cfg:server','cfg:editServerKey');await fill('serverKey','secret_fixture_cancel');
  await submit();await tap('close');
  await p.waitForTimeout(735);await noSecrets();
  assert.match(await read('.cfg-panel'),/my.example.com:8443.*已配置/);
  await tap('cfg:server','cfg:clearServerKey');await submit();await absent('.dialog');
  assert.match(await read('.cfg-panel'),/未设置/);
  await tap('cfg:server');await fill('url','http://[::1]:8080/');await submit();await absent('.dialog');
  assert.match(await read('.cfg-panel'),/http:\/\/\[::1\]:8080/);
  console.log('✓ Editing and cancelling preserve the last connection with no credential carried to a different host');

  await tap('cfg:amapKey');
  assert(await el('#mapKey').evaluate(e=>document.activeElement===e));
  await submit();assert.match(await read('#mapKeyError'),/请填写/);
  await fill('mapKey','bad key');await submit();assert.match(await read('#mapKeyError'),/空格/);
  await tap('cfg:mapExample','cfg:reveal');
  assert.equal(await el('#mapKey').inputValue(),'sample-map-key');
  await outcome('denied');await submit();await visible('#mapKey[aria-invalid=true]');
  assert.match(await read('#mapKeyError'),/验证失败/);
  await tap('close');assert.match(await read('.prefs'),/OpenStreetMap.*未配置/);
  await tap('cfg:amap');
  assert.equal(await act('cfg:openstreet').getAttribute('aria-pressed'),'true');
  await fill('mapKey','secret_fixture_amap');
  assert.equal(await act('cfg:amapSource').getAttribute('aria-pressed'),'true');
  await submit();await absent('.dialog');await noSecrets();
  assert.match(await read('.prefs'),/地图来源高德地图.*已配置/);
  await tap('nav:home','map:');
  assert.match(await read('.d-map'),/OpenStreetMap.*高德已选.*离线示例/);
  await tap('close','nav:settings','cfg:amapKey');
  assert.equal(await el('#mapKey').count(),0);
  await tap('cfg:editMapKey');await fill('mapKey','secret_fixture_replace');
  await tap('close','cfg:amap','cfg:openstreet');await submit();await absent('.dialog');
  assert.match(await read('.prefs'),/OpenStreetMap.*已配置/);
  await tap('cfg:amap','cfg:amapSource');await submit();await absent('.dialog');
  await tap('cfg:amap','cfg:removeKey','cfg:cancel');assert(await el('.d-amap').isVisible());
  await tap('cfg:removeKey','cfg:forgetKey');
  assert.match(await read('.prefs'),/OpenStreetMap.*未配置/);
  await noSecrets();
  console.log('✓ AMap entry, error recovery, replacement, saved state, map selection, confirmation and OpenStreetMap fallback');

  await tap('cfg:database');
  await outcome('denied');await submit();await tap('close');await p.waitForTimeout(710);
  assert.equal(await read('.cfg-bytes'),'2.48GB');
  await tap('cfg:database');
  assert.match(await read('.db-reading'),/TeslaMate.*PostgreSQL.*2.48GB.*2,480,000,000字节/);
  for(const [mode,message] of [['denied',/没有查看权限/],['missing',/没有提供/],['timeout',/读取超时/]]){
    await outcome(mode);await submit();
    await visible('.cfg-form[aria-busy=true]');assert.match(await read('.db-reading'),/读取中/);
    await visible('.cfg-form[aria-busy=false]');
    assert.match(await read('.cfg-note'),message);
    assert.equal(await read('.db-reading strong'),'—');
    assert(!/2.48|0GB/.test(await read('.cfg-bytes')));
    await clean(mode);
  }
  await outcome('ok');await submit();await visible('.cfg-form[aria-busy=false]');
  assert.equal(await read('.db-reading strong'),'2.48GB');
  assert.match(await read('.cfg-detail'),/18:40/);
  await tap('close','scenario','mode:stale','cfg:database');assert.match(await read('.db-reading'),/连接中断/);
  await submit();await visible('.cfg-form[aria-busy=false]');assert.equal(await read('.db-reading strong'),'2.48GB');
  await tap('close','cfg:server','cfg:disconnect');await p.keyboard.press('Escape');
  assert(await el('.d-server').isVisible());
  await tap('cfg:disconnect','cfg:forgetServer');await visible('.onboarding');
  assert.equal(await el('#url').inputValue(),'');assert(!await el('.tabs').count());
  await tap('cfg:example');await submit();await visible('.hero');
  await tap('scenario','mode:setup');await visible('.onboarding');
  await tap('scenario','mode:empty');assert.match(await read('.blank'),/暂无车辆数据/);
  console.log('✓ Database bytes, permissions, unavailable data, timeout, refresh, reconnect, removal and empty-vs-unconfigured state');

  await tap('scenario','mode:setup','device:watch','watchSize');
  await clean('small watch pairing');await p.keyboard.press('ArrowDown');
  assert(await el('.watch-setup').isVisible());assert.equal(await el('.watch-dots').count(),0);
  await tap('cfg:pair');assert.match(await read('.welcome-copy'),/AppleWatch/);
  await tap('cfg:example');await submit();await visible('.watch-model');
  await tap('vehicle','cfg:watchInfo');await clean('small watch settings');
  assert.match(await read('.watch-info'),/已连接.*未配置.*2.48GB/);
  await tap('close');assert(await el('.watch-garage').isVisible());
  await tap('cfg:watchInfo','cfg:manage','cfg:amapKey','cfg:mapExample');
  await submit();await absent('.dialog');await tap('device:watch','watchSize','vehicle','cfg:watchInfo');
  assert.match(await read('.watch-info'),/高德Key已配置/);
  await clean('large watch settings');await noSecrets();
  console.log('✓ 40 and 46 mm watch pairing, iPhone handoff, simulated sync and read-only storage glance');

  const sizes=[['ios',320,568],['ios',320,620],['android',334,676],['ios',375,667],['ios',390,844],['ios',402,874],['android',360,740],['android',360,780],
    ['android',412,892],['android',1152,800],['mac',780,640],['mac',1366,868],['ipad',820,1180],['ipad',1180,820]];
  for(const [os,w,h] of sizes){
    const context=os+'/'+w+'x'+h;
    const options='solo&poster'+(w>=900&&os==='android'?'&tablet':'')+(w%4===0?'&theme=light&large':'');
    await open(os,w,h,options+'&state=setup');
    await clean(context+'/setup');
    await tap('cfg:example');await submit();await visible('.hero');await tap('nav:settings');
    await clean(context+'/settings');
    await tap('cfg:amapKey','cfg:mapExample');await clean(context+'/map');
    await tap('close','cfg:database');await clean(context+'/db');
    await tap('close','cfg:server');await clean(context+'/server');
  }
  await p.reload();await visible('#url');assert.equal(await el('#url').inputValue(),'');
  await noSecrets();assert.deepEqual(errors,[]);
  console.log('✓ Server, map, database, larger text and onboarding at',sizes.length,'sizes, no remote requests');
}
async function touchForms(b){
  const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true,locale:'zh-CN'});
  const errors=[];p.setDefaultTimeout(4800);
  p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^http/.test(r.url())) errors.push(r.url())});
  const input=id=>p.locator('#'+id);
  const tap=async(...actions)=>{for (const v of actions)await p.locator('button[data-action="'+v+'"]').first().tap()};
  const test=async (id,value)=>{
    let field=input(id);
    await field.tap();await field.fill(value);
    const reference=await field.elementHandle();
    for(const h of [438,390,844]){
      await p.setViewportSize({width:390,height:h});
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const res=await reference.evaluate(el=>{
        const {top,bottom}=el.getBoundingClientRect();
        const scroll=el.closest('.scroll').getBoundingClientRect();
        return {value:el.value,same:el===document.activeElement,visible:top>=scroll.top-1&&bottom<=scroll.bottom+1};
      });
      assert.deepEqual(res,{value,same:true,visible:true},h+' '+id+' '+JSON.stringify(res));
    }
  };
  await p.goto(index+'?platform=ios&state=setup');
  await test('url','https://demo.example.org:8443');
  await test('serverKey','fake-session-key');
  await p.locator('#cfgSubmit').tap();await p.waitForSelector('.hero');
  await tap('nav:settings','cfg:amapKey');await test('mapKey','sample-map-key');
  await p.locator('#cfgSubmit').tap();await p.waitForSelector('.d-amap',{state:'hidden'});
  await tap('cfg:database');await p.locator('#cfgSubmit').tap();await p.waitForSelector('.cfg-form[aria-busy=false]');
  await tap('close','cfg:server','cfg:disconnect','cfg:forgetServer');
  await p.waitForSelector('#url');await tap('device:ipad','cfg:example');
  await input('serverKey').fill('fake-rotate-key');await tap('rotate');
  assert.equal(await input('serverKey').inputValue(),'fake-rotate-key');
  await tap('device:android');assert.equal(await input('serverKey').inputValue(),'');
  await test('url','http://localhost:8080');
  assert.deepEqual(errors,[]);
  console.log('✓ Touch input stays focused and visible during viewport changes, plus iPad rotation');
}
(async()=>{
  const browser=await playwright[engine].launch({headless:true,...(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{})});
  try{await verify(browser);await touchForms(browser);console.log('PASS ·',engine)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
