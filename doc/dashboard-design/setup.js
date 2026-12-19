/* Offline connection rehearsal. No fetch, SDK, browser storage or form submission.
   A saved key is represented by a Boolean only. Values typed into key fields stay out of markup and URLs. */
'use strict';
function setupViews({S,icon,act,ib,logo,statusBar,isWatch,isMac,dim,go,handle,close,render,announce}){
  const demoURL='https://cyberui.example.com';
  const defaultConnection=empty=>({url:empty?'':demoURL,hasKey:false,amap:false,provider:'openstreet'});
  const titles={server:'服务器连接',amap:'地图服务',database:'数据库大小',disconnect:'移除服务器',removeKey:'移除高德密钥'};
  const first=()=>S.mode==='setup';
  const field=id=>document.getElementById(id);
  const focus=id=>field(id)?.focus({preventScroll:true});
  const hint=(name,text)=>`<small class="cfg-hint" id="${name}Hint">${text}</small>`;
  const text=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  let saved=defaultConnection(first()),returnToWatch=false;
  const initialDB=()=>({state:'ready',time:'18:39'});
  let db=initialDB();
  let pending=null,draft=null;
  const bytes=2480000000;
  const gigabytes=(bytes/1e9).toFixed(2);
  const size=gigabytes+' GB';
  const disabled=()=>pending?'disabled':'';
  const busy=()=>Boolean(pending);
  const keyInput=id=>`<div class="cfg-input">
    ${icon('lock-keyhole',17)}<input id="${id}" type="password" autocomplete="new-password" autocapitalize="none" spellcheck="false" autocorrect="off" enterkeyhint="done"
      aria-describedby="${id}Hint ${id}Error" placeholder="${id==='serverKey'?'输入服务器密钥':'输入 Web 端 Key'}" ${disabled()}>
    ${act('cfg:reveal','显示','cfg-inline','显示密钥',disabled()+' aria-pressed="false"')}</div>${errorSlot(id)}`;
  function errorSlot(name){return `<span id="${name}Error" class="cfg-error" role="alert"></span>`}
  function reset(){
    clearTimeout(pending);
    for(const id of ['serverKey','mapKey'])if(field(id))field(id).value='';
    pending=null; draft=null;
  }
  function start(kind){
    reset();
    draft={kind,url:first()?'':saved.url,serverKey:'',mapKey:'',requiredAt:'',reuse:!first()&&saved.hasKey,
      reuseMap:saved.amap,provider:saved.provider,outcome:'ok',error:null};
  }
  function scenario(next){
    reset();returnToWatch=false;
    if(next==='setup'||first())saved=defaultConnection(next==='setup');
    db=initialDB();
    if(next==='setup')S.page='home';
  }
  function deviceChanged(){
    reset();returnToWatch=false;
  }
  function demoControl(kind){
    const choices={
      server:[['ok','连接成功'],['offline','连接超时'],['auth','鉴权失败']],
      amap:[['ok','验证通过'],['denied','验证失败']],
      database:[['ok','读取成功'],['denied','无权限'],['missing','未提供大小'],['timeout','请求超时']]
    }[kind];
    return `<div class="cfg-demo"><span>${kind==='database'?'示例数据':'离线演示，请勿输入真实密钥'}</span>
      <label>模拟<select id="outcome" aria-label="模拟结果" ${disabled()}>${choices.map(([key,value])=>`<option value="${key}" ${draft.outcome===key?'selected':''}>${value}</option>`).join('')}</select>${icon('chevron-down',13)}</label></div>`;
  }
  function submitLabel(){
    if(draft.kind==='amap')return draft.provider==='openstreet'?'保存地图设置':draft.reuseMap?'使用高德地图':'验证并启用';
    if(draft.kind==='database')return dim()?'重新连接并获取':db.state!=='ready'?'重新获取':'刷新大小';
    return first()?'测试并连接':'测试并保存';
  }
  function submit(){
    const loading={server:'正在连接…',amap:'正在验证…',database:'正在读取…'}[draft.kind];
    return `<button type="submit" id="cfgSubmit" class="action primary cfg-primary" ${disabled()}>
        ${pending?icon('refresh-cw',17)+loading:submitLabel()}</button>`;
  }
  const form=(kind,body)=>`<form class="cfg-form" data-form="${kind}" autocomplete="off" method="dialog" novalidate aria-busy="${busy()}">${body}</form>`;
  function server(){
    const retained=draft.reuse&&normalize(draft.url)===saved.url;
    return form('server',`<div class="cfg-field">
        <div class="between"><label for="url">服务器地址</label>${act('cfg:example','填入示例','cfg-inline','填入示例地址',disabled())}</div>
        <div class="cfg-input">${icon('link-2',19)}<input id="url" type="url" required inputmode="url" placeholder="https://your-server:8080" spellcheck="false" autocorrect="off" autocapitalize="none" autocomplete="off" enterkeyhint="go" aria-describedby="urlHint urlError" ${disabled()}></div>
        ${errorSlot('url')}${hint('url','填写 CyberUI 后端地址，无需加 /api/v1。')}
      </div>
      <div class="cfg-field">
        <div class="cfg-label"><label for="serverKey">服务器 API Key</label><small id="keyRequirement">选填</small></div>
        <div id="retainServer" class="cfg-saved" ${retained?'':'hidden'}>${icon('lock-keyhole',17)}<span class="flex">已保存密钥</span>
          ${act('cfg:editServerKey','更换','cfg-inline','',disabled())}${act('cfg:clearServerKey','移除','cfg-inline danger','',disabled())}</div>
        <div id="newServerKey" ${retained?'hidden':''}>${keyInput('serverKey')}</div>
        ${hint('serverKey','仅在服务器开启身份验证时填写。')}
      </div>
      ${submit()}
      ${first()?'':act('cfg:disconnect','移除服务器','cfg-remove','',disabled())}
      ${demoControl('server')}`);
  }
  function welcome(){
    if(isWatch())return `<div class="watch-ui watch-setup"><div class="watch-pair">${icon('smartphone',28)}</div>
      <h2>尚未连接</h2><p>在 iPhone 上填写<br>服务器地址后同步</p>
      ${act('cfg:pair','前往 iPhone','watch-link','在 iPhone 上设置服务器')}</div>`;
    if(!draft)start('server');
    return `<div class="stage-app onboarding">${statusBar()}
      ${isMac()?'<span class="lights"><i></i><i></i><i></i></span>':''}
      <main class="main scroll"><div class="setup-grid">
        <div class="welcome-brand brand"><span class="brand-mark">${logo}</span><b>CyberUI</b></div>
        <div class="welcome-vehicle" data-vehicle tabindex="0" role="group" aria-label="示例车辆，横拖或使用左右键旋转">${Vehicle.poster()}</div>
        <div class="welcome-copy"><h1>连接服务器</h1><p>${returnToWatch?'连接成功后，将自动同步到 Apple Watch。':'连接后即可查看车况、行程和充电记录。'}</p></div>
        <div class="setup-fields">${server()}</div>
      </div></main>
      ${!isMac()&&window.cyberNative!=='ios'?'<div class="home-indicator"></div>':''}
    </div>`;
  }
  function status(){
    return dim()?'连接中断':S.mode==='loading'?'连接中':'已连接';
  }
  function sizeStatus(){
    if(dim())return '连接中断';
    if(S.mode==='loading')return '读取中…';
    return {ready:size,denied:'无权限',missing:'未提供',timeout:'读取失败'}[db.state];
  }
  function settings(){
    const row=(kind,glyph,title,value,extra='',tone='')=>act('cfg:'+kind,`<span class="row cfg-caption">${icon(glyph,19)}<span>${title}</span></span>
      <span class="cfg-value ${tone}">${value}</span>${icon('chevron-right',16)}`,'pref-row cfg-row',extra+'，'+value);
    return `<section class="panel cfg-panel">
        <div class="between"><h2>服务器</h2><span class="cfg-status ${dim()?'warn':'mint'}"><i class="dot"></i>${status()}</span></div>
        ${row('server','server','服务器地址',text(saved.url),'编辑服务器地址')}
        ${row('serverKey','lock-keyhole','服务器 API Key',saved.hasKey?'已配置':'未设置','编辑服务器密钥')}
      </section>
      <section class="panel cfg-panel"><h2>地图服务</h2>
        ${row('amap','map','地图来源',saved.provider==='amap'?'高德地图':'OpenStreetMap','选择地图来源')}
        ${row('amapKey','map-pin','高德地图 API Key',saved.amap?'已配置':'未配置','配置高德地图密钥',saved.amap?'':'cfg-link')}
      </section>
      <section class="panel cfg-panel"><div class="between"><h2>数据存储</h2><small>服务端 · 示例</small></div>
        ${row('database','database','数据库大小',sizeStatus(),'查看数据库大小',sizeStatus()===size?'cfg-bytes':'cfg-bytes warn')}
      </section>`;
  }
  const mapNote=using=>using?'中国大陆以外的地区使用 OpenStreetMap。':'OpenStreetMap 无需密钥，填写 Key 可切换至高德。';
  function mapSettings(){
    const using=draft.provider==='amap';
    return form('amap',`<div class="cfg-sources" role="group" aria-label="地图来源">
        ${[['openstreet','OpenStreetMap','map'],['amap','高德地图','map-pin']].map(([id,title,glyph])=>act('cfg:'+(id==='amap'?'amapSource':id),icon(glyph,19)+title+(draft.provider===id?icon('circle-check',18):icon('circle',18)),'cfg-source','','aria-pressed="'+(draft.provider===id)+'" '+disabled())).join('')}
      </div>
      <div class="cfg-field">
        <div class="between"><label for="mapKey">高德地图 API Key</label>
          ${draft.reuseMap?'':act('cfg:mapExample','填入示例','cfg-inline','填入示例密钥',disabled())}</div>
        ${draft.reuseMap?`<div class="cfg-saved">${icon('shield-check',18)}<span class="flex">已配置</span>${act('cfg:editMapKey','更换','cfg-inline','',disabled())}</div>`:keyInput('mapKey')}
        ${hint('mapKey','在高德开放平台创建 Web 端（JS API）类型的 Key。')}
      </div>
      <div class="cfg-note">${icon('info',16)}<span>${mapNote(using)}</span></div>
      ${submit()}
      ${saved.amap?act('cfg:removeKey','移除高德密钥','cfg-remove','',disabled()):''}
      ${demoControl('amap')}`);
  }
  function database(){
    const reason=dim()?'offline':S.mode==='loading'?'loading':db.state;
    const ready=reason==='ready'&&!pending;
    const message={
      ready:'服务端数据库文件总大小，含数据表和索引，不含本机缓存。',denied:'当前账号没有查看权限，请联系管理员。',
      missing:'当前版本的服务器没有提供数据库大小。',timeout:'读取超时，请检查网络后重试。',
      offline:'服务器连接中断，请恢复连接后重试。',loading:'正在连接服务器，暂时无法读取大小。'
    }[reason];
    return form('database',`<div class="db-reading">
        <div class="row">${icon('database',19)}TeslaMate · PostgreSQL</div>
        <strong class="num" role="status">${ready?gigabytes+' <span class="unit">GB</span>':pending?'读取中…':'—'}</strong>
        <small>${ready?bytes.toLocaleString('en-US')+' 字节':pending?'':sizeStatus()}</small>
      </div>
      <div class="cfg-note">${icon(ready||pending?'info':'circle-alert',16)}<span>${pending?'正在获取服务端占用…':message}</span></div>
      <div class="cfg-detail">
        <div class="kv"><span>服务器</span><b>${text(saved.url)}</b></div>
        <div class="kv"><span>更新时间</span><b>${ready?'今天 '+db.time:'—'}</b></div>
      </div>
      ${submit()}${demoControl('database')}`);
  }
  function confirm(key){
    const map=key==='removeKey';
    return `<div class="cfg-confirm"><p>${map?'移除后将使用 OpenStreetMap。再次启用高德地图时需要重新填写 Key。':'将清除本次预览的服务器地址和服务器密钥，返回首次连接页面。不会删除 TeslaMate 数据。'}</p>
      ${act(map?'cfg:forgetKey':'cfg:forgetServer','确认移除','action cfg-primary cfg-danger')}
      ${act('cfg:cancel','取消','action cfg-primary')}</div>`;
  }
  function watchInfo(){
    return `<div class="watch-extra watch-info">
      <div class="watch-extra-title">${ib('close','chevron-left','返回',18)}<b>连接与存储</b></div>
      <div class="watch-meta"><div>服务器<b>${status()}</b></div><div>高德 Key<b>${saved.amap?'已配置':'未配置'}</b></div><div>数据库<b class="${sizeStatus()===size?'':'warn'}">${sizeStatus()}</b></div></div>
      ${act('cfg:manage','iPhone 上管理','watch-link','前往 iPhone 设置')}</div>`;
  }

  function normalize(raw){
    const address=raw.trim();
    if(!/^https?:\/\/[^/]/i.test(address)||/[\s\\?#<>]/.test(address))return '';
    try{
      const url=new URL(address);
      if(url.username||url.password||!url.hostname||url.port==='0')return '';
      return url.origin+url.pathname.replace(/\/+$/,'').replace(/\/api\/v1$/i,'');
    }catch{return ''}
  }
  function resetError(){
    if(!draft?.error)return;
    const id=draft.error.id;
    field(id)?.removeAttribute('aria-invalid');
    if(field(id+'Error'))field(id+'Error').textContent='';
    draft.error=null;
  }
  function error(id,message,move=true){
    draft.error={id,message};
    const input=field(id);
    if(!input)return;
    input.setAttribute('aria-invalid','true');
    field(id+'Error').textContent=message;
    if(move){input.focus({preventScroll:true});input.closest('.cfg-field').scrollIntoView({block:'nearest'})}
  }
  function keyRequirement(){
    const required=Boolean(draft.requiredAt&&normalize(draft.url)===draft.requiredAt);
    field('serverKey').required=required;
    field('keyRequirement').textContent=required?'必填':'选填';
  }
  function hydrate(){
    if(!draft)return;
    for(const id of ['url','serverKey','mapKey'])if(field(id))field(id).value=draft[id];
    if(field('serverKey'))keyRequirement();
    if(field('mapKey'))field('mapKey').required=draft.provider==='amap';
    if(draft.error)error(draft.error.id,draft.error.message,false);
  }
  function updateMapSource(){
    const use=draft.provider==='amap';
    for(const item of document.querySelectorAll('.cfg-source')){
      const selected=item.dataset.action===(use?'cfg:amapSource':'cfg:openstreet');
      item.setAttribute('aria-pressed',String(selected));
      item.lastElementChild.outerHTML=icon(selected?'circle-check':'circle',18);
    }
    if(field('mapKey'))field('mapKey').required=use;
    field('cfgSubmit').textContent=submitLabel();
    const description=document.querySelector('.cfg-note span');
    if(description)description.textContent=mapNote(use);
  }
  function change(input){
    if(!draft||pending)return;
    const {id,value}=input;
    if(id==='outcome'){draft.outcome=value;resetError();return}
    if(!['url','serverKey','mapKey'].includes(id))return;
    if(draft[id]!==value)resetError();
    draft[id]=value;
    if(id==='url'){
      keyRequirement();
      const retained=draft.reuse&&normalize(value)===saved.url;
      field('retainServer').hidden=!retained;
      field('newServerKey').hidden=retained;
      if(retained){field('serverKey').value='';draft.serverKey=''}
    }
    if(id==='mapKey'&&value.trim()&&draft.provider!=='amap'){
      draft.provider='amap';
      updateMapSource();
    }
  }
  document.addEventListener('input',event=>change(event.target));
  document.addEventListener('change',event=>{if(event.target.id==='outcome')change(event.target)});
  document.addEventListener('submit',event=>{
    const form=event.target;
    if(!form.matches('.cfg-form'))return;
    event.preventDefault();
    if(!draft||pending)return;
    // Read the final fields for autofill and keyboard submission too.
    form.querySelectorAll('input').forEach(input=>{
      if(input.value!==draft[input.id])change(input);
    });
    validate();
  });
  function defer(done){
    pending=setTimeout(()=>{
      pending=null;
      done();
    },650);
    render(true);
  }
  function finish(message){
    close(true);
    render(true);
    announce(message);
  }
  function reject(id,message){
    render(true);
    error(id,message);
  }
  function validate(){
    resetError();
    if(draft.kind==='database'){
      defer(()=>{
        db.state=draft.outcome==='ok'?'ready':draft.outcome;
        if(db.state==='ready'){
          db.time='18:40';
          if(dim()||S.mode==='loading')S.mode='charging';
        }
        render(true);focus('cfgSubmit');
        if(db.state==='ready')announce('已更新示例大小');
      });
      return;
    }
    if(draft.kind==='amap'){
      if(draft.provider==='openstreet'){
        saved.provider='openstreet';finish('已使用 OpenStreetMap');return;
      }
      if(!draft.reuseMap&&!draft.mapKey.trim())return error('mapKey','请填写高德地图 API Key，或选择 OpenStreetMap。');
      if(/\s/.test(draft.mapKey.trim()))return error('mapKey','密钥中不能有空格。');
      defer(()=>{
        if(draft.outcome==='denied'){
          draft.reuseMap=false;
          reject('mapKey','验证失败，请检查 Key 类型和可用范围。');
          return;
        }
        saved.provider='amap';saved.amap=true;
        finish('已启用高德地图 · 模拟');
      });
      return;
    }
    if(!draft.url.trim())return error('url','请填写服务器地址。');
    const url=normalize(draft.url);
    if(!url)return error('url','请填写以 http:// 或 https:// 开头的地址，不含账号或链接参数。');
    const reuse=draft.reuse&&url===saved.url;
    const hasKey=reuse||Boolean(draft.serverKey.trim());
    if(!hasKey&&draft.requiredAt===url)return error('serverKey','服务器要求身份验证，请填写服务器 API Key。');
    defer(()=>{
      if(draft.outcome==='offline'){
        reject('url','连接超时，请检查地址、端口和网络后重试。');return;
      }
      if(draft.outcome==='auth'){
        draft.requiredAt=url;draft.reuse=false;
        reject('serverKey',hasKey?'服务器密钥无效，请检查后重试。':'服务器要求身份验证，请填写服务器 API Key。');
        return;
      }
      const entering=first(),paired=returnToWatch;
      if(saved.url!==url||entering||dim()||S.mode==='loading'){
        db=initialDB();S.mode='charging';
        S.range=[9,15];S.sel=null;
      }
      saved.url=url;saved.hasKey=hasKey;
      if(entering){
        reset();go('home');returnToWatch=false;
        if(paired)handle('device:watch');
        else render();
        announce(paired?'已同步':'已连接示例服务器');
      }else finish('连接正常，已保存');
    });
  }
  function open(key,target){
    if(key==='watchInfo'){S.returnTo='vehicle'}
    else start(key);
    if(target==='mapKey')draft.provider='amap';
    S.modal=key;
    render(true);
    if(target&&field(target)?.getClientRects().length)focus(target);
  }
  function action(name,el){
    if(name==='pair'||name==='manage'){
      handle('device:ios');
      if(name==='manage')handle('nav:settings');
      else {returnToWatch=true;render()}
      return;
    }
    if(name==='amapKey'){open('amap','mapKey');return}
    if(name==='serverKey'){open('server','serverKey');return}
    if(['server','amap','database','watchInfo'].includes(name)){
      open(name);return;
    }
    if(!draft||pending)return;
    switch(name){
      case 'example':
        field('url').value=demoURL;change(field('url'));focus('url');return;
      case 'mapExample':
        field('mapKey').value='sample-map-key';change(field('mapKey'));focus('mapKey');return;
      case 'reveal':{
        const input=el.parentElement.querySelector('input');
        const visible=input.type==='password';
        input.type=visible?'text':'password';
        el.textContent=visible?'隐藏':'显示';
        el.title=el.textContent+'密钥';el.setAttribute('aria-label',el.title);
        el.setAttribute('aria-pressed',String(visible));return;
      }
      case 'editServerKey': case 'clearServerKey':
        draft.reuse=false;draft.serverKey='';render(true);
        if(name==='editServerKey')focus('serverKey');
        else {focus('cfgSubmit');announce('保存后移除服务器密钥')}
        return;
      case 'editMapKey':
        draft.reuseMap=false;draft.provider='amap';render(true);focus('mapKey');return;
      case 'openstreet':case 'amapSource':
        resetError();draft.provider=name==='amapSource'?'amap':'openstreet';updateMapSource();return;
      case 'disconnect':case 'removeKey':
        S.modal=name;render(true);return;
      case 'cancel':
        S.modal=draft.kind;render(true);return;
      case 'forgetKey':
        saved.amap=false;saved.provider='openstreet';finish('已移除密钥，使用 OpenStreetMap');return;
      case 'forgetServer':
        saved.url='';saved.hasKey=false;db=initialDB();
        reset();go('home');S.mode='setup';S.refresh=false;render();return;
    }
  }
  function content(key){
    switch(key){
      case 'server':return server();
      case 'amap':return mapSettings();
      case 'database':return database();
      case 'disconnect':case 'removeKey':return confirm(key);
      default:return '';
    }
  }
  return {first,titles,welcome,settings,watchInfo,content,scenario,deviceChanged,action,hydrate,reset,
    usesAmap:()=>saved.provider==='amap'};
}
