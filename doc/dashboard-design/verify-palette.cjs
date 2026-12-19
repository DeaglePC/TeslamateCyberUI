/* Check small text against the backgrounds rendered behind it, including photos,
   map tiles and translucent tabs. This is a sampled design check, not device certification. */
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const engine=process.env.BROWSER||'chromium';
const playwright=require(process.env.PLAYWRIGHT_PATH||'playwright');
const url=pathToFileURL(path.resolve(__dirname,'index.html')).href;

function collect(){
  const result=[];
  const root=document.querySelector('#screen');
  const nodes=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  const canvas=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  function rgb(value){
    canvas.clearRect(0,0,1,1);
    canvas.fillStyle=value;
    canvas.fillRect(0,0,1,1);
    return [...canvas.getImageData(0,0,1,1).data].slice(0,3);
  }
  while(nodes.nextNode()){
    const label=nodes.currentNode.nodeValue.trim(),el=nodes.currentNode.parentElement;
    if(!label||el.closest('[hidden], [inert], .sr, .veil, .skeleton, .chart-tip, .watch-dots, [disabled]'))continue;
    const css=getComputedStyle(el);
    if(css.visibility!=='visible'||css.opacity==='0')continue;
    const svg=el.localName==='text';
    const range=document.createRange();range.selectNodeContents(nodes.currentNode);
    const rect=svg?el.getBoundingClientRect():range.getBoundingClientRect();
    const {x,y,width:w,height:h}=rect,px=x+w/2,py=y+h/2;
    if(w<1||h<1||x<0||y<0||x+w>innerWidth+1||y+h>innerHeight+1)continue;
    const seen=document.elementFromPoint(px,py);
    // Disregard content under floating controls or outside a scrolling list.
    if(!seen||!(seen.contains(el)||el.contains(seen)))continue;
    if(el.closest('.main')&&y+h>(document.querySelector('.narrow .tabs')?.getBoundingClientRect().top??innerHeight))continue;
    const type=el.closest('.maptext')?'map':el.closest('nav')?'nav':svg?'axis':'text';
    const size=parseFloat(css.fontSize);
    result.push({type,label:label.slice(0,20),x,y,w,h,fg:rgb(svg?css.fill:css.color),
      min:size>=24||(size>=19&&parseInt(css.fontWeight)>=700)?3:4.5});
  }
  return result;
}

async function analyze({texts,data}){
  const img=new Image();img.src='data:image/png;base64,'+data;
  await img.decode();
  const canvas=document.createElement('canvas');
  canvas.width=img.width;canvas.height=img.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(img,0,0);
  const lum=rgb=>{
    const v=rgb.map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
    return .2126*v[0]+.7152*v[1]+.0722*v[2];
  };
  const contrast=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  return texts.map(t=>{
    const {x,y,w,h,fg}=t,fore=lum(fg);
    let lowest=22;
    for(const step of [.15,.32,.5,.68,.85]){
      const sample=Array.from(ctx.getImageData(Math.floor(x+w*step),Math.floor(y+h/2),1,1).data);
      lowest=Math.min(lowest,contrast(fore,lum(sample)));
    }
    return {...t,lowest};
  });
}

async function run(browser){
  const page=await browser.newPage({locale:'zh-CN',reducedMotion:'reduce',deviceScaleFactor:1});
  const results=[],problems=[];
  const sample=async context=>{
    await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(el=>el.decode()))});
    const texts=await page.evaluate(collect);
    const style=await page.addStyleTag({content:
      '#screen, #screen *{-webkit-text-fill-color:transparent!important;text-shadow:none!important} #screen svg text{fill:transparent!important}'});
    const data=(await page.screenshot({animations:'disabled'})).toString('base64');
    await style.evaluate(el=>el.remove());
    const rows=await page.evaluate(analyze,{texts,data});
    assert(rows.length>0,context);
    for(const row of rows){
      results.push({...row,context});
      if(row.lowest<row.min)problems.push([context,row.type,row.label,Number(row.lowest.toFixed(3))]);
    }
  };
  const open=async(os,width,height,theme,options='')=>{
    await page.setViewportSize({width,height});
    await page.goto(url+'?solo&poster&platform='+os+'&theme='+theme+options);
    await page.waitForSelector('#app>*');
    assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
  };
  const tap=async id=>page.locator('button[data-action="'+id+'"]').first().click();
  for(const theme of ['dark','light']){
    for(const [os,w,h] of [['mac',1366,868],['android',412,892],['ipad',1180,820],['ios',402,874]]){
      await open(os,w,h,theme);
      assert.equal(await page.locator('.capacity i.full').count(),18);
      assert.equal(await page.locator('.charge-trace').count(),3);
      await sample(theme+'/'+os);
    }
    await page.locator('.main').evaluate(el=>el.scrollTop=el.scrollHeight);
    await sample(theme+'/ios/history');
    await tap('nav:drive');
    await sample(theme+'/ios/trips');
    await tap('tab:chart');await tap('stat:min');
    await sample(theme+'/ios/trip-duration');
    await tap('nav:charge');await tap('tab:chart');
    await sample(theme+'/ios/charge');
    await tap('nav:settings');await tap('material:off');
    await sample(theme+'/ios/solid');
    await open('ios',402,874,theme,'&state=setup');
    await sample(theme+'/ios/connect');
    await page.locator('#cfgSubmit').click();
    await sample(theme+'/ios/connect-error');
    await open('ios',402,874,theme,'&page=settings');
    await sample(theme+'/ios/settings');
    for(const action of ['server','amapKey','database']){
      await tap('cfg:'+action);
      if(action==='amapKey')await tap('cfg:mapExample');
      await sample(theme+'/ios/'+action);
      await tap('close');
    }
    await open('ios',375,812,theme,'&state=low');
    assert.equal(await page.locator('.capacity i.full').count(),4);
    await sample(theme+'/ios/low');
    await open('android',360,740,theme,'&state=parked');
    await sample(theme+'/android/parked');
  }
  for(const [w,h,mode] of [[208,248,'charging'],[162,197,'low']]){
    await open('watch',w,h,'dark','&state='+mode);await sample('watch/'+mode);
  }
  await open('watch',162,197,'dark','&state=setup');await sample('watch/setup');
  await open('watch',208,248,'dark');await tap('vehicle');await tap('cfg:watchInfo');
  await sample('watch/connection');
  for(const type of ['nav','map','axis','text']){
    const list=results.filter(row=>row.type===type).sort((a,b)=>a.lowest-b.lowest);
    assert(list.length>0,type);
    console.log(type,list.length,'samples, min',list[0].lowest.toFixed(2),list[0].context,list[0].label);
  }
  if(problems.length)console.log(problems.slice(0,22));
  assert.equal(problems.length,0);
  console.log('PASS ·',engine,results.length,'text samples across',new Set(results.map(r=>r.context)).size,'states');
}
(async()=>{
  const browser=await playwright[engine].launch({headless:true,...(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{})});
  try{await run(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
