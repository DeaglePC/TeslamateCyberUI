/* Web preview of the iPhone tab bar. Native hosts supply their own system material.
   The preview requires backdrop compositing; accessibility preferences take priority. */
const Glass=(()=>{
  const warning=matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const supports=CSS.supports('backdrop-filter: blur(8px)')||CSS.supports('-webkit-backdrop-filter: blur(8px)');
  const query=new URLSearchParams(location.search);
  let solid=query.get('glass')==='off',lastIndex=null,dragFrom,bar,bead;
  const allowed=()=>supports&&!warning.matches&&!solid;
  const bridge=window.webkit?.messageHandlers?.cyberTabs;
  function optics(tab){
    // Blink can sample a displaced backdrop. Other engines keep the frosted CSS material.
    // The signed distance to a capsule determines refraction near its curved edge.
    if(bridge||!allowed()||!window.chrome||!CSS.supports('backdrop-filter','url(#tab-optics)'))return;
    const w=tab.offsetWidth,h=tab.offsetHeight,r=h*.5;
    let node=document.getElementById('tab-optics-defs');
    if(!node){
      node=document.createElement('div');
      node.id='tab-optics-defs';
      node.setAttribute('aria-hidden','true');
      node.style.cssText='position:absolute;left:0;top:0;pointer-events:none;width:0;height:0';
      document.body.append(node);
    }
    if(node.dataset.size!==w+'x'+h){
      const canvas=document.createElement('canvas');
      canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(w,h);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const dx=x+.5-Math.max(r,Math.min(w-r,x+.5)),dy=y+.5-r;
        const rad=Math.hypot(dx,dy),depth=Math.max(0,Math.min(1,(r-rad)/11));
        const strength=104*(1-depth)**2/Math.max(1,rad);
        const n=(y*w+x)*4;
        pixels.data[n]=128-dx*strength;
        pixels.data[n+1]=128-dy*strength;
        pixels.data[n+2]=128;pixels.data[n+3]=255;
      }
      ctx.putImageData(pixels,0,0);
      node.innerHTML=`<svg width="0" height="0"><defs>
        <filter id="tab-optics" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
          <feImage href="${canvas.toDataURL()}" result="normal" width="${w}" height="${h}" preserveAspectRatio="none"/>
          <feDisplacementMap in="SourceGraphic" in2="normal" scale="22" xChannelSelector="R" yChannelSelector="G"/>
        </filter></defs></svg>`;
      node.dataset.size=w+'x'+h;
    }
    tab.classList.add('refractive');
  }
  function sync(){
    const root=document.documentElement;
    const ios=document.querySelector('#screen.narrow:is([data-os=ios],[data-os=ipad]) .tabs');
    const modal=!!document.querySelector('#layer [role=dialog], #outside [role=dialog]');
    const show=!!ios&&!modal;
    const native=!!(bridge&&window.cyberNative);
    root.dataset.material=ios?(native?'native':allowed()?'glass':'solid'):'platform';
    if(native){
      const rect=ios?.getBoundingClientRect();
      bridge.postMessage({show,rect:show?[rect.x,rect.y,rect.width,rect.height]:[],active:ios?.querySelector('[aria-pressed=true]')?.dataset.action.split(':')[1]||'home',
        appearance:root.dataset.theme,solid:solid||warning.matches});
    }
  }
  function mount(){
    sync();
    bar=document.querySelector('#screen.narrow:is([data-os=ios],[data-os=ipad]) .tabs');
    if(!bar){lastIndex=null;return}
    optics(bar);
    const items=[...bar.querySelectorAll('button')];
    const index=items.findIndex(el=>el.getAttribute('aria-pressed')==='true');
    if(index<0)return;
    bead=document.createElement('span');bead.className='lens';bead.ariaHidden='true';
    bar.prepend(bead);
    const active=items[index],width=active.offsetWidth,height=active.offsetHeight;
    const step=items[1].offsetLeft-items[0].offsetLeft;
    const min=items[0].offsetLeft,max=items.at(-1).offsetLeft;
    const to=active.offsetLeft;
    bead.style.width=width+'px';bead.style.height=height+'px';
    bead.style.left=to+'px';bead.style.top=active.offsetTop+'px';
    const from=dragFrom??(lastIndex==null?to:items[lastIndex].offsetLeft);
    if(allowed()&&from!==to&&!motion.matches&&bead.animate){
      const d=from-to;
      bead.animate([
        {transform:`translateX(${d}px) scale(1.04,1.04)`},
        {transform:`translateX(${d*.46}px) scale(1.21,.94)`,offset:.28},
        {transform:`translateX(${-Math.sign(d)*2.6}px) scale(.98,1.04)`,offset:.74},
        {transform:'translateX(0) scale(1)'}
      ],{duration:345,easing:'cubic-bezier(.2,.68,.33,1)'});
    }
    dragFrom=undefined;lastIndex=index;
    let dragging=false,start=null,consume=false;
    const feedback=(event)=>{
      const box=bar.getBoundingClientRect();
      const x=(event.clientX-box.left)*bar.offsetWidth/box.width;
      bar.style.setProperty('--shine',Math.max(0,Math.min(100,100*x/bar.offsetWidth))+'%');
      if(!start||start.id!==event.pointerId||!allowed())return;
      if(!dragging&&Math.abs(event.clientX-start.x)<5)return;
      if(!dragging){bar.setPointerCapture(event.pointerId);bar.classList.add('dragging')}
      dragging=true;
      dragFrom=Math.min(max,Math.max(min,x-width*.5));
      bead.style.left=dragFrom+'px';
      const next=Math.round((dragFrom-min)/step);
      items.forEach((item,i)=>item.classList.toggle('over',i===next));
    };
    bar.addEventListener('pointerdown',e=>{
      if(!allowed()||!e.isPrimary||e.button!==0)return;
      start={id:e.pointerId,x:e.clientX};
      // Keep a tap on its button, even if the pointer leaves the capsule before a drag starts.
      (e.target.closest('button')||bar).setPointerCapture(e.pointerId);
      consume=false;
      bar.classList.add('pressing');
      feedback(e);
    });
    bar.addEventListener('pointermove',feedback);
    function release(e){
      if(!start||e.pointerId!==start.id)return;
      const moved=dragging;
      start=null;dragging=false;
      bar.classList.remove('dragging','pressing');
      items.forEach(item=>item.classList.remove('over'));
      if(!moved)return;
      const i=Math.round((dragFrom-min)/step);
      if(e.type==='pointerup'){
        consume=true;
        items[i].click();
      }else{dragFrom=undefined;bead.style.left=to+'px'}
    }
    bar.addEventListener('pointerup',release);
    bar.addEventListener('pointercancel',release);
    bar.addEventListener('click',e=>{if(consume&&e.detail!==0){e.preventDefault();e.stopPropagation();consume=false}},true);
  }
  function settings(icon){
    return `<div class="pref-row material-control"><span class="row">${icon}底栏材质</span><div class="seg" role="group" aria-label="底栏材质"><button type="button" data-action="material:auto" aria-pressed="${!solid}">自动</button><button type="button" data-action="material:off" aria-pressed="${solid}">不透明</button></div></div>`;
  }
  function choose(v){solid=v==='off';sync()}
  warning.addEventListener('change',sync);
  window.addEventListener('resize',sync);
  return {mount,sync,settings,choose};
})();
