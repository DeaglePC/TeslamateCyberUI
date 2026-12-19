/* Fixed Shanghai local time. Minutes start at 00:00 on 9 Dec 2026.
   Fixture is independent of the user's account and the production store. */
const Sample = (() => {
  const names = { ifc:'上海国金中心', hub:'虹桥天地', park:'世纪公园', qtan:'前滩太古里', jz:'静安嘉里中心',
    xh:'徐家汇', zhang:'张江软件园', gd:'顾村公园', bx:'北外滩', museum:'西岸美术馆' };
  const days = ['周三','周四','周五','周六','周日','周一','周二'];
  const now = 6 * 1440 + 18 * 60 + 40;
  const activities = [
    // day, time, duration, kilometers, SOC drop, destination, top speed (km/h)
    [9,'07:28',56,42.8,10,'gd',94], [9,'17:42',52,36.2,9,'ifc',88],
    [10,'08:14',38,25.6,6,'hub',90], [10,'17:04',32,20.4,5,'ifc',81],
    [10,'19:15',190,0,-38,'ifc','AC',18.24],
    [11,'08:19',80,52.8,14,'zhang',96], [11,'16:52',28,16.4,4,'ifc',65],
    [12,'09:18',111,108.8,28,'gd',116], [12,'15:11',66,46,12,'ifc',81],
    [12,'18:33',42,0,-62,'ifc','DC',58.80],
    [13,'10:21',48,29.6,7,'museum',84], [13,'17:24',33,21.4,5,'ifc',75],
    [14,'08:20',44,28.6,7,'qtan',87], [14,'18:58',41,22.8,6,'ifc',74],
    [15,'08:12',37,22.4,6,'xh',81], [15,'12:38',32,19.8,5,'hub',90],
    [15,'15:50',42,24.2,6,'ifc',87], [15,'16:40',120,0,-24,'ifc','AC',11.52]
  ];
  const pad = n => String(n).padStart(2,'0');
  const hm = t => pad(Math.floor(t % 1440 / 60)) + ':' + pad(Math.floor(t%60));
  const date = t => 9 + Math.floor(t/1440);
  const time = (d,s) => (d - 9) * 1440 + Number(s.slice(0,2))*60 + Number(s.slice(-2));
  function make(mode) {
    const low = mode === 'low', tiny = mode === 'tiny', empty = mode === 'empty';
    let soc = 78, start = tiny ? 'hub' : 'ifc';
    const events = [];
    activities.forEach(([day,at,min,km,drop,to,peak,cost],i) => {
      if (empty || (low && i===17) || (tiny && i!==16)) return;
      if (low && day===12 && drop<0) {drop=-30; min=22; cost=28.45;}
      const begin=time(day,at), end=begin+min;
      const type=km ? 'drive' : 'charge', kwh = Math.abs(drop)*0.6;
      const active= i===17 && mode!=='parked';
      events.push({ id:i,type,day,begin,end,min,km,from:start,to,peak,cost,kwh,
        before:soc,after:soc-drop,active,eff:km?Math.round(kwh*1000/km):null });
      soc-=drop; start=to;
    });
    const current=events.at(-1);
    const charging=!!current?.active;
    const power=charging?current.kwh*60/current.min:null;
    // This value represents the optional timeToFullCharge supplied by the car.
    // Never infer a target percentage or an ETA from the battery level alone.
    const minutesRemaining=charging&&mode!=='noEta'?140:null;
    const eta=minutesRemaining!=null?hm(now+minutesRemaining):null;
    return {soc:empty ? null : soc,km:empty ? null : soc*5, events,charging, current,low,empty,power,eta,
      charge:events.filter(e=>e.type==='charge').at(-1),drive:events.filter(e=>e.type==='drive').at(-1),
      odometer:16842.6, now, mode, place:'ifc', cabin:22, outside:12 };
  }
  function summary(items) {
    const sum=k=>items.reduce((val,row)=>val+row[k],0);
    const km=sum('km'), kwh=sum('kwh');
    return {count:items.length, km, kwh, min:sum('min'),eff:km ? Math.round(kwh*1000/km) : null,
      cost:items.length && items.every(e=>e.cost!=null)?sum('cost'):null};
  }
  function history(data,span) {
    const base=span===1?now-1440:0, points=[];
    const events=data.events.filter(e=>e.end>=base);
    if (!events.length) return [];
    const put=(x,y)=>{ if (x>=base && x<=now) points.push([x,y]); };
    if (data.mode!=='tiny') put(base,events[0].before);
    for (const e of events) {
      put(e.begin,e.before);
      if (e.peak==='DC') put(e.begin+Math.floor(e.min*0.6),Math.round(e.before+(e.after-e.before)*.78));
      put(e.end,e.after);
    }
    if(points.at(-1)[0]<now) put(now,data.soc);
    return points;
  }
  return {make,summary,history,names,days,now,hm,date,time,pad};
})();
