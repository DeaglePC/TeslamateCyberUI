/* Five-platform browser prototype. No network, persistent storage, SDKs or live control.
   User-selected Status board. List & detail for records. Touch platforms use their own
   navigation bars, watchOS uses vertically paginated glances. All values from Sample. */
(() => {
'use strict';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const root=document.documentElement, body=document.body;
const {hm,names,now}=Sample;
const query=new URLSearchParams(location.search);
const devices={mac:['macOS','monitor'],android:['Android','smartphone'],ios:['iOS','smartphone'],ipad:['iPadOS','tablet'],watch:['Apple Watch','watch']};
const pages={home:['车况','car-front'],drive:['驾驶','route'],charge:['充电','zap'],settings:['设置','settings']};
const scenarios={
  setup:['首次连接','server'],
  charging:['充电中','battery-charging'],parked:['已停车','circle-parking'],low:['低电量','battery-low'],noEta:['无预计时间','clock'],
  stale:['连接中断','wifi-off'],loading:['加载中','refresh-cw'],error:['连接错误','cloud-off'],empty:['暂无数据','database'],tiny:['单条行程','list']
};
const auto=()=>window.cyberNative?'ios':/Android/i.test(navigator.userAgent)?'android':innerWidth<680?'ios':innerWidth<1060?'ipad':'mac';
const opt=(v,set,fallback)=>Object.hasOwn(set,v)?v:fallback;
const S={
  platform:opt(location.hash.slice(1)||query.get('platform'),devices,auto()),
  page:opt(query.get('page'),pages,'home'), mode:opt(query.get('state'),scenarios,window.cyberNative?'setup':'charging'),
  theme:query.get('theme')==='light'?'light':'dark',solo:query.has('solo')||window.cyberNative==='ios',edge:false,
  portrait:query.get('orientation')==='portrait',small:query.has('small'),tablet:query.has('tablet'),unit:'km',fold:false,
  span:7,range:[9,15],tab:'list',sel:null,detail:false,modal:'',returnTo:'',custom:[],zoom:1,
  stat:'default',chart:'default', mapSource:'', back:null, refresh:false, large:query.has('large'),
};
if(S.platform==='watch'&&S.page==='settings')S.page='home';
const icon=(name,n=18)=>`<svg class="icon" data-glyph="${name}" aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24">${GLYPHS[name]||GLYPHS.info}</svg>`;
const act=(action,content,cl='',label='',attrs='')=>`<button type="button" data-action="${action}" class="${cl}" ${label?'aria-label="'+label+'" title="'+label+'"':''} ${attrs}>${content}</button>`;
const ib=(action,ic,label,n=18,cl='')=>act(action,icon(ic,n),'icon-btn '+cl,label);
const pressed=v=>'aria-pressed="'+!!v+'"';
const toggle=(prefix,choices,selected,label='切换显示')=>`<div class="seg" role="group" aria-label="${label}">${choices.map(([key,str])=>act(prefix+':'+key,str,'','',pressed(String(key)===String(selected)))).join('')}</div>`;
const logo=`<svg aria-hidden="true" width="29" height="29" viewBox="0 0 32 32"><path fill="currentColor" d="M6 7.4Q7.9 4 12.7 4H30l-3.9 6H13.2q-1.6 0-2.4 1.5l-4.6 8.1Q5.1 22 8 22h14.6L19 28H6.2C.9 28-1 24 1.6 18.9z"/><path fill="currentColor" opacity=".58" d="M14.9 13H31l-3.4 5.4H11.7z"/></svg>`;
const metric=(val,unit,cl='')=>`<span class="num ${cl}">${val}${unit?' <span class="unit">'+unit+'</span>':''}</span>`;
const f=(v,n=1)=>v==null?'—':v.toLocaleString('en-US',{minimumFractionDigits:n,maximumFractionDigits:n});
const miles=()=>S.unit==='mi';
const distance=v=>v==null?null:v*(miles()?.621371192:1);
const wh=v=>v==null?null:Math.round(v*(miles()?1.609344:1));
const length=v=>f(distance(v));
const shortKm=v=>f(distance(v),0);
const brief=t=>t<60?t+' 分':Math.floor(t/60)+(t%60?'时'+t%60+'分':' 小时');
const today=d=>d===15?'今天':d===14?'昨天':'12 月 '+d+' 日';
const dayLabel=t=>today(Sample.date(t))+' '+hm(t);
const formatDate=t=>'12/'+Sample.date(t)+' '+hm(t);
const isWatch=()=>S.platform==='watch';
const isPad=()=>S.platform==='ipad';
const isMac=()=>S.platform==='mac';
const isAndroid=()=>S.platform==='android';
const isPhone=()=>!isWatch()&&!isPad()&&!isMac()&&!(isAndroid()&&S.tablet);
const isWide=()=> !isWatch()&&$('#screen').clientWidth>=750;
const includes=e=>e.day>=S.range[0]&&e.day<=S.range[1];
const fullWidth=()=>S.solo||(isPhone()&&$('#stage').clientWidth<=560?!S.edge:S.edge);
const rangeName=()=>S.range[0]===S.range[1]?today(S.range[0]):S.range[1]===15?'近 '+(16-S.range[0])+' 天':'12/'+S.range[0]+' – 12/'+S.range[1];
let D=Sample.make(S.mode);
const list=kind=>D.events.filter(e=>e.type===kind&&includes(e)).reverse();
const app=$('#app'), layer=$('#layer'), frame=$('#shell'), screenEl=$('#screen'), tools=$('#tools');
let focusFrom=null,noticeTimer,syncTimer,lastLayout='', pointerY=0;
const dim=()=>S.mode==='stale'||S.mode==='error';
const setup=setupViews({S,icon,act,ib,logo,statusBar,isWatch,isMac,dim,go,handle,close,render,announce});
const deviceTime=()=>S.mode==='stale'?'19:10':'18:40';
function previewBar(){
  if(S.solo){tools.innerHTML='';return}
  tools.innerHTML=`<div class="studio"><span class="brand-mark">${logo}</span><b>CyberUI</b><small>设计预览</small></div>
    <nav class="platforms" aria-label="预览设备">${Object.entries(devices).map(([id,[name,ic]])=>act('device:'+id,icon(ic,16)+name,'',name,pressed(S.platform===id))).join('')}</nav>
    <div class="row preview-actions">
    ${act('scenario','示例 · '+scenarios[S.mode][0]+icon('chevron-down',13),'pill','切换示例数据','aria-haspopup="dialog"')}
    ${isPad()?ib('rotate','rotate-cw','切换横竖屏',16):''}
    ${isAndroid()?ib('androidSize',S.tablet?'smartphone':'tablet',S.tablet?'切换到手机':'切换到大屏',17):''}
    ${isWatch()?act('watchSize',S.small?'40 mm':'46 mm','pill','切换手表尺寸'):ib('theme',S.theme==='dark'?'sun':'moon',S.theme==='dark'?'浅色模式':'深色模式',17)}
    ${isMac()?'':ib('edge',fullWidth()?'shrink':'expand',fullWidth()?'设备外框':'放大预览',17)}
    </div>`;
}
function resize(){
  const stage=$('#stage'),fit=$('#fit');
  let w=stage.clientWidth,h=stage.clientHeight;
  const p=S.platform;
  const mobileMatch=isPhone()&&w<=560;
  const edge=fullWidth();
  body.classList.toggle('edge',edge);
  const [width,height]={
    mac:[Math.max(1024,w-36),Math.max(700,h-34)],
    ios:[402,874], android:S.tablet?[1152,800]:[412,892],ipad:S.portrait?[820,1180]:[1180,820],
    watch:S.small?[162,197]:[208,248]
  }[p];
  let W=width,H=height;
  const bezel=edge?0:parseInt(getComputedStyle(body).getPropertyValue('--bezel'))||0;
  if(edge&&!isWatch()){
    W=isPhone()&&!mobileMatch&&!S.solo?Math.min(w,540):w;
    H=h;
  }
  if(S.solo){W=w;H=h}
  const outerW=W+2*bezel,outerH=H+2*bezel;
  const watchPreview=isWatch()&&!S.solo;
  const gap=watchPreview?88:isMac()||edge?0:26;
  const band=watchPreview&&!edge?1.36:1;
  const ratio=Math.max(.04,Math.min((w-(isMac()||edge?0:24))/outerW,(h-gap)/(outerH*band),watchPreview?(edge?2.45:1.58):1));
  frame.style.width=outerW+'px';frame.style.height=outerH+'px';
  fit.style.width=outerW*ratio+'px';fit.style.height=outerH*ratio+'px';
  frame.style.transform='scale('+ratio+')';
  screenEl.style.width=W+'px';screenEl.style.height=H+'px';
  screenEl.classList.toggle('narrow',W<750);
  screenEl.classList.toggle('apple-tablet',(S.platform==='ios'||isPad())&&W>=750);
  screenEl.classList.toggle('compact',W<375);
  screenEl.classList.toggle('smallwatch',isWatch()&&W<187);
  screenEl.classList.toggle('tinywatch',isWatch()&&H<207);
  screenEl.classList.toggle('large',S.large);
  return [W,H].join('x');
}
function appearance(){
  body.dataset.platform=S.platform;
  body.classList.toggle('android-tablet',isAndroid()&&S.tablet);
  body.classList.toggle('solo',S.solo);
  const theme=isWatch()?'dark':S.theme;
  root.dataset.theme=theme;
  screenEl.dataset.os=S.platform;
  document.querySelector('meta[name="theme-color"]').content=getComputedStyle(root).getPropertyValue('--page').trim();
}
function sceneMenu(){
  const dst=$('#outside');
  const rect=$('[data-action="scenario"]').getBoundingClientRect();
  dst.innerHTML=`<div class="viewer-cover" data-action="dismiss"></div><div role="dialog" aria-label="示例场景" class="popover" style="top:${rect.bottom+6}px;right:${Math.max(10,innerWidth-rect.right)}px"><strong>示例数据 · 12 月 15 日</strong>${Object.entries(scenarios).map(([v,[name,ic]],i)=>(i===1||i===5?'<hr>':'')+act('mode:'+v,icon(ic,17)+'<span class="flex">'+name+'</span>'+(v===S.mode?icon('check',16):''),'','',pressed(v===S.mode))).join('')}</div>`;
  dst.querySelector('[aria-pressed=true]').focus({preventScroll:true});
}
function statusBar(){
  if(isMac()||isWatch()||window.cyberNative==='ios'||S.solo&&query.has('bare'))return '';
  return `<div class="sysbar" aria-hidden="true"><strong>${deviceTime()}${isPad()?'　12月15日 周二':''}</strong>
    <span class="camera"></span><span class="row">${!isPad()?icon('signal',16):''}${icon('wifi',15)}<i class="sys-battery"></i></span></div>`;
}
function menuItems(){
  return Object.entries(pages).map(([key,[name,ic]])=>act('nav:'+key,`<i>${icon(ic,isMac()?18:22)}</i><span>${isMac()&&key==='home'?'车辆概览':isMac()&&['charge','drive'].includes(key)?name+'记录':name}</span>`,'nav-item',name,pressed(key===S.page))).join('')
}
function nav(){
  if(isMac()&&isWide())return `<aside class="sidebar ${S.fold?'fold':''}">
    <div class="side-top"><span class="lights" aria-hidden="true"><i></i><i></i><i></i></span>${ib('fold','panel-left',S.fold?'展开侧栏':'收起侧栏',17)}</div>
    <div class="brand"><span class="brand-mark">${logo}</span><b>CyberUI</b></div>
    <nav aria-label="主导航">${menuItems()}</nav>
    ${act('vehicle',`<div class="side-car">${Vehicle.poster()}</div><div class="stack"><b>Model 3</b><small>后轮驱动版</small></div>${icon('chevron-right',14)}`,'garage','车辆详情')}
  </aside>`;
  return `<nav class="tabs" aria-label="主导航">${menuItems()}</nav>`;
}
function topbar(){
  const page=S.page;
  const main=page==='home', records=page==='drive'||page==='charge';
  const title=main?(isWide()?'车辆概览':'Model 3'):pages[page][0]+(records?'记录':'');
  const back=records&&!isWide()&&S.detail;
  const filters=records&&!back?`${act('date',icon('calendar-days',16)+rangeName()+icon('chevron-down',14),'pill date-pill','选择日期范围')}`:'';
  const update=`<button type="button" data-action="sync" class="refresh row" title="刷新示例" aria-label="刷新示例"><small>${S.refresh?'正在更新':D.empty?'暂无更新':S.mode==='loading'?'正在加载':dim()?'刷新':'更新于 '+hm(now)}</small>${icon('refresh-cw',15)}</button>`;
  return `<header class="appbar between">
    <div class="row">${back?ib('back','chevron-left','返回列表',23):''}<h1>${back?pages[page][0]+'详情':title}</h1>${main&&!isWide()?ib('vehicle','info','车辆详情',18,'model-info'):''}</div>
    ${(isPad()||S.platform==='ios')&&isWide()?nav():''}
    <div class="row head-actions">${filters}${main?update:''}${isMac()&&isWide()&&main?ib('theme',S.theme==='dark'?'sun':'moon','切换外观',17,'surface'):''}</div>
  </header>`;
}

function statsStrip(values,cl=''){
  return `<dl class="facts ${cl}">${values.map(([label,val,unit,ic])=>`<div><dt>${ic?icon(ic,15):''}${label}</dt><dd>${metric(val,unit)}</dd></div>`).join('')}</dl>`;
}
function health(){
  const action=D.low?'lowInfo':D.charging?'current':'vehicle';
  const label=D.charging?'充电中':D.low?'电量偏低':'已停车';
  return act(action,icon(D.charging?'zap':D.low?'battery-low':'circle-parking',14)+label+icon('chevron-right',12),'tag status '+(D.charging?'charging':D.low?'attention':'idle'),label+'详情')
}
function meter(value,start=0,cl=''){
  if(cl==='capacity'){
    // A cell represents 4%. Preserve the precise value with a partially filled last cell.
    const cells=Array.from({length:25},(_,i)=>{
      const pct=Math.min(100,Math.max(0,(value-i*4)*25));
      return pct===100?'<i class="full"></i>':pct===0?'<i></i>':'<i style="--part:'+pct+'%"></i>';
    });
    return '<div class="capacity" aria-hidden="true">'+cells.join('')+'</div>';
  }
  return `<div class="meter ${cl}" aria-hidden="true"><i style="width:${Math.min(100,Math.max(value,start))}%"></i>${start?'<b style="width:'+Math.min(100,Math.min(start,value))+'%"></b>':''}</div>`;
}
function hero(){
  const info=D.charging?[
    ['充电功率',f(D.power),'kW','zap'],['已充入',f(D.charge.kwh),'kWh','battery-charging'],
    D.eta?['预计结束',D.eta,'','clock-3']:['已充时长',brief(D.charge.min),'','clock-3']
  ]:[
    ['总里程',shortKm(D.odometer),S.unit,'gauge'],['车内温度',D.cabin,'°C','thermometer'],['车外温度',D.outside,'°C','sun']
  ];
  return `<section class="panel hero ${D.low?'low':D.charging?'plugged':'parked'}" aria-label="车况">
    <div class="hero-main">
      <div class="hero-heading">${isWide()?act('vehicle','Model 3'+icon('info',16),'model','车辆详情'):''}${health()}${isWide()?'':'<span class="lock-note">'+icon('lock-keyhole',13)+' 已锁车</span>'}</div>
      <div class="hero-number">
        <div class="battery-main">${metric(D.soc,'%','soc')}${isWide()?'':'<i></i>'}<div class="remaining">${metric(shortKm(D.km),S.unit,'range')}<small>理想续航</small></div></div>
        ${meter(D.soc,0,'capacity')}
        ${isWide()?'<div class="lock-note">'+icon('lock-keyhole',13)+' 已锁车</div>':''}
      </div>
      ${act('vehicle',Vehicle.poster()+Vehicle.angleHint(),'vehicle-art','拖动旋转 Model 3，点按查看车辆详情','data-vehicle')}
    </div>
    <div class="hero-footer">${statsStrip(info,'hero-readings')}</div>
  </section>`;
}
const credits=()=>`<a class="map-credit" target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/copyright" title="OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors">© OpenStreetMap</a>`;
function locationPanel(){
  return `<section class="panel location">
      ${act('map:',Graphics.map()+`<span class="map-caption"><span class="map-label">${icon('map-pin',16)}${names[D.place]}</span><span>上海市 · 浦东新区</span></span><span class="grow-icon">${icon('expand',16)}</span>`,'map-button',names[D.place]+'，放大车辆位置')}
      ${credits()}
    </section>`;
}
function legend(){
  return `<div class="legend"><span><i class="trace-key"></i>电量</span><span><i class="drive-key"></i>行驶</span><span><i class="charge-key"></i>充电</span><span><i class="idle-key"></i>停放</span></div>`;
}
function trend(){
  // With only one trip, show the observed interval, leaving earlier hours unknown.
  if(D.events.length===1){
    const event=D.events[0],from=event.begin,to=now;
    const times=[from,event.end,Math.round((event.end+to)/2),to];
    const graph=Graphics.graph({kind:'soc',title:'电量与活动',points:Sample.history(D,1),unit:'%',max:100,from,to,
      labels:times.map(t=>[t,hm(t)]),label:formatDate,events:D.events});
    return `<section class="panel timeline"><div class="between section-heading"><h2>电量与活动</h2><small>今天 · 首次记录起</small></div>${graph}${legend()}</section>`;
  }
  const span=S.span,from=span===1?now-1440:0;
  const labels=span===1?[0,1,2,3,4].map(i=>[from+360*i,hm(from+360*i)]):Array.from({length:7},(_,i)=>[i===6?now:i*1440+(i?480:0),'12/'+(9+i)]);
  const graph=Graphics.graph({kind:'soc',title:'电量与活动',points:Sample.history(D,span),unit:'%',max:100,from,to:now,labels,label:formatDate,events:D.events});
  return `<section class="panel timeline"><div class="between section-heading"><h2>电量与活动</h2>${toggle('span',[[1,'24 小时'],[7,'7 天']],span,'电量历史时段')}</div>
    ${graph}${legend()}</section>`;
}
function summaryRow(e,selected=false,home=false){
  const drive=e.type==='drive';
  const title=drive?names[e.from]+' '+icon('arrow-right',13)+' '+names[e.to]:names[e.to]+(e.active?' <em>充电中</em>':'');
  const lead=drive?'route':'zap', primary=drive?length(e.km):f(e.kwh);
  const second=(drive?'':e.peak+' · ')+(home?today(e.day)+' ':'')+hm(e.begin)+' · '+brief(e.min);
  return act('entry:'+e.id,`<i class="act-icon ${e.type}">${icon(lead,17)}</i>
    <div class="flex act-body"><b>${title}</b><small>${second}</small></div>
    <div class="row-val">${metric(primary,drive?S.unit:'kWh')}<small>${e.before}% → ${e.after}%</small></div>
    ${icon('chevron-right',16)}`,'activity-row '+(selected?'selected':''),'','data-id="'+e.id+'" '+(selected?'aria-current="true"':''));
}
function recent(){
  // Large desktop windows have room for a full-height history alongside the map.
  const capacity=isMac()&&screenEl.clientWidth>=1800?Math.max(7,Math.floor((screenEl.clientHeight-185)/86)):4;
  const rows=D.events.slice().reverse();
  const single=rows.length===1&&rows[0].type==='drive';
  if(single)return `<section class="panel recent one-trip"><div class="section-heading between"><h2>最近行程</h2>
      ${act('entry:'+rows[0].id,'详情 '+icon('chevron-right',14),'text-action','查看行程详情')}</div>
      ${summaryRow(rows[0],false,true)}${tripMap(rows[0])}</section>`;
  return `<section class="panel recent"><div class="section-heading between"><h2>最近活动</h2>
      ${act('feed','全部 '+icon('chevron-right',14),'text-action','查看全部活动')}</div>
     <div class="activity-list">${rows.slice(0,capacity).map(e=>summaryRow(e,false,true)).join('')}</div>
     </section>`;
}
function home(){
  return `<div class="home-grid">
    ${hero()}${locationPanel()}${trend()}${recent()}
  </div>`;
}
function navMode(){
  return toggle('tab',[['list','记录'],['chart','统计']],S.tab,'记录和统计');
}
function stopRow(e){
  const drive=e.type==='drive';
  const points=drive?[[e.from,e.begin],[e.to,e.end]]:[[e.to,e.begin]];
  return `<div class="stops ${drive?'two':''}">${points.map(([place,t],i)=>`<div class="row"><i class="${i?'end':'start'}"></i><strong>${names[place]}</strong><span class="flex"></span><small>${hm(t)}${drive?'':' – '+(e.active?'现在':hm(e.end))}</small></div>`).join('')}</div>`;
}
function detailGraph(e){
  const drive=e.type==='drive';
  const active=S.chart==='other',duration=e.min;
  const n=drive?34:12;
  const unit=drive?(active?'%':S.unit+'/h'):active?'kW':'%';
  const labels=Array.from({length:5},(_,i)=>[Math.round(i*duration/4),hm(e.begin+Math.round(i*duration/4))]);
  const speed=[0,.13,.46,.36,.23,0,.15,.52,.69,.8,.69,.91,1,.96,.79,.77,.59,.87,.73,.64,.53,.34,.08,.2,.64,.53,.44,.31,.04,.35,.4,.65,.52,.14,0];
  const points=Array.from({length:n+1},(_,i)=>{
    const t=i/n,offset=duration*t;
    const percent=e.before+(e.after-e.before)*(e.peak==='DC'?t<=.6?t*1.3:.78+(t-.6)*.55:t);
    const v=drive?(active?percent:Math.round(distance(speed[i]*e.peak))):
      active?e.peak==='AC'?e.kwh*60/e.min:(e.kwh*60/e.min)*(t<.6?1.3:.55):percent;
    return [offset,Number(v.toFixed(1))];
  });
  // Integrate the illustrative speeds to keep the map cursor in sync on either tab.
  const cumulative=[0];
  if(drive)for(let i=1;i<=n;i++)cumulative.push(cumulative[i-1]+(speed[i]+speed[i-1])/2);
  const progress=drive?cumulative.map(d=>d/cumulative.at(-1)):null;
  const limit=unit==='%'?100:Math.max(8,Math.ceil(Math.max(...points.map(p=>p[1]))/20)*20);
  const title=drive?(active?'电量':'速度'):active?'功率':'电量';
  return `<section class="detail-chart">
     <div class="between"><h3>${title} <small>${unit}</small></h3>${toggle('line',drive?[['default','速度'],['other','电量']]:[['default','电量'],['other','功率']],S.chart,'详情图表')}</div>
     ${Graphics.graph({title,points,progress,unit,max:limit,from:0,to:duration,labels,label:v=>hm(e.begin+v),color:unit==='%'?'energy':drive?'drive':'charge'})}
     </section>`;
}
function tripMap(e){
  const route=e.from+'-'+e.to;
  return `<div class="detail-map">${act('map:'+route,Graphics.map({route})+'<span class="grow-icon">'+icon('expand',15)+'</span>','map-button','放大示例路线')}${credits()}</div>`;
}
function recordDetail(e){
  const drive=e.type==='drive';
  const vals=drive?[['里程',length(e.km),S.unit],['驾驶时长',brief(e.min),''],['平均能耗',wh(e.eff),'Wh/'+S.unit]]:
    [['已充入',f(e.kwh),'kWh'],['充电时长',brief(e.min),''],[e.active?'当前功率':'平均功率',f(e.active?D.power:e.kwh*60/e.min),'kW']];
  return `<div class="detail-content ${e.type}">
    <div class="between detail-kicker"><div class="row"><i class="act-icon ${e.type}">${icon(drive?'route':'zap',18)}</i><h2>12 月 ${e.day} 日 · ${Sample.days[e.day-9]}</h2></div>
      ${e.active?'<span class="tag charging">充电中</span>':drive?'':'<span class="tag idle">'+e.peak+(e.peak==='DC'?' 快充':' 交流')+'</span>'}</div>
    ${stopRow(e)}
    ${drive?tripMap(e):''}
    ${statsStrip(vals,'detail-values')}
    <div class="soc-delta">
      <div class="between"><span>${e.before}%</span><small>${drive?'消耗':'增加'} ${Math.abs(e.before-e.after)} 个百分点</small><span>${e.after}%</span></div>
      ${meter(e.after,e.before)}
    </div>
    ${drive?'':`<div class="charge-info between"><span>${e.active?'预计结束':'充电费用'}</span><b>${e.active?D.eta||'暂无估计':'¥ '+f(e.cost,2)}</b></div>`}
    ${detailGraph(e)}
    ${drive?'':`<div class="detail-map short">${act('map:',Graphics.map()+'<span class="grow-icon">'+icon('expand',15)+'</span>','map-button','放大充电位置')}${credits()}</div>`}
  </div>`;
}

function summaryData(kind,items){
  const v=Sample.summary(items),drive=kind==='drive';
  return [
    ['default',drive?'行驶里程':'充入电量',drive?length(v.km):f(v.kwh),drive?S.unit:'kWh','chart-no-axes-combined'],
    ['count',drive?'行程次数':'充电次数',v.count,'次',drive?'route':'zap'],
    ['min',drive?'驾驶时长':'充电时长',v.min,'分','timer'],
    drive?['eff','平均能耗',v.eff==null?'—':wh(v.eff),'Wh/'+S.unit,'gauge']:['cost','充电费用',v.cost==null?'—':f(v.cost,2),'元','plug']
  ];
}
function statsView(kind,items){
  if(!items.length)return noItems();
  const entries=summaryData(kind,items);
  const [key,title,value,unit]=entries.find(t=>t[0]===S.stat)||entries[0];
  const days=Array.from({length:S.range[1]-S.range[0]+1},(_,i)=>S.range[0]+i);
  const splits=days.map(day=>items.filter(e=>e.day===day));
  const bars=splits.map((rows,i)=>{
    const val=Sample.summary(rows),n=key==='default'?kind==='drive'?distance(val.km):val.kwh:key==='eff'?wh(val.eff):val[key];
    return [days[i],n==null?null:Number(n.toFixed(2))];
  });
  const max=Math.max(...bars.map(v=>v[1]||0));
  const step=max<4?1:max<=8?2:max<=20?5:max<=40?10:max<=80?20:max<=100?25:50;
  const high=Math.max(step,Math.ceil(max/4/step)*step)*4;
  const hue=({min:'time',eff:'energy',cost:'cost'})[key]||(kind==='drive'?'drive':'charge');
  const daily=Graphics.graph({title,kind:'bars',points:bars,from:days[0]-.5,to:days.at(-1)+.5,labels:days.map(d=>[d,'12/'+d]),unit,max:high,color:hue,partial:days.at(-1)===15,label:d=>today(d)+(d===15?' · 截至 18:40':'')});
  return `<div class="stats-view" style="--metric-color:var(--${hue})">
     <section class="panel metric-tabs" aria-label="统计指标">${entries.map(([id,label,num,u,ic])=>act('stat:'+id,`<span class="row">${icon(ic,16)}${label}</span>${metric(num,u)}`,'stat','','data-stat="'+id+'" '+pressed(id===key))).join('')}</section>
     <div class="stats-grid">
       <section class="panel daily"><div class="between"><h2>${title}</h2><small>${unit} · 按天</small></div>${daily}</section>
       <section class="panel breakdown"><div class="between"><h2>每日明细</h2><small>${unit}</small></div>
         <div class="daily-rows">${bars.map(([day,val],i)=>act('day:'+day,`<span>12 月 ${day} 日</span><small class="flex">${Sample.days[day-9]}</small><b>${val==null?'—':f(val,key==='cost'?2:key==='default'?1:0)}</b>${icon('chevron-right',14)}<i style="width:${max?100*(val||0)/max:0}%"></i>`,'day-row','',splits[i].length?'':'disabled')).reverse().join('')}</div>
       </section>
     </div></div>`;
}
const noItems=()=>`<div class="panel blank">${icon('calendar-days',31)}<h2>此时段暂无记录</h2>
  ${D.empty?act('mode:charging','查看示例数据','action primary'):S.range[0]===9&&S.range[1]===15?act('mode:charging','查看完整示例','action primary'):act('range:7','查看近 7 天','action primary')}</div>`;
function rows(items){
  return items.map((e,i)=>(i===0||items[i-1].day!==e.day?`<div class="date-label">${today(e.day)}<span>${Sample.days[e.day-9]}</span></div>`:'')+summaryRow(e,isWide()&&S.sel===e.id)).join('');
}
function records(){
  const kind=S.page, all=list(kind);
  const selected=all.find(i=>i.id===S.sel)||all[0];
  S.sel=selected?.id??null;
  const total=summaryData(kind,all)[0];
  const preview=selected?`<section class="panel record-detail scroll" aria-label="选中记录">${recordDetail(selected)}</section>`:'';
  if(!isWide()&&S.detail&&selected)return `<div class="solo-detail">${preview}</div>`;
  const header=`<div class="record-bar between">${navMode()}${S.tab==='list'&&all.length?`<span class="row totals"><small>${all.length} 次</small>· ${total[2]} ${total[3]}</span>`:''}</div>`;
  if(S.tab==='chart')return header+statsView(kind,all);
  return header+(all.length?`<div class="split"><section class="panel entries scroll" aria-label="记录列表">${rows(all)}</section>${isWide()?preview:''}</div>`:noItems());
}
function settings(){
  return `<div class="prefs"><div class="prefs-column">${setup.settings()}</div>
    <div class="prefs-column">
    <section class="panel"><h2>我的车辆</h2>
    ${act('vehicle',`<div class="settings-car">${Vehicle.poster()}</div><div class="flex"><b>Model 3</b><small>后轮驱动版 · <span class="paint-name">${Vehicle.name}</span></small></div>${icon('chevron-right')}`,'pref-row vehicle-pref','查看车辆信息')}</section>
    <section class="panel"><h2>显示偏好</h2>
    <div class="pref-row"><span class="row">${icon('sun-moon')}外观</span>${toggle('appearance',[['dark','深色'],['light','浅色']],S.theme,'外观')}</div>
    <div class="pref-row"><span class="row">${icon('gauge')}距离单位</span>${toggle('unit',[['km','公里'],['mi','英里']],S.unit,'距离单位')}</div>
    ${(S.platform==='ios'||isPad())&&!isWide()?Glass.settings(icon('layers')):''}
    <div class="pref-row"><span class="row">${icon('sliders-horizontal')}文字大小</span>${toggle('size',[['regular','标准'],['large','较大']],S.large?'large':'regular','文字大小')}</div></section>
    <section class="panel"><h2>关于数据</h2>
    <div class="pref-row"><span class="row">${icon('database')}数据来源</span><small>本地示例 · 只读</small></div>
    <div class="pref-row"><span class="row">${icon('clock')}最近更新</span><small>${D.empty?'—':'2026/12/15 18:40'}</small></div>
    ${act('credits','地图与素材来源'+icon('chevron-right',16),'pref-row')}</section></div>
    </div>`;
}
function stateBanner(){
  if(!dim()||S.page==='settings')return '';
  return `<div class="problem">${icon('wifi-off',17)}<span class="flex">${S.mode==='error'?'同步失败 · 上次数据 18:40':'已断开 30 分钟 · 18:40 的快照'}</span>${act('recover',S.mode==='error'?'重试':'重新连接','text-action')}</div>`;
}
function homeBody(){
  if(S.page==='settings')return settings();
  if(S.mode==='empty')return `<div class="blank panel">${icon('database',38)}<h2>暂无车辆数据</h2><p>连接 TeslaMate 后，这里会显示车辆状态和行程。</p>${act('mode:charging','查看示例数据','action primary')}</div>`;
  return S.page==='home'?home():records();
}
function compose(){
  const wait=S.mode==='loading'&&S.page!=='settings';
  return `${(isMac()||isAndroid())&&isWide()?nav():''}<div class="stage-app ${S.page} ${S.tab} ${S.detail?'pushed':''}">
    ${statusBar()}${topbar()}${stateBanner()}
    <main class="main scroll ${wait?'waiting':''} ${dim()&&S.page!=='settings'?'dim':''}" aria-busy="${wait}">
      ${wait?'<span role="status" class="sr">加载中</span>':''}<div class="payload" ${wait?'inert':''}>${homeBody()}</div>
    </main>
    ${!isWide()&&!S.detail?nav():''}
    ${!isMac()&&window.cyberNative!=='ios'?'<div class="home-indicator"></div>':''}
    ${wait?act('recover','加载示例','action loader-action'):''}
  </div>`;
}

const watchTabs=['home','drive','charge'];
function watch(){
  const index=watchTabs.indexOf(S.page);
  const drive=S.page==='drive';
  const last=drive?D.drive:D.charge;
  const event=list(S.page).find(e=>e.id===S.sel)||last;
  const activityName=(last===event?'最近':'')+(drive?'行程':'充电');
  const title=S.page==='home'?'Model 3':activityName;
  const inspect=S.page==='home'&&!D.empty&&S.mode!=='loading';
  const header=`<div class="watch-head">${inspect?act('vehicle',title+icon('chevron-right',12),'watch-model','查看 Model 3 车况'):'<b>'+title+'</b>'}<span>${deviceTime()}</span></div>`;
  const dots=`<div class="watch-dots" aria-hidden="true">${watchTabs.map((v,i)=>'<i class="'+(i===index?'active':'')+'"></i>').join('')}</div>`;
  let content;
  if(S.mode==='empty'||S.mode==='loading'){
    content=`<div class="watch-blank stack">${icon(S.mode==='empty'?'database':'cloud',25)}<strong>${S.mode==='empty'?'暂无数据':'正在加载'}</strong>${act('recover','查看示例','watch-link')}</div>`;
  }else if(S.page==='home'){
    const state=D.charging?'充电中':D.low?'低电量':'已停车';
    const explain=dim()?(S.mode==='error'?'重试':'重连'):D.charging?(D.eta?'预计 '+D.eta:f(D.charge.kwh)+' kWh'):D.low?'查看充电':'已锁车';
    content=`<div class="watch-body watch-home ${D.low?'low':D.charging?'plugged':'parked'}">
      <div class="watch-reading">${metric(D.soc,'%','soc')}${metric(shortKm(D.km),S.unit,'range')}</div>
      ${meter(D.soc,0,'capacity')}
      ${act(dim()?'recover':D.low?'nav:charge':D.charging?'current':'vehicle',`<span class="row">${icon(dim()?'wifi-off':D.charging?'zap':D.low?'battery-low':'lock-keyhole',14)}${dim()?'18:40':state}</span><strong class="${D.charging&&D.eta&&!dim()?'eta':''}">${explain}</strong>`,'watch-state '+(dim()?'warn':''))}
      ${act('map:',icon('map-pin',14)+names[D.place]+icon('chevron-right',12),'watch-link',names[D.place]+'，查看车辆位置')}
      </div>`;
  }else{
    const prompt=event?null:'无充电记录';
    content=event?`<div class="watch-body watch-record ${drive?'drive':'charge'}">
      <span class="watch-date">${dayLabel(event.begin)} · ${brief(event.min)}</span>
      ${metric(drive?length(event.km):f(event.kwh),drive?S.unit:'kWh','watch-big')}
      <div class="watch-fact">${drive?names[event.from]:event.before+'%'} ${icon('arrow-right',12)} ${drive?names[event.to]:event.after+'%'}</div>
      ${act('watchDetail:'+event.id,drive?icon('route',15)+' 行程详情':icon('zap',15)+(event.active?' 充电中':' 充电详情'), 'watch-link')}
    </div>`:`<div class="watch-blank stack"><b>${prompt}</b>${act('nav:home','返回车况','watch-link')}</div>`;
  }
  return `<div class="watch-ui">${header}${content}${dots}</div>`;
}
function watchDetail(e){
  const drive=e.type==='drive';
  return `<div class="watch-extra"><div class="watch-extra-title">${ib('close','chevron-left','返回',18)}<b>${drive?'驾驶详情':'充电详情'}</b></div>
     <div class="watch-meta ${drive?'drive':'charge'}">
       <div><span>${drive?'里程':'已充入'}</span><b>${drive?length(e.km)+' '+S.unit:f(e.kwh)+' kWh'}</b></div>
       <div><span>电量</span><b>${e.before}% → ${e.after}%</b></div>
       <div><span>${drive?'平均能耗':e.active?'功率':'费用'}</span><b>${drive?wh(e.eff)+' Wh/'+S.unit:e.active?f(D.power)+' kW':'¥'+f(e.cost,2)}</b></div>
       <div><span>${e.active&&D.eta?'预计结束':'时长'}</span><b>${e.active&&D.eta?D.eta:brief(e.min)}</b></div>
     </div></div>`;
}
function watchTools(){
  const area=$('#watch-controls');
  frame.querySelectorAll('.crown,.watch-key').forEach(el=>el.remove());
  if(!isWatch()||S.solo||setup.first()){area.innerHTML='';return}
  area.innerHTML=toggle('nav',[['home','车况'],['drive','行程'],['charge','充电']],S.page,'手表页面');
  frame.insertAdjacentHTML('beforeend',act('wheel:1','','crown',S.modal==='vehicle'?'旋转车模 · 模拟数码表冠':'下一页 · 模拟数码表冠')+act('watchBack','','watch-key','返回车况'));
}
function vehicleInfo(){
  return `<div class="vehicle-sheet">
      <div class="info-image" role="group" tabindex="0" aria-label="Model 3，横拖或使用左右键旋转，Home 复位" data-vehicle>${Vehicle.poster()}</div>
      <div class="orbit-tools">${Vehicle.hint()}${act('resetCar',icon('rotate-cw',14)+'复位','text-action reset-car')}</div>
      ${Vehicle.controls()}
      <h2>Model 3</h2><p>后轮驱动版 · <span class="paint-name">${Vehicle.name}</span></p>
      <div class="kv"><span>总里程</span><strong>${shortKm(D.odometer)} ${S.unit}</strong></div>
      <div class="kv"><span>车内 / 车外</span><strong>${D.cabin}°C / ${D.outside}°C</strong></div>
      <div class="kv"><span>车锁</span><strong>已锁车</strong></div>
      <div class="kv"><span>软件版本</span><strong>2026.38.4</strong></div>
      </div>`;
}
function mapDialog(){
  return `<div class="bigmap">${Graphics.map({route:S.mapSource,expanded:true,zoom:S.zoom})}
    <div class="zoom">${ib('zoom:1','plus','放大',18,'more')+ib('zoom:-1','minus','缩小',18,'less')}</div>
    ${credits()}</div>
    <div class="map-bottom row">${icon(S.mapSource?'route':'map-pin',17)}<b>${S.mapSource?S.mapSource.split('-').map(d=>names[d]).join(' → '):'上海国金中心'}</b><span class="flex"></span><small>${setup.usesAmap()?'高德已选 · 离线示例':S.mapSource?'路线示意':'上海市 · 浦东新区'}</small></div>`;
}
function calendar(){
  const [a,b]=S.custom;
  const numbered=Array.from({length:42},(_,i)=>{
    const d=i;
    if(d<1||d>31)return '<span></span>';
    const enabled=d>=9&&d<=15;
    const selected=d===a||d===b;
    return act('pick:'+d,`<span>${d}</span>`,'date-cell '+(selected?'chosen ':'')+(b&&d>=a&&d<=b?'between-days ':'')+(d===15?'today':''),'12 月 '+d+' 日',(enabled?'':'disabled ')+pressed(selected));
  }).join('');
  return `<div class="calendar">
    <div class="between"><strong>2026 年 12 月</strong><small>示例 · 9 至 15 日</small></div>
    <div class="calendar-grid">${Array.from('一二三四五六日').map(d=>'<small>'+d+'</small>').join('')}${numbered}</div>
    <div class="between"><small>${b?'12/'+a+' – 12/'+b+' · '+(b-a+1)+' 天':a?'12/'+a+' 起 · 选择结束日':'选择开始日期'}</small>
      ${act('apply','应用日期','action primary','',b?'':'disabled')}</div></div>`;
}
function ranges(){
  return ['今天','昨天','近 3 天','近 7 天','自定日期'].map((title,i)=>act(i===4?'custom':'range:'+([1,0,3,7][i]),title+(rangeName()===title?icon('check',16):i===4?icon('chevron-right',16):''),'pref-row')).join('');
}
function openModal(){
  const key=S.modal;
  if(!key){layer.innerHTML='';return}
  if(isWatch()){
    let html;
    if(key==='map')html=`<div class="watch-extra wmap">${Graphics.map()}${ib('close','chevron-left','返回',18)}<span>上海国金中心</span>${credits()}</div>`;
    else if(key==='vehicle')html=`<div class="watch-extra watch-garage">
      <div class="watch-extra-title">${ib('close','chevron-left','返回',18)}<b>Model 3</b>${ib('cfg:watchInfo','settings','连接与存储',16,'watch-settings')}</div>
      <div data-vehicle class="info-image" role="group" tabindex="0" aria-label="拖动或滚动表冠旋转车模">${Vehicle.poster()}</div>
      <div class="watch-meta"><div>车内 / 外<b>${D.cabin}° / ${D.outside}°</b></div><div>里程<b>${shortKm(D.odometer)} ${S.unit}</b></div></div></div>`;
    else if(key==='watchInfo')html=setup.watchInfo();
    else html=watchDetail(D.events.find(e=>e.id===S.sel)||D.charge||D.drive);
    layer.innerHTML=`<div class="watch-ui" role="dialog" aria-label="更多信息" aria-modal="true">${html}</div>`;
    return;
  }
  const title=({vehicle:'车辆详情',map:S.mapSource?'行程路线':'车辆位置',feed:'全部活动',date:'日期范围',custom:'自定日期',credits:'素材来源',low:'低电量',current:'本次充电'})[key]||setup.titles[key];
  let html=setup.content(key);
  if(key==='vehicle')html=vehicleInfo();
  if(key==='map')html=mapDialog();
  if(key==='feed')html=rows(D.events.slice().reverse());
  if(key==='date')html=ranges();
  if(key==='custom')html=calendar();
  if(key==='current')html=recordDetail(D.charge);
  if(key==='low')html=`<div class="low-content"><div class="between"><h2 class="warn">16% · ${shortKm(D.km)} ${S.unit}</h2>${icon('battery-low',30)}</div>
    <div class="kv"><span>最近充电</span><b>12 月 ${D.charge.day} 日</b></div>
    ${act('entry:'+D.charge.id,'查看上次充电','action primary')}</div>`;
  if(key==='credits')html=`<div class="sources"><a href="assets/CREDITS.md" target="_blank" rel="noopener noreferrer">2024 Tesla Model 3 · RBLXSupercars</a><br>brandonleong28 · CC BY 4.0<br>3D · Three.js / meshoptimizer<br>图标 · Lucide<br>地图 · OpenFreeMap / © OpenMapTiles<br>© OpenStreetMap contributors · ODbL<br><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">地图数据来源</a></div>`;
  layer.innerHTML=`<div class="veil" data-action="close"></div><section class="dialog d-${key}" role="dialog" aria-label="${title}" aria-modal="true">
    <header class="between">${key==='custom'?ib('date','chevron-left','日期选择'):''}<h2 class="flex">${title}</h2>${ib('close','x','关闭',19)}</header>
    <div class="dialog-body scroll">${html}</div></section>`;
}

function announce(value){
  clearTimeout(noticeTimer);
  $('#feedback').innerHTML='<span>'+value+'</span>';
  noticeTimer=setTimeout(()=>$('#feedback').replaceChildren(),1500);
}
function render(keep=false){
  const positions=keep?$$('.scroll').map(n=>n.scrollTop):[];
  const active=document.activeElement?.dataset?.action;
  D=Sample.make(S.mode);
  Graphics.reset();
  appearance(); previewBar();
  lastLayout=resize();
  watchTools();
  app.innerHTML=setup.first()?setup.welcome():isWatch()?watch():compose();
  openModal();
  setup.hydrate();
  app.inert=!!S.modal;
  Graphics.draw();
  if(S.mode!=='loading')Vehicle.mount();
  Glass.mount();
  $$('.scroll').forEach((n,i)=>{if(positions[i]!=null)n.scrollTop=positions[i]});
  if(S.modal){
    const trigger=layer.querySelector('[data-action="cfg:cancel"]')||layer.querySelector('button:not(:disabled)');
    if(trigger)trigger.focus({preventScroll:true});
    const more=layer.querySelector('.more'),less=layer.querySelector('.less');
    if(more){more.disabled=S.zoom>=2.2;less.disabled=S.zoom<=1}
  }else if(active&&keep){
    $$('[data-action]').find(n=>n.dataset.action===active)?.focus({preventScroll:true})
  }
}
function clearModal(){
  setup.reset();
  S.modal='';S.returnTo='';S.zoom=1;layer.innerHTML='';app.inert=false;
}
function close(confirmed=false){
  if(!confirmed&&['disconnect','removeKey'].includes(S.modal)){setup.action('cancel');return}
  if(S.returnTo){
    S.modal=S.returnTo;S.returnTo='';S.zoom=1;
    render(true);
    layer.querySelector('.watch-settings, .map-button')?.focus({preventScroll:true});
    return;
  }
  clearModal();
  if(isWatch())watchTools();
  Vehicle.mount();
  Glass.sync();
  const origin=focusFrom?.dataset.action;
  const target=document.contains(focusFrom)?focusFrom:$$('[data-action]').find(n=>n.dataset.action===origin);
  target?.focus({preventScroll:true});
  focusFrom=null;
}
function go(page){
  clearModal();S.page=page;S.sel=null;S.detail=false;S.tab='list';S.stat='default';S.chart='default';S.back=null;
}
function choose(id){
  const e=D.events.find(item=>item.id===id);
  if(!e)return;
  if(S.page==='home')S.back='home';
  if(!includes(e))S.range=[9,15];
  clearModal();
  S.page=e.type;S.sel=e.id;S.detail=true;S.tab='list';S.chart='default';
}
function range(a,b){S.range=[a,b];S.detail=false;S.sel=null;S.back=null;clearModal()}
function scenario(v){
  setup.scenario(v);
  clearTimeout(syncTimer);S.refresh=false;
  clearModal();S.mode=v;S.sel=null;S.detail=false;S.back=null;
  if(v==='tiny'||v==='empty'){S.range=[9,15];S.tab='list'}
}
function dismiss(){
  $('#outside').replaceChildren();Glass.sync();
  $('[data-action="scenario"]')?.focus({preventScroll:true});
}
function handle(str,el){
  const [action,v]=str.split(':');
  let keep=false,focal=null;
  if(setup.first()&&['nav','wheel','watchBack','sync','recover'].includes(action))return;
  switch(action){
    case 'cfg':
      if(!S.modal&&el?.closest('.cfg-panel'))focusFrom=el;
      setup.action(v,el);return;
    case 'scenario':sceneMenu();Glass.sync();return;
    case 'dismiss':dismiss();return;
    case 'mode':dismiss();scenario(v);break;
    case 'device':
      if(v===S.platform)return;
      setup.deviceChanged();clearModal();S.platform=v;S.edge=false;S.fold=false;
      if(isWatch()&&S.page==='settings')go('home');
      if(!isWatch()&&S.page!=='home'&&S.sel!=null&&S.detail)S.tab='list';
      if(!S.solo){try{history.replaceState(null,'','#'+v)}catch{}}
      focal=str;break;
    case 'nav':go(v);focal=str;break;
    case 'fold':S.fold=!S.fold;keep=true;break;
    case 'rotate':S.portrait=!S.portrait;S.edge=false;keep=true;break;
    case 'androidSize':S.tablet=!S.tablet;S.edge=false;keep=true;break;
    case 'edge':S.edge=!S.edge;keep=true;break;
    case 'watchSize':S.small=!S.small;keep=true;break;
    case 'material':Glass.choose(v);keep=true;break;
    case 'paint':Vehicle.setPaint(v);return;
    case 'resetCar':Vehicle.reset();return;
    case 'theme':S.theme=S.theme==='dark'?'light':'dark';keep=true;break;
    case 'appearance':S.theme=v;keep=true;break;
    case 'size':S.large=v==='large';keep=true;break;
    case 'unit':S.unit=v;keep=true;break;
    case 'tab':S.tab=v;S.detail=false;S.back=null;focal=str;break;
    case 'stat':S.stat=v;keep=true;focal=str;break;
    case 'line':S.chart=v;keep=true;focal=str;break;
    case 'span':S.span=Number(v);keep=true;focal=str;break;
    case 'zoom':S.zoom=Math.min(2.2,Math.max(1,S.zoom+Number(v)*0.6));keep=true;focal=str;break;
    case 'range':if(v==='0')range(14,14);else range(16-Number(v),15);break;
    case 'day':range(Number(v),Number(v));S.tab='list';break;
    case 'pick':{
      const n=Number(v),[a,b]=S.custom;
      S.custom=!a||b||n<a?[n]:[a,n];keep=true;focal=str;break;
    }
    case 'apply':if(S.custom.length===2)range(...S.custom);break;
    case 'vehicle':case 'map':case 'feed':case 'date':case 'custom':case 'credits':
    case 'current':case 'lowInfo':case 'watchDetail':
      if(!S.modal)focusFrom=el;
      if(action==='map'){S.returnTo=S.modal;S.mapSource=v||'';S.zoom=1}
      if(action==='custom')S.custom=[];
      if(action==='watchDetail')S.sel=Number(v);
      if(action==='current'&&isWatch())S.sel=D.charge.id;
      S.modal=action==='lowInfo'?'low':action; keep=true;break;
    case 'entry':{
      const remember=isWide()&&S.page!=='home'&&S.modal!=='feed';
      const y=$('.entries')?.scrollTop||0;
      choose(Number(v));render();
      const entry=$('.entries');
      if(entry&&remember)entry.scrollTop=y;
      entry?.querySelector('.selected')?.scrollIntoView({block:'nearest',inline:'nearest'});
      (entry?.querySelector('.selected')||$('[data-action=back]'))?.focus({preventScroll:true});
      return;
    }
    case 'back':if(S.back==='home')go('home');else {S.detail=false;focal='entry:'+S.sel}break;
    case 'close':close();return;
    case 'watchBack':if(S.modal)close();else go('home');break;
    case 'wheel':
      if(S.modal==='watchInfo')return;
      if(S.modal==='vehicle'){Vehicle.turn(Number(v)*27);return}
      go(watchTabs[(watchTabs.indexOf(S.page)+Number(v)+3)%3]);break;
    case 'recover':scenario('charging');break;
    case 'sync':
      if(S.refresh)return;
      if(['empty','loading','error','stale'].includes(S.mode)){scenario('charging');break}
      S.refresh=true;keep=true;
      syncTimer=setTimeout(()=>{S.refresh=false;render(true);announce('示例快照 · 18:40')},500);break;
    default:return;
  }
  render(keep);
  if(focal){
    const target=$$('[data-action]').find(n=>n.dataset.action===focal&&!n.disabled);
    target?.focus({preventScroll:true});
    if(action==='back')target?.scrollIntoView({block:'nearest'})
  }
  if(S.detail&&isWide())$('.entries .selected')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action]');
  if(el&&!el.disabled)handle(el.dataset.action,el)
});
document.addEventListener('keydown',e=>{
  const overlay=$('#outside').firstChild?$('#outside'):S.modal?layer:null;
  if(e.key==='Escape'){
    if($('#outside').firstChild)dismiss();
    else if(S.modal)close();
    else if(!isWide()&&S.detail)handle('back');
    return;
  }
  if(e.key==='Tab'&&overlay){
    const nodes=[...overlay.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href],[tabindex="0"]')].filter(node=>node.getClientRects().length);
    if(nodes.length&&(e.shiftKey&&document.activeElement===nodes[0]||!e.shiftKey&&document.activeElement===nodes.at(-1))){
      e.preventDefault();nodes[e.shiftKey?nodes.length-1:0].focus()
    }
  }
  if(isWatch()&&!setup.first()&&!overlay&&['ArrowDown','ArrowRight','ArrowUp','ArrowLeft'].includes(e.key)){
    e.preventDefault();handle('wheel:'+(['ArrowUp','ArrowLeft'].includes(e.key)?'-1':'1'))
  }
});
let turn=0;
frame.addEventListener('wheel',e=>{
  if(isWatch()&&S.modal==='vehicle'){e.preventDefault();Vehicle.turn(e.deltaY*.4);return}
  if(!isWatch()||S.modal||setup.first()||Math.abs(e.deltaY)<2)return;
  e.preventDefault();
  if(performance.now()-turn<420)return;
  turn=performance.now();handle('wheel:'+(e.deltaY>0?1:-1));
},{passive:false});
frame.addEventListener('touchstart',e=>{pointerY=e.touches[0].clientY},{passive:true});
frame.addEventListener('touchend',e=>{
  if(!isWatch()||S.modal)return;
  const dy=pointerY-e.changedTouches[0].clientY;
  if(Math.abs(dy)>34)handle('wheel:'+(dy>0?1:-1))
},{passive:true});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.graph'))Graphics.hideTips()});
document.addEventListener('scroll',Graphics.hideTips,true);
layer.addEventListener('pointerover',e=>{
  const target=e.target.closest('.date-cell');
  if(!target||S.custom.length!==1)return;
  const n=Number(target.dataset.action.split(':')[1]);
  $$('.date-cell').forEach(item=>{
    const d=Number(item.dataset.action.split(':')[1]);
    item.classList.toggle('tentative',d>=S.custom[0]&&d<=n&&!target.disabled)
  })
});
let raf;
// Keep the active input and composition session alive when the soft keyboard
// only changes the available height. Some browsers resize just the visual viewport.
function viewportChanged(){
  cancelAnimationFrame(raf);
  raf=requestAnimationFrame(()=>{
    const viewport=window.visualViewport;
    const keyboard=viewport&&viewport.scale===1&&innerHeight-viewport.height>100;
    body.style.setProperty('--form-height',keyboard?Math.round(viewport.height)+'px':'100%');
    const editing=document.activeElement?.matches('.cfg-form input')?document.activeElement.id:'';
    const narrow=screenEl.classList.contains('narrow');
    const layout=resize();
    if(layout!==lastLayout&&!(editing&&(setup.first()||narrow===screenEl.classList.contains('narrow')))){
      render(true);
      if(editing)document.getElementById(editing)?.focus({preventScroll:true});
    }else{
      lastLayout=layout;
      Glass.sync();
    }
    if(editing)document.getElementById(editing)?.scrollIntoView({block:'nearest'});
  });
}
window.addEventListener('resize',viewportChanged);
window.visualViewport?.addEventListener('resize',viewportChanged);
window.addEventListener('hashchange',()=>{
  const next=location.hash.slice(1);
  if(Object.hasOwn(devices,next))handle('device:'+next)
});
window.cyberNavigate=key=>{if(Object.hasOwn(pages,key)&&!S.modal)handle('nav:'+key)};
render();
})();
