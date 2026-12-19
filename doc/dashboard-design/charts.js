/* Drawing functions share a single time scale for the SOC line and activity strip.
   Read-only sample map tiles are local. Paths are illustrative, not telemetry. */
const Graphics = (() => {
  const specs = [];
  const fmt=(x,n=0)=>new Intl.NumberFormat('zh-CN',{maximumFractionDigits:n}).format(x);
  const xy=([x,y])=>x.toFixed(2)+' '+y.toFixed(2);
  function reset(){specs.length=0}

  // Detail charts have regularly spaced samples. A horizontal tangent at
  // each reversal keeps interpolated speed, power and SOC inside their range.
  function detailPath(samples){
    const slope=samples.slice(1).map(([x,y],i)=>{
      const [u,v]=samples[i];
      return x>u?(y-v)/(x-u):0;
    });
    const tangent=samples.map((_,i)=>{
      const a=slope[i-1],b=slope[i];
      if(!i)return b;
      if(i===slope.length)return a;
      return a*b>0?2*a*b/(a+b):0;
    });
    let path='M'+xy(samples[0]);
    for(let i=1;i<samples.length;i++){
      const [x,y]=samples[i-1],[u,v]=samples[i],dx=(u-x)/3;
      const left=[x+dx,y+dx*tangent[i-1]],right=[u-dx,v-dx*tangent[i]];
      path+=` C${xy(left)} ${xy(right)} ${xy(samples[i])}`;
    }
    return path;
  }

  // A trip can be narrower than the stroke in the weekly view. Round only the
  // elbows, in screen pixels, without averaging SOC or changing the time scale.
  function batteryPath(samples,radius){
    const mid=([x,y],[u,v])=>[(x+u)/2,(y+v)/2];
    function toward([x,y],[u,v]){
      const dx=u-x,dy=v-y,length=Math.hypot(dx,dy);
      const fraction=length?Math.min(.5,radius/length):0;
      return [x+dx*fraction,y+dy*fraction];
    }
    const corners=samples.map((p,i)=>{
      if(!i||i===samples.length-1)return {at:xy(p),before:'',after:''};
      const left=toward(p,samples[i-1]),right=toward(p,samples[i+1]);
      // Split the quadratic in half so a colour change uses the same curve
      // on both sides of the joint. Neither cut can pass its edge midpoint.
      const a=mid(left,p),b=mid(p,right),at=xy(mid(a,b));
      return {at,before:` L${xy(left)} Q${xy(a)} ${at}`,after:` Q${xy(b)} ${xy(right)}`};
    });
    return (start=0,end=corners.length-1)=>{
      let d='M'+corners[start].at;
      for(let i=start;i<end;i++)d+=corners[i].after+(corners[i+1].before||' L'+corners[i+1].at);
      return d;
    };
  }

  function graph(info){
    const i=specs.push(info)-1;
    if(!info.points.length) return '<div class="nodata">暂无采样点</div>';
    const vals=info.points.map(p=>p[1]);
    const measured=vals.filter(value=>value!=null);
    if(!measured.length)return '<div class="nodata">此时段暂无数据</div>';
    const summary=info.title+'，最高 '+fmt(Math.max(...measured),2)+info.unit+'，最低 '+fmt(Math.min(...measured),2)+info.unit;
    return `<div class="graph ${info.kind||'line'}-chart" data-graph="${i}" role="slider" tabindex="0"
      aria-valuemin="0" aria-valuemax="${vals.length-1}" aria-valuenow="${vals.length-1}"
      aria-label="${summary}" aria-valuetext="${info.label(info.points.at(-1)[0])}，${vals.at(-1)==null?'暂无数据':fmt(vals.at(-1),2)+info.unit}" data-values="${vals.join(',')}">
      <svg aria-hidden="true"></svg><div class="scrub" hidden><i></i></div><div class="chart-tip" aria-hidden="true" hidden></div></div>`;
  }
  function paint(g){
    const cfg=specs[Number(g.dataset.graph)];
    if(!cfg||!g.clientWidth)return;
    const {points,kind,unit,from,to,events,labels}=cfg;
    const bars=kind==='bars',soc=kind==='soc',percent=unit==='%',compact=g.clientWidth<360;
    const w=g.clientWidth,h=g.clientHeight;
    const max=cfg.max||100;
    const l=compact?30:36,r=compact?9:14,t=10,b=h-(soc?47:28);
    const width=w-l-r;
    const x=v=>l+width*(v-from)/(to-from),y=v=>b-((v||0)/max)*(b-t);
    const tone='var(--'+(cfg.color||(soc?'energy':'accent'))+')';
    const svg=g.querySelector('svg');
    const parts=[];
    const text=(X,Y,label,align='middle',color='var(--muted)',size=11)=>`<text x="${X}" y="${Y}" text-anchor="${align}" fill="${color}" font-size="${size}">${label}</text>`;
    for(let i=0;i<=4;i++){
      const val=max*i/4;
      const Y=y(val);
      parts.push(`<path d="M${l} ${Y} H${w-r}" fill="none" stroke="var(--line)" ${i?'stroke-dasharray="3 4"':''}/>`);
      parts.push(text(l-7,Y+3.5,fmt(val,1)+(percent&&i===4?'%':''),'end','var(--muted)',10.5));
    }
    if(bars){
      const gap=width/points.length,bw=Math.min(54,gap*.52);
      points.forEach(([a,value],i)=>{
        const left=x(a)-bw/2,top=y(value),bh=b-top;
        const part=cfg.partial&&i===points.length-1;
        const col=value?tone:'var(--stroke)';
        const cap=Math.min(5,bh);
        parts.push(`<rect class="bar" x="${left}" y="${top}" rx="3" width="${bw}" height="${bh}" fill="${col}" fill-opacity="${part?'.26':'.81'}" ${part?'stroke="'+tone+'" stroke-dasharray="3 2"':''}/>`);
        if(value&&!part)parts.push(`<rect x="${left}" y="${top}" width="${bw}" rx="1.5" height="${cap}" fill="${tone}"/>`);
        if(!value)parts.push(`<path d="M${left} ${b-1}h${bw}" stroke="var(--stroke)" stroke-width="2"/>`);
      });
    }else{
      const id='fill-'+g.dataset.graph;
      const pts=points.map(([v,value])=>[x(v),y(value)]);
      const battery=soc?batteryPath(pts,Math.min(9,(b-t)*.08)):null;
      const line=soc?battery():detailPath(pts);
      const start=points[0][0],last=points.at(-1);
      parts.push(`<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="${tone}" stop-opacity=".235"/><stop offset="1" stop-color="${tone}" stop-opacity=".015"/></linearGradient></defs>
        <path class="chart-area" fill="url(#${id})" d="${line} V${b} H${x(start)} Z"/>
        <path class="chart-line" fill="none" stroke="${tone}" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.3" d="${line}"/>`);
      if(soc){
        // Keep the electrical trace continuous, and identify intervals of charging
        // using the same mint as the activity strip. Follow the DC taper sample too.
        for(const e of events){
          if(e.type!=='charge'||e.end<=from||e.begin>=to)continue;
          const first=points.findIndex(([time])=>time>=e.begin);
          const end=points.findLastIndex(([time])=>time<=e.end);
          if(first>=0&&end>first)parts.push(`<path class="charge-trace" fill="none" stroke="var(--charge)" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.7" d="${battery(first,end)}"/>`);
        }
        const pos=b+10;
        parts.push(`<rect rx="2.8" x="${x(start)}" width="${w-r-x(start)}" height="7" y="${pos}" fill="var(--track)"/>`);
        for(const e of events){
          if(e.end<=from || e.begin>=to)continue;
          const a=x(Math.max(e.begin,from)),z=x(Math.min(e.end,to)),len=z-a;
          const isCharge=e.type==='charge';
          parts.push(`<rect rx="${Math.min(1.7,len/2)}" fill="${isCharge?'var(--charge)':'var(--drive)'}" x="${a}" width="${len}" y="${pos-(isCharge?2:0)}" height="${isCharge?11:7}"/>`);
        }
      }
      const endpoint=soc&&events.some(e=>e.type==='charge'&&e.end===last[0])?'var(--charge)':tone;
      parts.push(`<circle fill="${endpoint}" stroke="var(--card)" stroke-width="2" cx="${x(last[0])}" cy="${y(last[1])}" r="4.6"/>`);
    }
    labels.forEach(([value,label],i)=>{
      const align=bars?'middle':i===0?'start':i===labels.length-1?'end':'middle';
      parts.push(text(x(value),h-5,label,align,'var(--muted)',compact?10:11))
    });
    svg.setAttribute('viewBox','0 0 '+w+' '+h);
    svg.innerHTML=parts.join('');
    const scrub=g.querySelector('.scrub'),tip=g.querySelector('.chart-tip');
    const map=g.closest('.detail-content.drive')?.querySelector('.map-art');
    const route=map?.querySelector('polyline'),marker=map?.querySelector('.route-point');
    const routeLength=route?.getTotalLength();
    let ix=points.length-1;
    function show(index){
      ix=Math.max(0,Math.min(points.length-1,index));
      const p=points[ix],xx=x(p[0]),yy=y(p[1]);
      g.setAttribute('aria-valuenow',ix);
      const val=p[1]==null?'暂无数据':fmt(p[1],2)+' '+unit;
      const event=events?.find(e=>p[0]>=e.begin&&p[0]<=e.end);
      const stamp=cfg.label(p[0])+(event?' · '+(event.type==='charge'?'充电':'驾驶'):'');
      g.setAttribute('aria-valuetext',stamp+'，'+val);
      if(marker&&route&&cfg.progress){
        const pt=route.getPointAtLength(cfg.progress[ix]*routeLength);
        marker.setAttribute('cx',pt.x);marker.setAttribute('cy',pt.y);
        marker.style.display='block';
      }
      scrub.hidden=false;tip.hidden=false;
      scrub.style.cssText=`left:${xx}px;top:${t}px;height:${b-t+(soc?19:0)}px;--hue:${event?.type==='charge'?'var(--charge)':tone};--py:${yy-t}px`;
      tip.innerHTML='<b>'+val+'</b><span>'+stamp+'</span>';
      const limit=w-tip.offsetWidth;
      tip.style.left=Math.max(0,Math.min(limit,xx+tip.offsetWidth+14>w?xx-tip.offsetWidth-10:xx+10))+'px';
      tip.style.top=Math.min(Math.max(0,yy-42),h-tip.offsetHeight)+'px';
    }
    function track(ev){
      const box=g.getBoundingClientRect();
      const px=(ev.clientX-box.left)*w/box.width;
      let closest=0;
      points.forEach(([a],i)=>{if(Math.abs(x(a)-px)<Math.abs(x(points[closest][0])-px))closest=i});
      show(closest);
    }
    g.onpointermove=track;g.onpointerdown=track;
    g.onpointerleave=e=>{if(e.pointerType==='mouse')hide()};
    g.onpointercancel=hide;g.onblur=hide;
    g.onfocus=()=>{if(g.matches(':focus-visible'))show(ix)};
    g.onkeydown=e=>{
      if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)){
        e.preventDefault(); show(e.key==='Home'?0:e.key==='End'?points.length-1:ix+(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1));
      }
      if(e.key==='Escape'&&!tip.hidden){e.stopPropagation();hide()}
    };
    function hide(){tip.hidden=true;scrub.hidden=true;if(marker)marker.style.display='none'}
  }
  function map({route='',zoom=1,expanded=false}={}){
    return `<div aria-hidden="true" class="map-art ${expanded?'expanded':''}" data-path="${route}" data-zoom="${zoom}"></div>`;
  }
  function paintMap(el){
    const w=el.clientWidth;
    let h=el.clientHeight;
    if(!w||!h)return;
    const route=el.dataset.path, local=!route;
    const {W,H,pin,labels,routes}=local?City.local:City.region;
    const theme=document.documentElement.dataset.theme;
    const url='assets/'+(local?'location':'region')+(theme==='light'?'-light':'')+'.webp';
    let cx,cy,scale,pathData;
    if(!local){
      pathData=routes[route];
      if(!pathData)pathData=routes[route.split('-').reverse().join('-')].slice().reverse();
      const xs=pathData.map(p=>p[0]),ys=pathData.map(p=>p[1]);
      const x0=Math.min(...xs),y0=Math.min(...ys),x1=Math.max(...xs),y1=Math.max(...ys);
      cx=(x0+x1)*.5;cy=(y0+y1)*.5;
      // Fit the entire trip at 1×. The local map bitmap must also cover the viewport.
      // A wide north–south trip needs extra height, while a tall dialog needs a cap.
      const panel=el.closest('.detail-map,.bigmap');
      const dx=Math.max(x1-x0,250),dy=Math.max(y1-y0,210);
      const inset=Math.min(60,w*.2);
      if(panel){
        panel.style.setProperty('--route-floor',Math.ceil(dy*w/W+72)+'px');
        panel.style.setProperty('--route-cap',Math.floor((w-inset*2)*H/dx)+'px');
        h=el.clientHeight;
      }
      scale=Math.min((w-inset*2)/dx,(h-72)/dy);
    }else{
      [cx,cy]=pin;
      scale=Math.max(w/W,h/H)*(el.classList.contains('expanded')?1:1.06)
    }
    const multi=Number(el.dataset.zoom);
    scale=Math.max(scale*multi,w/W,h/H);
    const short=local&&h<100&&el.closest('.location');
    const dx=Math.min(0,Math.max(w-W*scale,w*(short?.63:.5)-cx*scale));
    const dy=Math.min(0,Math.max(h-H*scale,h*(local?(h<145?.36:.43):.5)-cy*scale));
    const x=X=>dx+X*scale,y=Y=>dy+Y*scale;
    const coords=([X,Y])=>x(X).toFixed(1)+','+y(Y).toFixed(1);
    let markup=`<img alt="" draggable="false" src="${url}" style="width:${W*scale}px;height:${H*scale}px;left:${dx}px;top:${dy}px">`;
    // Reserve the part covered by the place name, the attribution and the fading background.
    const caption=el.parentElement.querySelector('.map-caption');
    const safeBottom=caption?h-caption.offsetHeight-3:h-14;
    const taken=[];
    for(const [X,Y,title] of labels){
      const xx=x(X),yy=y(Y);
      if(xx<26||xx>w-26||yy<15||yy>safeBottom||(local&&Math.hypot(xx-x(cx),yy-y(cy))<52))continue;
      if(xx>w-74&&yy<(el.classList.contains('expanded')?120:58))continue;
      if(pathData?.some(([X,Y])=>Math.abs(x(X)-xx)<31&&Math.abs(y(Y)-yy)<15))continue;
      if(taken.some(p=>Math.abs(p[0]-xx)<68&&Math.abs(p[1]-yy)<24))continue;
      markup+=`<span class="maptext" style="left:${xx}px;top:${yy}px">${title}</span>`;
      taken.push([xx,yy]);
    }
    if(local){
      markup+=`<b class="pin" style="left:${x(cx)}px;top:${y(cy)}px"><svg viewBox="0 0 24 24" width="19" height="19"><path fill="currentColor" d="M12 2 21 22 12 18 3 22Z"/></svg></b>`;
    } else {
      const points=pathData.map(coords).join(' ');
      const ends=[pathData[0],pathData.at(-1)].map((a,i)=>`<g transform="translate(${coords(a)})"><circle r="10" fill="var(--card)" stroke="${i?'var(--accent)':'var(--ink2)'}" stroke-width="2"/><text fill="var(--ink)" text-anchor="middle" font-size="10" y="3.6">${i?'终':'起'}</text></g>`);
      markup+=`<svg width="100%" height="100%" style="position:absolute;inset:0">
      <g fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="${points}" stroke="var(--card)" stroke-width="7"/><polyline points="${points}" stroke="var(--route)" stroke-width="3.5"/></g>${ends.join('')}
      <circle class="route-point" r="6" fill="var(--accent)" stroke="var(--card)" stroke-width="2.5" style="display:none"/></svg>`;
      const controls=el.parentElement.querySelector('.grow-icon,.zoom');
      if(controls){
        const blocked=pathData.some(([X,Y])=>x(X)>w-controls.offsetWidth-28&&y(Y)<controls.offsetHeight+28);
        controls.style.right=blocked?'auto':'';
        controls.style.left=blocked?'12px':'';
      }
    }
    if(!el.classList.contains('expanded')||multi<=1){
      el.innerHTML=markup;
      return;
    }
    // Pan the bitmap and its annotations together. Bounds prevent exposing empty space.
    el.innerHTML='<div class="map-canvas">'+markup+'</div>';
    const canvas=el.firstElementChild;
    let tx=0,ty=0,drag;
    function move(x,y){
      tx=Math.min(-dx,Math.max(w-W*scale-dx,x));
      ty=Math.min(-dy,Math.max(h-H*scale-dy,y));
      canvas.style.transform='translate('+tx+'px,'+ty+'px)';
    }
    el.tabIndex=0;
    el.removeAttribute('aria-hidden');
    el.setAttribute('role','group');
    el.setAttribute('aria-label','放大后的地图，可用方向键平移');
    el.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return;
      const factor=w/el.getBoundingClientRect().width;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,tx,ty,factor};
      el.setPointerCapture(e.pointerId);
    };
    el.onpointermove=e=>{
      if(drag?.id===e.pointerId)move(drag.tx+drag.factor*(e.clientX-drag.x),drag.ty+drag.factor*(e.clientY-drag.y));
    };
    el.onlostpointercapture=()=>{drag=null};
    el.onkeydown=e=>{
      const delta={ArrowLeft:[36,0],ArrowRight:[-36,0],ArrowUp:[0,36],ArrowDown:[0,-36]}[e.key];
      if(delta){e.preventDefault();move(tx+delta[0],ty+delta[1])}
      if(e.key==='Home'){e.preventDefault();move(0,0)}
    };
    el.ondblclick=()=>move(0,0);
  }
  function draw(root=document){
    root.querySelectorAll('.map-art').forEach(paintMap);
    root.querySelectorAll('.graph').forEach(paint);
  }
  function hideTips(){
    document.querySelectorAll('.chart-tip,.scrub').forEach(el=>el.hidden=true);
    document.querySelectorAll('.route-point').forEach(el=>el.style.display='none');
  }
  return {reset,graph,map,draw,hideTips};
})();
