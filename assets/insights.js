"use strict";
window.petInsightsPanel = function ({api, el, badge, art, src, projects, openProject}) {
  const $=id=>document.getElementById("pi-"+id);
  const names={local:"本机档案",classPublic:"Class 公开榜",classroom:"Class 我的作品",academy:"幻兽学院"};
  const series={dreamy:"梦幻",cosmic:"星空",mythology:"神话","hot-blooded":"热血"};
  const metricNames=()=>current()?.metrics||{};
  const stages={draft:"草稿",pending:"审核中",preview:"预览",published:"已通过",rejected:"已退回",withdrawn:"已撤回"};
  const issueNames={image:"图片或显示",interaction:"互动或进化",source:"来源或版权",other:"其他"};
  const issueStates={open:"待处理",reviewing:"跟进中",resolved:"已处理",dismissed:"已说明"};
  const count=v=>Number.isSafeInteger(v)?v.toLocaleString("zh-CN"):"未提供";
  const when=v=>v?new Date(v).toLocaleString("zh-CN",{hour12:false}):"未提供";
  const div=cls=>el("div",null,{class:cls});
  const note=text=>el("p",text,{class:"pi-muted"});
  const tabSize=8;
  let platform="local", selected=null, page=0, visible=false, session=0, busy=false;
  let snapshots={}, archive=null, timer, days=30;
  let statusFilter="all", movement="all", byline="";
  const isPublic=()=>platform==="classPublic";
  const request=(action,body={},channel=platform)=>api("/api/insights/v1/"+action,channel==="classPublic"?
    {platform:"classroom",audience:"public",...(action==="history" && body.until?{until:body.until}:{})}:{platform:channel,...body});
  const button=(text,fn,cls="secondary")=>{
    const b=el("button",text,{type:"button",class:cls});
    b.onclick=fn;
    return b;
  };
  function say(text,bad=false){
    $("note").textContent=text;
    $("note").className=bad?"pi-error":"";
  }
  function details(label,...content) {
    const box=el("details");
    box.append(el("summary",label),...content);
    return box;
  }
  function pairs(values) {
    const list=el("dl");
    for(const [key,val] of values) list.append(el("dt",key),el("dd",val||"未提供"));
    return list;
  }
  function metricCards(values) {
    const list=div("pi-metrics");
    for(const [label,n] of values) {
      const part=div("pi-number");
      part.append(el("span",label),el("strong",count(n)));
      list.append(part);
    }
    return list;
  }
  function picture(p,row) {
    const a=p && art(p);
    // A thumbnail from an earlier edition must never stand in for a pending draft.
    const remote=isPublic()?row.thumbnail:comparing() && comparison(row)==="live" && publicMatch(row).thumbnail;
    const img=el("img",null,{alt:(row.name||"宠物")+" 形象",referrerpolicy:"no-referrer",
      loading:"lazy",src:remote || (a?src(p,a):"/logo.svg")});
    img.addEventListener("error",()=>{img.src="/logo.svg";},{once:true});
    return img;
  }
  const current=()=>archive?null:snapshots[platform];
  const local=()=>platform==="local";
  const isClass=()=>isPublic() || platform==="classroom";
  const publicState=row=>row.visibility==="preview"?"preview":row.live===true?"live":"check";
  const publicLabels={all:"全部",live:"已上架",preview:"公开预览",check:"上架待核对"};
  const project=row=>local()?row:row?.localId && projects().find(p=>p.id===row.localId);
  function state(row,site=platform) {
    if(site==="local"){
      if(row.status!=="published") return "制作中";
      return row.published?.mediaMode==="image-first" ? "图片已入库" : "本机已入库";
    }
    if(site==="classPublic") return publicLabels[publicState(row)];
    if(site==="academy") return row.visibility==="preview"?"预览":"目录可见";
    if(row.visibility==="published" && row.live===true) return "当前版已上架";
    return (stages[row.review]||"状态待核对")+(row.visibility==="published"?" · 有公开版":"");
  }
  // Only observe the local, short-lived window status. A single explicit click
  // arms one read. Never poll the remote site, even while a login is pending.
  let loginPhase="closed", waitUntil=0, watcher, watchId=0;
  function stopWatch() {
    watchId++;
    clearTimeout(watcher);
    waitUntil=0;
  }
  async function checkWindows() {
    if(!visible || busy) return;
    clearTimeout(watcher);
    const id=++watchId;
    const targets=["academy","classroom"].filter(k=>k===platform || snapshots[k]);
    let refresh=false, auto=false;
    await Promise.all(targets.map(async target=>{
      const snap=snapshots[target];
      const info=await request("progress",{run:snap?.run},target).catch(()=>null);
      if(id!==watchId || !visible || busy) return;
      if(snap && !info?.current) {
        delete snapshots[target];
        refresh=true;
        if(target===platform) {
          selected=null; statusFilter="all"; movement="all"; page=0;
          $("search").value="";setOrder();
          say(info?"连接或账号已变化，已隐藏上次读数。":"无法核对本机连接，已隐藏上次读数。",true);
        }
      }
      if(target!==platform) return;
      const phase=info?.connection||"closed";
      if(loginPhase!==phase){loginPhase=phase;refresh=true;}
      if(!waitUntil) return;
      if(!info || phase==="closed" || Date.now()>=waitUntil) {
        say(!info?"本机连接中断，已停止等待。":phase==="closed"?
          "登录窗口已关闭，未发起读取。":"已停止等待。登录后可手动读取。");
        waitUntil=0;refresh=true;
      } else auto=phase==="detected" || phase==="verified";
    }));
    if(id!==watchId || !visible || busy) return;
    if(auto) return action("collect");
    if(refresh) render();
    if(waitUntil) watcher=setTimeout(checkWindows,1500);
  }
  window.addEventListener("focus",checkWindows);
  function choose(next,focusId=null) {
    if(busy) return;
    stopWatch();
    loginPhase="closed";
    archive=null; platform=next; statusFilter="all"; page=0; selected=focusId; $("search").value=local()?"":focusId||""; say("");
    movement="all";byline="";
    setOrder();
    render(focusId);
    checkWindows();
  }
  function setOrder(preserve) {
    const sort=$("sort"), selected=preserve?sort.value:"";
    const fields=Object.entries(metricNames());
    const options=local()?[["time","最近更新"],["name","名称排序"],["versions","版本最多"]]:
      [["time",isPublic()?"最近更新":"平台顺序"],["name","名称排序"],...fields.map(([k,name])=>[k,name+"排行"])];
    if(current()?.sample?.from) for(const [key,name] of fields)
      options.push(["net-"+key,name+"净变化"]);
    sort.replaceChildren(...options.map(([value,text])=>el("option",text,{value})));
    if(options.some(([value])=>value===selected)) sort.value=selected;
    else if(isPublic() && fields.length) sort.value=fields[0][0];
  }
  function forget() {
    stopWatch();
    clearTimeout(timer);
    snapshots={};archive=null;byline="";
    $("authors").replaceChildren();
    $("movement").replaceChildren();
    $("source").replaceChildren();
    $("results").replaceChildren();
    $("detail").replaceChildren();
    $("search").value="";
    $("pages").replaceChildren();
    say("");
  }
  function expire() {
    clearTimeout(timer);
    // Reading a public listing must never extend the lifetime of private data.
    const first=Math.min(Date.now(),...Object.values(snapshots).map(s=>Date.parse(s.at)));
    timer=setTimeout(()=>{
      session++;busy=false;forget();
      if(visible){choose("local");say("已清除本页的平台数据。需要时可重新读取。");}
    },Math.max(0,first+15*60*1000-Date.now()));
  }
  async function action(kind,body={},target=platform) {
    if(busy) return;
    stopWatch();
    const ticket=session;
    busy=true;
    const active=platform, previous=snapshots[target];
    const readingPublic=target==="classPublic";
    if(kind==="collect" && !readingPublic) delete snapshots[target];
    say(({feedback:"正在读取学院反馈…",history:"正在读取本机记录…",open:"正在打开官方登录窗口…",collect:"正在读取平台数据…",link:"正在保存本机关联…",clear:"正在清除当前视图…"})[kind]);
    render();
    let polling=false;
    const monitor=kind==="collect" && setInterval(async()=>{
      if(polling) return;
      polling=true;
      try {
        const p=await request("progress",{},target);
        if(session===ticket && busy && active===platform && p.state==="reading" && p.total)
          say("正在读取 "+p.done+" / "+p.total+" 份作品");
      } catch {} finally {polling=false;}
    },1600);
    try {
      const result=await request(kind,body,target);
      if(ticket!==session || !visible) return;
      if(kind==="history") {
        archive={...result,from:archive?.from};
        say("");
      } else if(kind==="collect"){
        if(readingPublic && previous?.anchor>0) {
          const keep=result.comparisons.findIndex(item=>item.from===previous.sample.from);
          if(keep>0) applyAnchor(result,keep);
        }
        snapshots[target]=result;
        if(!readingPublic) loginPhase="verified";
        if(active===target && previous?.run!==result.run) {
          setOrder(!!previous);
          page=0;selected=null;statusFilter="all";movement="all";
          $("search").value="";
        }
        expire();
        const msg=readingPublic?(previous?.run===result.run?"一分钟内复用上次公开读数。":""):
          "已读取 "+result.rows.length+" 份作品，仅保留本机统计快照。";
        say(result.feedbackError||msg,!!result.feedbackError);
      } else if(kind==="feedback"){
        if(result.run!==previous.run) throw Error("请重新读取学院目录");
        previous.feedback=result.feedback;
        previous.feedbackAt=result.at;
        say("反馈更新于 "+when(result.at)+"，保留原作品读数。");
      } else if(kind==="link"){
        const row=current().rows.find(x=>x.id===result.workId);
        row.localId=result.localId; row.link=result.link;
        say(row.localId?"已关联本机档案，平台作品未改动。":"已解除关联，原作品仍然保留。");
      } else if(kind==="clear"){
        delete snapshots[target]; selected=null;statusFilter="all";movement="all";byline="";
        say(isPublic()?"已清除本页公开榜。":isClass()?"已清除本页数据。原发布中心的登录窗口保持打开。":"已关闭学院登录窗口。");
        if(!isClass()) loginPhase="closed";
      } else if(kind==="open") {
        loginPhase="waiting";
        waitUntil=Date.now()+2*60*1000;
        say("请在官方窗口登录。两分钟内识别到登录后只读取一次。");
      }
    } catch(e) {
      if(ticket===session){
        if(kind==="feedback" && previous) previous.feedback=null;
        say(e.message+(previous && readingPublic && kind==="collect"?" 仍显示上次公开读数。":""),true);
      }
    } finally {
      clearInterval(monitor);
      if(ticket===session){
        busy=false;render();
        if(kind==="history" && body.until)
          $("source").querySelector('[aria-label="终点"]')?.focus({preventScroll:true});
        if(kind==="open" && waitUntil) watcher=setTimeout(checkWindows,1200);
        else if(kind==="feedback") checkWindows();
        else if(!readingPublic && kind==="collect" && !current()) checkWindows();
      }
    }
  }
  const compareLabels={all:"全部",live:"当前版在架",other:"另有公开版",preview:"公开预览",
    absent:"榜中未见",check:"需核对"};
  const comparing=()=>platform==="classroom" && !!snapshots.classPublic && !!snapshots.classroom;
  const publicMatch=row=>snapshots.classPublic.rows.find(pub=>pub.id===row.id);
  function comparison(row) {
    const pub=publicMatch(row);
    if(!pub) return "absent";
    if(pub.visibility!==row.visibility) return "check";
    if(pub.visibility==="preview") return "preview";
    if(!pub.live || row.live==null) return "check";
    return row.live?"live":"other";
  }
  function statusChoices(rows,labels,check) {
    const filters=div("pi-status");
    const counts={all:rows.length};
    for(const row of rows){
      const key=check(row);
      counts[key]=(counts[key]||0)+1;
    }
    if(!counts[statusFilter]) statusFilter="all";
    for(const [key,label] of Object.entries(labels)) {
      if(key!=="all" && !counts[key]) continue;
      const tab=button(label+" "+count(counts[key]),()=>{
        statusFilter=key; page=0; selected=null;
        for(const other of filters.children) other.setAttribute("aria-pressed",String(tab===other));
        list();
      });
      tab.setAttribute("aria-pressed",String(statusFilter===key));
      filters.append(tab);
    }
    return filters;
  }
  // This is a grouping of the current public byline, not an account lookup.
  // Never extrapolate missing counters or assign a project's previous author.
  function authorBoard(s) {
    const groups=new Map();
    for(const row of s.rows) {
      if(!row.author) continue;
      if(!groups.has(row.author)) groups.set(row.author,[]);
      groups.get(row.author).push(row);
    }
    if(!groups.size) return null;
    const data=[...groups].map(([author,works])=>{
      const item={author,works:works.length,matched:{}};
      for(const k of Object.keys(s.metrics)) {
        const sum=values=>{
          const n=values.reduce((a,b)=>a+b,0);
          return values.length && Number.isSafeInteger(n)?n:null;
        };
        const vals=works.map(w=>w.values[k]);
        item[k]=vals.every(Number.isSafeInteger)?sum(vals):null;
        const diffs=works.map(w=>w.change?.delta[k]).filter(Number.isSafeInteger);
        item.matched[k]=diffs.length;
        item["net-"+k]=sum(diffs);
      }
      return item;
    });
    const head=div("pi-leaders-head"), board=div("pi-leaders"), pager=div("pi-leaders-page");
    const order=el("select",null,{"aria-label":"署名排行指标"});
    for(const [key,name] of Object.entries(s.metrics)) {
      order.append(el("option",name+"总数",{value:key}));
      if(s.sample.from) order.append(el("option",name+"净变化",{value:"net-"+key}));
    }
    order.append(el("option","作品数量",{value:"works"}));
    if(s.leaderMetric) order.value=s.leaderMetric;
    const pageSize=5;
    let start=0;
    const block=details("公开署名排行 · "+count(groups.size)+" 组",head,board,pager,
      note("按本次公开署名汇总，含公开预览。同名可能是不同作者。总数缺一项则显示未提供，净变化只计算两次都有读数的作品。"));
    block.className="pi-leaderboard";
    block.open=!!s.leaderOpen;
    block.ontoggle=()=>{s.leaderOpen=block.open;};
    head.append(note("点署名查看该组全部作品，同时清除其他筛选。"),order);
    function showWorks(item) {
      byline=item.author; page=0; selected=null; movement="all"; statusFilter="all";
      $("search").value="";
      $("sort").value=order.value==="works"?"time":order.value;
      s.leaderOpen=false;
      render();
      const selector=$("authors").querySelector("select");
      selector.focus({preventScroll:true});
      selector.scrollIntoView({block:"nearest"});
    }
    function paint() {
      board.replaceChildren();pager.replaceChildren();
      const k=order.value, net=k.startsWith("net-"), metric=k.replace(/^net-/,"");
      const score=item=>item[k]??-Infinity;
      data.sort((a,b)=>score(b)-score(a) || a.author.localeCompare(b.author,"zh-CN"));
      const cap=Math.max(1,...data.map(item=>Math.abs(item[k]??0)));
      let rank=0;
      for(let i=0;i<Math.min(data.length,start+pageSize);i++) {
        const item=data[i], value=item[k];
        if(i===0 || score(item)!==score(data[i-1])) rank=i+1;
        if(i<start) continue;
        const entry=button(null,()=>showWorks(item),"pi-leader");
        const desc=div("pi-leader-label"), track=div("pi-meter"), fill=el("i");
        const context=net?count(item.matched[metric])+" / "+item.works+" 份可比":
          k==="works"?"爱心 "+count(item.support)+" · 预约 "+count(item.reservations):item.works+" 份作品";
        desc.append(el("strong",item.author),el("small",context));
        fill.style.width=(100*Math.abs(value??0)/cap)+"%";
        if(value<0) fill.className="down";
        track.append(fill);
        entry.append(el("b",value==null?"—":String(rank)),desc,track,
          net?changeText(value):el("strong",count(value)));
        board.append(entry);
      }
      if(data.length<=pageSize) return;
      const turn=step=>{start+=step*pageSize;paint();board.firstElementChild.focus({preventScroll:true});};
      const prev=button("上一组",()=>turn(-1)),next=button("下一组",()=>turn(1));
      prev.disabled=!start;next.disabled=start+pageSize>=data.length;
      pager.append(prev,el("span",String(1+start/pageSize)+" / "+Math.ceil(data.length/pageSize)),next);
    }
    order.onchange=()=>{s.leaderMetric=order.value;start=0;paint();};
    paint();
    return block;
  }
  function saveTotals(data) {
    // All cells after the fixed header are server-validated dates or counts.
    const fields=Object.keys(data.metrics);
    const lines=[["Class 公开榜采集时间 (UTC)","公开作品数",...Object.values(data.metrics)]];
    for(const item of data.readings)
      lines.push([item.at,item.count,...fields.map(k=>item.totals?.[k]??"")]);
    const csv=lines.map(line=>line.join(",")).join("\r\n")+"\r\n";
    const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
    const link=el("a",null,{href:url,download:"Class-公开榜-"+data.readings.at(-1).at.slice(0,10)+".csv"});
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function historyView(box,data) {
    const {readings:points,metrics,comparisons}=data;
    const fields=Object.keys(metrics);
    const head=div("pi-source"), copy=div("pi-copy"), controls=div("pi-controls");
    const title=div("pi-login");
    title.append(el("strong","Class 公开榜 · 本机记录"),el("span","离线查看",{class:"pi-session"}));
    copy.append(title,note(points.length?"最近采集于 "+when(points.at(-1).at)+" · "+points.length+" 次记录":
      "这台电脑还没有记录。读取一次公开榜后，就可以离线回看。"));
    controls.append(button("返回公开榜",()=>{archive=null;say("");render();}));
    if(points.length) controls.append(button("导出汇总 CSV",()=>saveTotals(data)));
    head.append(copy,controls);
    box.append(head);
    if(!points.length) return;
    const end=points.find(p=>p.at===data.at);
    const sample=comparisons.find(c=>c.from===data.from) || comparisons.at(-1);
    const segment=div("pi-period");
    const picker=(title,items,value,onChange)=>{
      const label=el("label",title);
      const menu=el("select",null,{"aria-label":title});
      for(const at of items) menu.append(el("option",when(at),{value:at}));
      menu.value=value;
      menu.disabled=busy || items.length<2;
      menu.onchange=()=>onChange(menu.value);
      label.append(menu);
      return label;
    };
    if(sample) segment.append(picker("起点",comparisons.map(p=>p.from),sample.from,at=>{
      data.from=at;
      source();
      $("source").querySelector('[aria-label="起点"]').focus({preventScroll:true});
    }));
    const available=points.filter(p=>p.totals).map(p=>p.at);
    segment.append(picker("终点",[...available].reverse(),end.at,until=>action("history",{until})));
    if(!sample) segment.append(note(available.length>1?"选一个更晚的终点来比较两次记录。":"再采集一次完整读数后可查看变化。"));
    box.append(segment);
    const summary=div("pi-interval");
    summary.setAttribute("aria-live","polite");
    const breakdown=(...items)=>{
      const info=note("");
      for(const value of items) info.append(el("span",value));
      return info;
    };
    const works=div("pi-stat");
    works.append(el("span","公开作品"),el("strong",count(end.count)),sample?
      breakdown("两次共有 "+count(sample.matched),"新出现 "+count(sample.entered),"未见 "+count(sample.missing)):note("本次记录"));
    summary.append(works);
    for(const key of fields) {
      const card=div("pi-stat");
      const c=sample?.counters[key];
      card.append(el("span",sample?metrics[key]+"净变化":metrics[key]+"总数"));
      if(c) {
        card.append(changeText(c.net),breakdown("可比 "+count(c.matched)+" 份","增加 "+count(c.increased),"减少 "+count(c.decreased)));
      } else card.append(el("strong",count(end.totals[key])));
      summary.append(card);
    }
    box.append(summary);
    if(sample) box.append(note("净变化只统计两次都有读数的同一作品。新出现和未见仅表示公开榜名单有变。"));
    const table=el("table",null,{class:"pi-samples","aria-label":"历次公开榜总数"});
    const headRow=table.createTHead().insertRow();
    for(const label of ["采集时间","作品",...Object.values(metrics)]) headRow.append(el("th",label,{scope:"col"}));
    const body=table.createTBody();
    for(const item of [...points].reverse()) {
      const row=body.insertRow();
      const label=item===end?"终点":item.at===sample?.from?"起点":!item.totals?"仅汇总":"";
      const time=el("th",null,{scope:"row"});
      if(label) time.append(el("span",label,{class:"pi-mark"}));
      time.append(el("time",when(item.at),{datetime:item.at}));
      row.append(time);
      if(item===end || item.at===sample?.from) row.className="pi-picked";
      for(const n of [item.count,...fields.map(k=>item.totals?.[k])]) row.append(el("td",count(n)));
    }
    const list=div("pi-samples-wrap");
    list.append(table);
    box.append(list,note("时间按本机显示，导出使用 UTC。仅含公开榜汇总，未提供的数字留空。"));
  }
  function catalog(box,s) {
    const intro=div("pi-source"), copy=div("pi-copy"), controls=div("pi-controls");
    copy.append(el("strong","班级宠物园 · 全站公开作品"),
      note(s?"更新于 "+when(s.at)+" · 爱心和预约按作品累计":"无需登录，按爱心或预约查看公开作品。"));
    controls.append(button(s?"更新公开榜":"读取公开榜",()=>action("collect"),"primary"));
    controls.append(button("本机记录",()=>action("history")));
    if(s) controls.append(button("清除显示",()=>action("clear")));
    intro.append(copy,controls);
    box.append(intro);
    if(!s) return;
    const total=key=>s.rows.every(r=>r.values[key]!=null)?
      s.rows.reduce((sum,row)=>sum+row.values[key],0):null;
    box.append(metricCards([["公开作品",s.rows.length],["已上架",s.rows.filter(r=>publicState(r)==="live").length],
      ["作品爱心",total("support")],["作品预约",total("reservations")]]),
      statusChoices(s.rows,publicLabels,publicState));
  }
  const signed=n=>n==null?"无对照":(n>0?"+":"")+countAbs(n);
  const timing=iso=>new Date(iso).toLocaleString("zh-CN",{
    month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false});
  function changeText(value) {
    return el("span",signed(value),{class:"pi-delta "+(value>0?"pi-gain":value<0?"pi-loss":"")});
  }
  function applyAnchor(s,index) {
    s.anchor=index;
    s.sample=s.comparisons[index];
    s.rows.forEach(row=>{row.change=row.trace[index];});
  }
  function anchorControl(s) {
    const label=el("label","对照起点",{class:"pi-anchor"});
    const menu=el("select",null,{"aria-label":"对照起点"});
    s.comparisons.forEach(({from},index)=>{
      menu.append(el("option",(index===0?"上次 · ":"")+timing(from),{value:from}));
    });
    menu.value=s.sample.from;
    menu.onchange=()=>{
      applyAnchor(s,menu.selectedIndex);
      movement="all";page=0;
      source();readings();list();
      $("source").querySelector(".pi-anchor select")?.focus({preventScroll:true});
    };
    label.append(menu);
    return label;
  }
  function appendAuthors() {
    if(!isPublic()) return;
    const board=authorBoard(current());
    if(board) $("source").append(board);
  }
  function readings() {
    const s=current();
    if(!s?.sample) return;
    const stats=s.sample;
    const block=div("pi-observation");
    if(!stats.from) {
      block.append(note("已记录首次读数。下次更新可查看新出现的作品和反馈变化。"));
      $("source").append(block);
      appendAuthors();
      return;
    }
    const keys=Object.keys(metricNames());
    const changes=div("pi-summary-line");
    changes.append(s.comparisons.length>1?anchorControl(s):el("strong","较 "+timing(stats.from)),
      el("span","新出现 "+count(stats.entered)),
      el("span","本次未见 "+count(stats.missing)));
    for(const key of keys) {
      const stat=stats.counters[key], item=el("span",metricNames()[key]+"净变化 ");
      item.append(changeText(stat.net));
      changes.append(item);
    }
    const history=div("pi-log");
    const header=el("div");
    for(const title of ["读取时间","作品","新出现 / 未见",...keys.map(k=>metricNames()[k]+"变化")])
      header.append(el("strong",title));
    history.append(header);
    for(const record of [...s.readings].reverse()){
      const line=el("div");
      line.append(el("time",when(record.at),{datetime:record.at}),el("span",count(record.count)),
        el("span",record.from?count(record.entered)+" / "+count(record.missing):"基准读数"));
      for(const k of keys) line.append(changeText(record.counters?.[k]?.net));
      history.append(line);
    }
    const detail=details("采集记录 · "+s.readings.length,
      note("对照起点和本次都可见的作品有 "+count(stats.matched)+" 份。只比较同一作品两次都有的读数，新出现不等于新上架，未见不等于删除。"),
      ...keys.map(k=>{
        const c=stats.counters[k];
        return note(metricNames()[k]+"可比 "+count(c.matched)+" 份，增加 "+count(c.increased)+" 份，减少 "+count(c.decreased)+" 份。");
      }),note("以下每行与当时的上次读取相比。仅保留完整作品读数的时间点可以选为对照起点。"),history);
    block.append(changes,detail);
    $("source").append(block);
    appendAuthors();
  }
  function moved(row,filter) {
    if(filter==="all") return true;
    if(!row.change) return false;
    if(filter==="entered") return row.change.entered;
    return Object.values(row.change.delta).some(v=>filter==="up"?v>0:v<0);
  }
  function filters(rows,links) {
    const bar=$("movement");
    bar.replaceChildren();
    const options=local()?[["all","全部档案"],["classroom","关联 Class"],["academy","关联学院"],["both","两站关联"]]:
      [["all","不限"],["entered","新出现"],["up","有增长"],["down","有下降"]];
    bar.hidden=local()?!links.size:!current()?.sample?.from;
    if(bar.hidden) {movement="all";return rows;}
    const keep=(row,key)=>local()?mapped(links.get(row.id),key):moved(row,key);
    for(const [id,label] of options){
      const n=rows.filter(r=>keep(r,id)).length;
      const control=button(label+" "+count(n),()=>{
        movement=id;page=0;selected=null;list();
        bar.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
      });
      control.disabled=id!=="all" && n===0 && movement!==id;
      control.setAttribute("aria-pressed",String(id===movement));
      bar.append(control);
    }
    return rows.filter(row=>keep(row,movement));
  }
  function source() {
    const box=$("source"), s=current();
    box.replaceChildren();
    if(local()) return;
    if(isPublic()) return archive?historyView(box,archive):catalog(box,s);
    const intro=div("pi-source"), copy=div("pi-copy"), controls=div("pi-controls");
    const heading=div("pi-login");
    const connected=loginPhase==="detected" || loginPhase==="verified";
    const mode=s?"verified":waitUntil?"waiting":loginPhase;
    const label={closed:"未连接",waiting:waitUntil?"等待登录":"窗口已打开",
      detected:"待验证",verified:"已验证",expired:"请重新登录"}[mode];
    heading.append(el("strong",isClass()?"Class · 我的作品":"幻兽学院 · 可见宠物"),
      el("span",label,{class:"pi-session "+mode}));
    copy.append(heading,note(s?"更新于 "+when(s.at): waitUntil?
      "在官方窗口完成登录。如果没有自动读取，请点「我已登录，读取数据」。":
      isClass()?"使用发布中心的官方窗口，只读取本人的作品和贡献。":"核验学院账号后读取可见宠物的喜欢数。手动关联按账号保存，管理员可另读反馈摘要。"));
    if(s || (connected && !waitUntil)) {
      controls.append(button(s?"更新数据":"读取数据",()=>action("collect"),"primary"));
    } else {
      if(!waitUntil) controls.append(button("登录并读取",()=>action("open"),"primary"));
      if(loginPhase!=="closed") controls.append(button("我已登录，读取数据",()=>action("collect"),waitUntil?"primary":"secondary"));
      if(waitUntil) controls.append(button("停止等待",()=>{
        stopWatch();say("已停止自动读取，登录窗口保持打开。");render();
      }));
    }
    if(s?.contributor) controls.append(button("核对公开状态",()=>action("collect",{},"classPublic")));
    if(!isClass() && s?.admin)
      controls.append(button(s.feedback?"更新反馈摘要":"读取反馈摘要",()=>action("feedback",{run:s.run})));
    if(s || (!isClass() && loginPhase!=="closed")) controls.append(button(isClass()?"清除显示":"关闭连接",()=>action("clear")));
    intro.append(copy,controls);
    box.append(intro);
    if(s?.contributor) {
      const c=s.contributor.values;
      box.append(metricCards([["本人作品",c.projects],["已发布",c.published],["获得爱心",c.hearts],["成长与换装意愿",c.style_expectations]]),
        details("作者贡献与统计口径",pairs([["教师爱心",count(c.teacher_hearts)],["家庭爱心",count(c.family_hearts)],
          ["作品预约",count(c.reservations)],["来源",s.contributor.source]]),
          note("爱心含作品与资源。意愿按成长和换装需求的点击合计，不能推算单宠使用量或领养人数。")));
    }
    if(comparing()) {
      box.append(note("已按作品 ID 对照 "+when(snapshots.classPublic.at)+" 的公开榜。榜中未见的作品请到发布中心核对，无需重传。"),
        statusChoices(s.rows,compareLabels,comparison));
    }
    if(s?.feedback) {
      const rows=div("pi-feedback");
      for (const i of s.feedback) {
        const found=s.rows.find(x=>x.id===i.petId);
        const line=div("pi-issue");
        const go=button(found?.name||i.petId,()=>{
          $("search").value=found.id;page=0;selected=found.id;list();focusDetail();
        });
        if(found) line.append(go); else line.append(el("span","当前目录外"));
        line.append(el("span",issueNames[i.category]||"分类待核对"),badge(issueStates[i.status]||"状态待核对"),el("time",when(i.at)));
        rows.append(line);
      }
      box.append(details("学院反馈 · 最近 "+s.feedback.length+" 条",rows,
        note("反馈读取于 "+when(s.feedbackAt||s.at)+"。仅显示最近 20 条问题摘要，反馈内容与处理操作留在学院后台。")));
    }
  }
  function focusDetail(){
    if(matchMedia("(max-width:1000px)").matches){
      $("detail").focus({preventScroll:true});
      $("detail").scrollIntoView({block:"start"});
    }
  }
  function trend(row,key){
    const metrics=metricNames(), section=div("pi-trend");
    const controls=div("pi-range"), body=div("pi-range-body");
    const indicator=el("select",null,{"aria-label":"趋势指标"});
    for(const k of Object.keys(row.values)) indicator.append(el("option",metrics[k]+"变化",{value:k}));
    indicator.value=key;
    const range=el("select",null,{"aria-label":"趋势时间范围"});
    for(const n of [7,30,90]) range.append(el("option","近 "+n+" 天",{value:String(n)}));
    const series=current().comparisons.map((point,i)=>({at:point.from,values:row.trace[i].values}))
      .filter(point=>point.values).reverse();
    series.push({at:current().at,values:row.values});
    if(series.length>1) range.prepend(el("option","逐次读数",{value:"reads"}));
    range.value=series.length>1 && (row.history.length<2 || current().anchor>0)?"reads":String(days);
    function draw() {
      const perRead=range.value==="reads";
      if(!perRead) days=Number(range.value);
      const metric=indicator.value;
      // The selected window ends on this feed's last read date, in UTC.
      const start=Date.parse(current().at.slice(0,10))-(days-1)*86400000;
      const history=(perRead?series:row.history).filter(pt=>(perRead || Date.parse(pt.at)>=start) &&
        Number.isFinite(pt.values[metric]));
      body.replaceChildren();
      if(history.length<2) {
        body.append(note(perRead?"至少需要两次有效读数。":"至少需要两个不同日期的有效读数。"));
        return;
      }
      const values=history.map(pt=>pt.values[metric]);
      const max=Math.max(...values,1);
      const bars=div(perRead?"pi-bars samples":"pi-bars");
      for(const point of history) {
        const bar=div("pi-column"),v=point.values[metric];
        bar.style.height=Math.max(1,Math.round(100*v/max))+"%";
        bar.title=(perRead?timing(point.at):point.at.slice(0,10))+" · "+count(v);
        if(perRead && point.at===current().sample.from) bar.classList.add("anchor");
        bars.append(bar);
      }
      const delta=values.at(-1)-values[0];
      if(perRead) {
        const points=div("pi-times");
        for(const p of [...history].reverse()) {
          const line=div("pi-time");
          const tag=p.at===current().at?"本次":p.at===current().sample.from?"起点":"";
          line.append(el("time",timing(p.at),{datetime:p.at}),el("span",tag),el("strong",count(p.values[metric])));
          points.append(line);
        }
        const scale=div("pi-scale");
        scale.append(el("span",timing(history[0].at)),el("span",timing(history.at(-1).at)));
        body.append(bars,scale,details("查看 "+history.length+" 次有效读数",points,
          note("本机时间。仅列出指标有值的时点。")));
      } else body.append(bars,note(history[0].at.slice(0,10)+" 至 "+history.at(-1).at.slice(0,10)+
        " UTC · "+history.length+" 次采样 · 净变化 "+(delta>0?"+":"")+countAbs(delta)));
    }
    indicator.onchange=range.onchange=draw;
    controls.append(indicator,range);
    section.append(controls,body);
    draw();
    return section;
  }
  function countAbs(n){return (n<0?"−":"")+count(Math.abs(n));}
  // Only join exact, permission-scoped local mappings. A public author
  // byline or the same display name is never evidence of ownership.
  function localLinks() {
    const groups=new Map();
    for(const platform of ["classroom","academy"]) {
      const feed=snapshots[platform];
      if(!feed) continue;
      for(const work of feed.rows) {
        if(!work.localId) continue;
        if(!groups.has(work.localId)) groups.set(work.localId,[]);
        groups.get(work.localId).push({feed,work});
      }
    }
    return groups;
  }
  function mapped(rows,key) {
    const has=site=>rows?.some(r=>r.feed.platform===site)??false;
    if(key==="both") return has("classroom") && has("academy");
    return key==="all" || has(key);
  }
  function issueSummary(feed,work) {
    if(!feed.feedback) return null;
    const issues=feed.feedback.filter(i=>i.petId===work.id);
    const lines=div("pi-work-issues");
    const active=issues.filter(i=>i.status==="open" || i.status==="reviewing").length;
    for(const issue of issues) {
      const line=div("pi-work-issue");
      line.append(el("span",issueNames[issue.category]||"分类待核对"),
        badge(issueStates[issue.status]||"状态待核对"),el("time",issue.at?timing(issue.at):"未提供"));
      lines.append(line);
    }
    const scope=timing(feed.feedbackAt||feed.at)+" 读取 · 仅统计最近 "+count(feed.feedback.length)+" 条学院反馈。";
    return issues.length ? details("相关反馈 "+count(issues.length)+" 条 · 待跟进 "+count(active)+" 条",lines,note(scope)):
      note("最近的学院反馈中未见这只宠物。");
  }
  function feedbackCard({feed,work}) {
    const card=div("pi-linked "+feed.platform);
    const intro=div("pi-linked-title");
    const classWork=feed.platform==="classroom";
    intro.append(el("strong",classWork?"Class":"幻兽学院"),badge(state(work,feed.platform)));
    const cardTitle=button(work.name+" ↗",()=>{choose(feed.platform,work.id);focusDetail();},"pi-open-work");
    cardTitle.setAttribute("aria-label","查看"+names[feed.platform]+" · "+work.name);
    intro.append(cardTitle);
    const line=div("pi-values");
    for(const [key,label] of Object.entries(feed.metrics)) {
      const item=el("span",label+" ");
      item.append(el("strong",count(work.values[key])));
      if(work.change && !work.change.entered) {
        const delta=work.change.delta[key];
        item.append(delta===0?el("span","持平",{class:"pi-delta"}):changeText(delta));
      }
      line.append(item);
    }
    const from=feed.sample.from;
    const period=from && !work.change?.entered ? "对照 "+timing(from)+" → "+timing(feed.at) :
      "读取于 "+timing(feed.at)+(work.change?.entered?" · 新出现":"");
    card.append(intro,line,note(period));
    const summary=issueSummary(feed,work);
    if(summary) card.append(summary);
    return card;
  }
  function platformFeedback(dest,associated) {
    dest.append(el("h3","平台反馈"));
    if(!associated.length) {
      dest.append(note("读取平台数据后，在作品详情中选择「管理本机关联」，就能在此查看反馈。"));
      return;
    }
    const links=div("pi-links");
    for(const entry of associated) links.append(feedbackCard(entry));
    dest.append(links);
    if(associated.length>1) dest.append(note("各站分别计数。点击作品名称可查看版本和趋势。"));
  }
  function profile(row,links) {
    const dest=$("detail"), p=project(row),s=current();
    dest.replaceChildren();
    if(!row){dest.hidden=true;return;}
    dest.hidden=false;
    const title=div("pi-cover"), label=div("pi-copy");
    label.append(badge(state(row)),el("h2",row.name),el("span",local()?row.edition||"本机创作":names[platform]));
    title.append(label,picture(p,row));dest.append(title);
    if(local()) {
      const meta=p.progress;
      dest.append(metricCards([["已完成",meta.completedSlots],["所需素材",meta.required],["本机版本",p.publications?.length??(p.published?1:0)]]));
      if(p.status==="published" && p.published?.videoPending?.length)
        dest.append(note("图片先行入库，仍可补充 "+p.published.videoPending.length+" 段视频。"));
      dest.append(pairs([["分类",series[p.series]||p.series],["制作规格",p.target==="classroom"?"Class · 双套装 20 图":"学院 · 五形态与四段视频"],
        ["署名",p.author_name],["更新",when(p.updatedAt)]]));
      platformFeedback(dest,links.get(p.id)||[]);
      dest.append(details("本机版本与来源",pairs([["档案 ID",p.id],["来源说明",p.source_note],
        ...[...(p.publications||[])].reverse().map(v=>["R"+v.version,when(v.at)])]),note("本机入库与平台审核、上架分开记录。")));
      dest.append(button("查看制作记录",()=>openProject(p.id),"primary"));
    } else {
      const metrics=metricNames(), sort=$("sort").value.replace(/^net-/,"");
      const fields=Object.entries(row.values).map(([key,v])=>[metrics[key],v]);
      const key=Object.hasOwn(row.values,sort)?sort:Object.keys(row.values)[0];
      const cards=metricCards(fields);
      if(row.change && !row.change.entered){
        Object.values(row.change.delta).forEach((v,i)=>{
          const caption=changeText(v);
          if(v!=null) caption.prepend(s.anchor>0?"较起点 ":"较上次 ");
          cards.children[i].append(caption);
        });
      }
      dest.append(cards);
      if(row.change?.entered) dest.append(note((s.anchor>0?"对照起点":"上次读数")+"中未见这份作品，已有反馈不计入净变化。"));
      dest.append(trend(row,key));
      if(isPublic()) {
        dest.append(pairs([["来源",names[platform]],["作品 ID",row.id],["平台更新",when(row.updatedAt)],
          ["成长形象",count(row.growth)],["附加套装",count(row.outfits)],["公开署名",row.author]]),
          note("附加套装不含基础形象。仅公开版本与在用版本一致时显示已上架。更新时间可能来自修订。"));
      } else {
        const info=[["来源",names[platform]],["作品 ID",row.id],["平台版本",row.version||row.revision?.toString()],
          ["已关联",p?.name || "未关联"]];
        if(isClass()) info.push(["署名",row.author]);
        if(comparing()) {
          info.push(["公开核对",compareLabels[comparison(row)]]);
          const match=publicMatch(row);
          if(match) info.push(["公开名称",match.name]);
        }
        dest.append(pairs(info));
        if(comparing() && publicMatch(row)){
          dest.append(button("查看公开版",()=>{
            choose("classPublic",row.id);focusDetail();
          }));
        }
        if(p) dest.append(button("查看本机档案",()=>{choose("local",p.id);focusDetail();},"pi-open-local"));
        const feedback=issueSummary(s,row);
        if(feedback) dest.append(feedback);
        const mapper=div("pi-map");
        const select=el("select",null,{"aria-label":"关联的本机档案"});
        select.append(el("option","不关联",{value:""}),...projects().map(x=>el("option",x.name+" · "+x.id,{value:x.id})));
        select.value=p?.id||"";
        mapper.append(select,button("保存关联",()=>action("link",{workId:row.id,projectId:select.value||null,run:s.run})));
        dest.append(details("管理本机关联",note("仅更改本机数据中心的对应关系，不修改线上作品。"),mapper));
      }
      dest.append(details("统计口径与采集记录",note("浏览、收藏、领养、分享、评论、皮肤和进化使用次数未提供。"),
        pairs([["来源",s.source],["本次读取",when(s.at)],["日期口径","每天最后一次读取 · UTC"]]),
        ...[...row.history].reverse().map(x=>note(x.at.slice(0,10)+" · "+Object.entries(x.values).map(([k,v])=>metrics[k]+" "+count(v)).join(" / ")))));
    }
    const back=button("返回列表",()=>$("results").scrollIntoView({block:"start"}),"pi-top");
    dest.append(back);
  }
  function authorFilter() {
    const bar=$("authors");
    bar.replaceChildren();
    bar.hidden=!isPublic() || !current();
    if(bar.hidden) return;
    const totals=new Map();
    for(const {author} of current().rows) if(author) totals.set(author,(totals.get(author)||0)+1);
    const select=el("select",null,{"aria-label":"按公开署名筛选"});
    select.append(el("option","全部公开署名",{value:""}));
    for(const [name,n] of [...totals].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0],"zh-CN")))
      select.append(el("option",name+" · "+count(n)+" 份",{value:name}));
    if(!totals.has(byline)) byline="";
    select.value=byline;
    select.onchange=()=>{
      byline=select.value; movement="all"; selected=null;page=0;list();
    };
    bar.append(select,el("span","",{"aria-live":"polite",class:"pi-muted"}));
  }
  function list(focusId) {
    const q=$("search").value.toLowerCase().trim(), sort=$("sort").value;
    const metrics=metricNames();
    const net=sort.startsWith("net-"), key=net?sort.slice(4):sort;
    const score=item=>net?item.change?.delta[key]:item.values[key];
    const matches=(local()?projects():current()?.rows||[]).filter(item=>
      (!byline || item.author===byline) &&
      (statusFilter==="all" || (comparing()?comparison(item):publicState(item))===statusFilter) &&
      [item.name,item.id,item.author,item.edition].some(v=>v?.toLowerCase().includes(q)));
    const links=local()?localLinks():null;
    const rows=filters(matches,links);
    if(isPublic() && $("authors").lastElementChild)
      $("authors").lastElementChild.textContent="筛选结果 "+count(rows.length)+" 份"+(byline?" · 按署名，非账号":"");
    if(sort==="name") rows.sort((a,b)=>a.name.localeCompare(b.name,"zh-CN"));
    if(sort==="versions") rows.sort((a,b)=>(b.publications?.length||0)-(a.publications?.length||0));
    if(Object.hasOwn(metrics,key)) rows.sort((a,b)=>{
      const x=score(a),y=score(b);
      return x==null ? (y==null?0:1) : y==null?-1:y-x;
    });
    const pages=Math.max(1,Math.ceil(rows.length/tabSize));
    page=Math.min(page,pages-1);
    if(focusId) {
      const found=rows.findIndex(row=>row.id===focusId);
      if(found>=0) page=Math.floor(found/tabSize);
    }
    const visibleRows=rows.slice(page*tabSize,(page+1)*tabSize);
    if(!visibleRows.some(x=>x.id===selected)) selected=visibleRows[0]?.id;
    $("results").replaceChildren();
    $("pages").replaceChildren();
    if(!rows.length) {
      $("results").append(note(q || statusFilter!=="all" || movement!=="all" ? "没有符合条件的作品。":
        local()?"创建作品后，这里会显示本机档案。":"本次未读到作品。"));
    }
    const ranked=Object.hasOwn(metrics,key) && rows.some(r=>score(r)!=null && score(r)!==score(rows[0]));
    for(const [i,row] of visibleRows.entries()){
      const item=button(null,()=>{
        selected=row.id;
        for(const sibling of $("results").querySelectorAll("button")) sibling.setAttribute("aria-pressed",String(sibling===item));
        profile(row,links);focusDetail();
      },"pi-entry");
      item.setAttribute("aria-pressed",String(row.id===selected));
      const meta=div("pi-copy");
      const sub=local()?[row.edition,series[row.series]].filter(Boolean).join(" · "):
        comparing()?[stages[row.review],compareLabels[comparison(row)]].filter(Boolean).join(" · "):state(row);
      meta.append(el("strong",row.name),el("span",sub));
      const amount=local()?(row.status==="published" && row.published?.mediaMode==="image-first" ?
        "图片已入库" : row.progress.completedSlots+" / "+row.progress.required+" 项"):
        Object.entries(row.values).map(([key,v])=>metrics[key]+" "+count(v)).join("  ·  ");
      if(ranked && score(row)!=null){
        let rank=page*tabSize+i;
        while(rank>0 && score(rows[rank-1])===score(row)) rank--;
        item.append(el("b",String(rank+1)));
      }
      const value=el("span",amount,{class:"pi-value"});
      const associated=links?.get(row.id);
      if(associated) value.append(el("span",mapped(associated,"both")?"两站关联":
        mapped(associated,"classroom")?"关联 Class":"关联学院",{class:"pi-fresh"}));
      if(row.change?.entered) value.append(el("span","新出现",{class:"pi-fresh"}));
      else if(row.change){
        const deltas=el("span",null,{class:"pi-row-change"});
        for(const [k,v] of Object.entries(row.change.delta)){
          if(net?k!==key:!v) continue;
          const diff=changeText(v);
          diff.prepend(metrics[k]+(net?"变化 ":" "));
          deltas.append(diff);
        }
        if(deltas.childElementCount) value.append(deltas);
      }
      item.append(picture(project(row),row),meta,value);
      $("results").append(item);
    }
    const prev=button("上一页",()=>{page--;list();}),next=button("下一页",()=>{page++;list();});
    prev.disabled=page===0;
    next.disabled=page>=pages-1;
    $("pages").append(prev,el("span", (page+1)+" / "+pages+" 页 · "+rows.length+" 份"),next);
    profile(visibleRows.find(x=>x.id===selected),links);
  }
  function render(focusId) {
    const all=projects();
    $("summary").textContent=all.length+" 份本机档案 · "+all.filter(x=>x.status==="published").length+" 份已入库";
    $("tabs").replaceChildren(...Object.entries(names).map(([id,text])=>{
      const tab=button(text,()=>choose(id));
      tab.setAttribute("aria-pressed",String(platform===id));
      return tab;
    }));
    source();
    readings();
    authorFilter();
    $("grid").hidden=!local() && !current();
    if(!$("grid").hidden) list(focusId);
    else { $("detail").replaceChildren();$("results").replaceChildren();$("pages").replaceChildren();$("movement").replaceChildren(); }
    if(busy) document.querySelectorAll("#insight-panel button").forEach(b=>b.disabled=true);
  }
  $("search").oninput=$("sort").onchange=()=>{page=0;selected=null;list();};
  return {
    show(){ if(!visible){visible=true;choose("local");}else render(); },
    hide(){ if(visible) {visible=false;session++;busy=false;forget();} }
  };
};
