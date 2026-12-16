/* Reuse one WebGL context across the home screen and vehicle details.
   No animation loop. Render on input, resize or a paint change only. */
const Vehicle = (() => {
  const colors={red:'烈焰红',silver:'快银',graphite:'石墨灰',white:'珍珠白'};
  const url=new URLSearchParams(location.search);
  let paint=Object.hasOwn(colors,url.get('paint'))?url.get('paint'):'silver';
  let studio,ready,host,raf,mode='idle',drag;
  const poster=()=>`<img class="car" src="assets/model-${paint}.webp" alt="${colors[paint]} Model 3" draggable="false">`;
  const controls=()=>`<div class="finishes" role="group" aria-label="车漆预览">${
    Object.entries(colors).map(([key,name])=>`<button type="button" data-action="paint:${key}" title="${name}" aria-label="${name}" aria-pressed="${paint===key}"><i class="paint-${key}"></i></button>`).join('')}</div>`;
  const hint=()=>`<small class="orbit-hint">横拖旋转 360°</small>`;
  const angleHint=()=>`<span class="orbit-indicator" aria-hidden="true"><svg width="22" height="16" viewBox="0 0 24 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 12.3C19.4 11.9 23 10 23 7.5S18.1 3 12 3 1 5 1 7.5 5.6 12 11 12.2M8 9l3.2 3.2L8 15"/></svg>360°</span>`;
  function script(src){
    return new Promise((resolve,reject)=>{
      const node=document.createElement('script');
      node.async=true;node.onload=resolve;node.onerror=reject;node.src='assets/'+src+'.js';
      document.head.append(node);
    });
  }
  function draw(){
    if(!host?.isConnected||!studio?.model)return;
    const w=host.clientWidth,h=host.clientHeight;
    studio.draw(w,h);
    host.dataset.angle=studio.yaw.toFixed(1);
  }
  function request(){cancelAnimationFrame(raf);raf=requestAnimationFrame(draw)}
  function bind(target){
    if(target.dataset.orbitBound)return;
    target.dataset.orbitBound='true';
    let consumed=false;
    const full=target.classList.contains('info-image');
    target.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0||host!==target||mode!=='ready')return;
      consumed=false;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:studio.yaw};
      target.setPointerCapture(e.pointerId);
    });
    target.addEventListener('pointermove',e=>{
      if(host!==target||drag?.id!==e.pointerId)return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(!consumed&&Math.hypot(dx,dy)<5)return;
      consumed=true;
      const rect=target.getBoundingClientRect();
      studio.drag(drag.yaw,dx,rect.width);
      target.classList.add('rotating');
      request();
    });
    const finish=()=>{
      if(host===target)drag=null;
      target.classList.remove('rotating');
    };
    target.onpointerup=target.onlostpointercapture=target.onpointercancel=finish;
    target.addEventListener('click',e=>{
      if(consumed&&e.detail){e.preventDefault();e.stopPropagation();consumed=false}
    },true);
    target.addEventListener('keydown',e=>{
      if(mode!=='ready'||host!==target)return;
      const move={ArrowRight:15,ArrowLeft:-15}[e.key];
      if(move){
        e.preventDefault();turn(move);
      }
      if(e.key==='Home'||(full&&e.key==='Enter')){e.preventDefault();reset()}
    });
    if(full)target.ondblclick=reset;
  }
  function reset(){
    if(!studio)return;
    studio.yaw=41;request();
  }
  function turn(degrees){
    if(!studio||!Number.isFinite(degrees))return;
    studio.yaw=(studio.yaw+degrees)%360;
    request();
  }
  function setPaint(value){
    if(!Object.hasOwn(colors,value))return;
    paint=value;
    studio?.finish(value);
    document.querySelectorAll('img.car').forEach(img=>{
      img.src='assets/model-'+value+'.webp';img.alt=colors[value]+' Model 3';
    });
    document.querySelectorAll('.paint-name').forEach(n=>n.textContent=colors[value]);
    document.querySelectorAll('[data-action^="paint:"]').forEach(n=>n.setAttribute('aria-pressed',n.dataset.action==='paint:'+value));
    request();
  }
  function fallback(){
    mode='poster';document.documentElement.dataset.modelState=mode;
    document.querySelectorAll('[data-vehicle]').forEach(n=>{
      n.classList.remove('live');
      n.setAttribute('aria-label',n.matches('.info-image,.welcome-vehicle')?'车型预览':'查看车辆详情');
    });
    document.querySelectorAll('.orbit-hint').forEach(n=>n.textContent='当前环境仅支持静态预览');
  }
  async function load(){
    mode='loading';document.documentElement.dataset.modelState=mode;
    try {
      if(url.has('poster')||!window.WebGL2RenderingContext)return fallback();
      await script('studio');
      studio=new CyberStudio();
      studio.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback()});
      studio.canvas.addEventListener('webglcontextrestored',()=>{mode='ready';mount()});
      await script('highland');
      await studio.load(window.CyberMesh);
      mode='ready';
      mount();
    }catch(error){
      fallback();
      console.warn('3D 预览不可用，已显示模型渲染图。',error.message||'');
    }finally{delete window.CyberMesh}
  }
  const observer=new ResizeObserver(request);
  function mount(){
    const next=document.querySelector('.info-image[data-vehicle]')||document.querySelector('.vehicle-art[data-vehicle],.welcome-vehicle[data-vehicle]');
    if(next!==host){
      observer.disconnect();drag=null;
      host?.classList.remove('live');host=next;
    }
    if(!host)return;
    if(mode==='idle'){ready=load();return}
    if(mode==='poster'){fallback();return}
    if(mode!=='ready')return;
    document.documentElement.dataset.modelState=mode;
    if(studio.canvas.parentNode!==host)host.append(studio.canvas);
    host.classList.add('live');
    bind(host);
    studio.finish(paint);draw();observer.observe(host);
  }
  return {mount,poster,controls,hint,angleHint,setPaint,reset,turn,get name(){return colors[paint]},get loaded(){return ready}};
})();
