"use strict";
window.petInsightsPanel = function ({api, el, badge, art, src, projects, openProject}) {
  const $=id=>document.getElementById("pi-"+id);
  const names={local:"本机档案",classPublic:"Class 公开榜",classroom:"Class 我的作品",academy:"幻兽学院"};
  const series={dreamy:"梦幻",cosmic:"星空",mythology:"神话","hot-blooded":"热血"};
  const metrics={likes:"喜欢",support:"爱心",reservations:"预约"};
  const stages={draft:"草稿",pending:"审核中",preview:"预览",published:"已通过",rejected:"已退回",withdrawn:"已撤回"};
  const issueNames={image:"图片或显示",interaction:"互动或进化",source:"来源或版权",other:"其他"};
  const issueStates={open:"待处理",reviewing:"跟进中",resolved:"已处理",dismissed:"已说明"};
  const count=v=>Number.isSafeInteger(v)?v.toLocaleString("zh-CN"):"未提供";
  const when=v=>v?new Date(v).toLocaleString("zh-CN",{hour12:false}):"未提供";
  const div=cls=>el("div",null,{class:cls});
  const note=text=>el("p",text,{class:"pi-muted"});
  const tabSize=8;
  let platform="local", selected=null, page=0, visible=false, session=0, busy=false;
  let snapshots={}, timer;
  let statusFilter="all";
  const isPublic=()=>platform==="classPublic";
  const request=(action,body={})=>api("/api/insights/v1/"+action,isPublic()?
    {platform:"classroom",audience:"public"}:{platform,...body});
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
    const remote=isPublic() && row.thumbnail;
    const img=el("img",null,{alt:(row.name||"宠物")+" 形象",referrerpolicy:"no-referrer",
      loading:"lazy",src:remote || (a?src(p,a):"/logo.svg")});
    img.addEventListener("error",()=>{img.src="/logo.svg";},{once:true});
    return img;
  }
  const current=()=>snapshots[platform];
  const local=()=>platform==="local";
  const isClass=()=>isPublic() || platform==="classroom";
  const publicState=row=>row.visibility==="preview"?"preview":row.live===true?"live":"check";
  const publicLabels={all:"全部",live:"已上架",preview:"公开预览",check:"上架待核对"};
  const project=row=>local()?row:row?.localId && projects().find(p=>p.id===row.localId);
  function state(row) {
    if(local()){
      if(row.status!=="published") return "制作中";
      return row.published?.mediaMode==="image-first" ? "图片已入库" : "本机已入库";
    }
    if(isPublic()) return publicLabels[publicState(row)];
    if(!isClass()) return row.visibility==="preview"?"预览":"目录可见";
    if(row.visibility==="published" && row.live===true) return "当前版已上架";
    return (stages[row.review]||"状态待核对")+(row.visibility==="published"?" · 有公开版":"");
  }
  function choose(next) {
    if(busy) return;
    platform=next; statusFilter="all"; page=0; selected=null; $("search").value=""; say("");
    const options=local()?[["time","最近更新"],["name","名称排序"],["versions","版本最多"]]:
      [["time","平台顺序"],["name","名称排序"],...(isClass()?[["support","爱心排行"],["reservations","预约排行"]]:[["likes","喜欢排行"]])];
    $("sort").replaceChildren(...options.map(([value,text])=>el("option",text,{value})));
    if(isPublic()) $("sort").value="support";
    render();
  }
  function forget() {
    clearTimeout(timer);
    snapshots={};
    $("source").replaceChildren();
    $("results").replaceChildren();
    $("detail").replaceChildren();
    $("search").value="";
    $("pages").replaceChildren();
    say("");
  }
  function expire() {
    clearTimeout(timer);
    timer=setTimeout(()=>{
      session++;busy=false;forget();
      if(visible){choose("local");say("已清除本页的平台数据。需要时可重新读取。");}
    },15*60*1000);
  }
  async function action(kind,body={}) {
    if(busy) return;
    const ticket=session;
    busy=true;
    const active=platform, previous=snapshots[platform];
    if(kind==="collect" && !isPublic()) delete snapshots[active];
    say(({open:"正在打开官方登录窗口…",collect:"正在读取平台数据…",link:"正在保存本机关联…",clear:"正在清除当前视图…"})[kind]);
    render();
    let polling=false;
    const monitor=kind==="collect" && setInterval(async()=>{
      if(polling) return;
      polling=true;
      try {
        const p=await request("progress");
        if(session===ticket && busy && active===platform && p.state==="reading" && p.total)
          say("正在读取 "+p.done+" / "+p.total+" 份作品");
      } catch {} finally {polling=false;}
    },1600);
    try {
      const result=await request(kind,body);
      if(ticket!==session || !visible) return;
      if(kind==="collect"){
        snapshots[active]=result;
        page=0;selected=null;
        $("search").value="";
        expire();
        const msg=isPublic()?(previous?.run===result.run?"一分钟内复用上次读数。":""):"已读取 "+result.rows.length+" 份作品，仅保留本机统计快照。";
        say(result.feedbackError||msg,!!result.feedbackError);
      } else if(kind==="link"){
        const row=current().rows.find(x=>x.id===result.workId);
        row.localId=result.localId; row.link=result.link;
        say(row.localId?"已关联本机档案，平台作品未改动。":"已解除关联，原作品仍然保留。");
      } else if(kind==="clear"){
        delete snapshots[active]; selected=null;
        say(isPublic()?"已清除本页公开榜。":isClass()?"已清除本页数据。原发布中心的登录窗口保持打开。":"已关闭学院登录窗口。");
      } else say("请在官方窗口完成登录，然后点击「读取数据」。");
    } catch(e) {
      if(ticket===session){
        if(previous && e.code==="PET_DATA_429") snapshots[active]=previous;
        say(e.message+(previous && isPublic()?" 仍显示上次完整读数。":""),true);
      }
    } finally {
      clearInterval(monitor);
      if(ticket===session){busy=false;render();}
    }
  }
  function catalog(box,s) {
    const intro=div("pi-source"), copy=div("pi-copy"), controls=div("pi-controls");
    copy.append(el("strong","班级宠物园 · 公开作品"),
      note(s?"更新于 "+when(s.at)+" · 爱心和预约按作品累计":"无需登录，按爱心或预约查看公开作品。"));
    controls.append(button(s?"更新公开榜":"读取公开榜",()=>action("collect"),"primary"));
    if(s) controls.append(button("清除显示",()=>action("clear")));
    intro.append(copy,controls);
    box.append(intro);
    if(!s) return;
    const tally={all:s.rows.length,live:0,preview:0,check:0};
    for(const row of s.rows) tally[publicState(row)]++;
    const total=key=>s.rows.every(r=>r.values[key]!=null)?
      s.rows.reduce((sum,row)=>sum+row.values[key],0):null;
    const filters=div("pi-status");
    for(const [key,label] of Object.entries(publicLabels)) {
      if(key!=="all" && !tally[key] && key!==statusFilter) continue;
      const tab=button(label+" "+count(tally[key]),()=>{
        statusFilter=key; page=0; selected=null;
        for(const other of filters.children) other.setAttribute("aria-pressed",String(tab===other));
        list();
      });
      tab.setAttribute("aria-pressed",String(statusFilter===key));
      filters.append(tab);
    }
    box.append(metricCards([["公开作品",tally.all],["已上架",tally.live],
      ["作品爱心",total("support")],["作品预约",total("reservations")]]),filters);
  }
  function source() {
    const box=$("source"), s=current();
    box.replaceChildren();
    if(local()) return;
    if(isPublic()) return catalog(box,s);
    const intro=div("pi-source"), copy=div("pi-copy"), controls=div("pi-controls");
    copy.append(el("strong",isClass()?"Class · 我的作品":"幻兽学院 · 可见宠物"),
      note(s?"更新于 "+when(s.at):isClass()?"使用发布中心的登录窗口。只读取本人数据。":"在学院窗口登录后，按需读取喜欢数。"));
    controls.append(button("打开登录",()=>action("open")),
      button(s?"更新数据":"读取数据",()=>action("collect"),"primary"));
    if(!isClass() && s?.admin)
      controls.append(button("读取反馈摘要",()=>action("collect",{withFeedback:true})));
    if(s || !isClass()) controls.append(button(isClass()?"清除显示":"关闭连接",()=>action("clear")));
    intro.append(copy,controls);
    box.append(intro);
    if(s?.contributor) {
      const c=s.contributor.values;
      box.append(metricCards([["本人作品",c.projects],["已发布",c.published],["获得爱心",c.hearts],["成长与换装意愿",c.style_expectations]]),
        details("作者贡献与统计口径",pairs([["教师爱心",count(c.teacher_hearts)],["家庭爱心",count(c.family_hearts)],
          ["作品预约",count(c.reservations)],["来源",s.contributor.source]]),
          note("爱心含作品与资源。意愿按成长和换装需求的点击合计，不能推算单宠使用量或领养人数。")));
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
        note("仅显示最近 20 条问题摘要，反馈内容与处理操作留在学院后台。")));
    }
  }
  function focusDetail(){
    if(matchMedia("(max-width:1000px)").matches){
      $("detail").focus({preventScroll:true});
      $("detail").scrollIntoView({block:"start"});
    }
  }
  function trend(row,key){
    const section=div("pi-trend");
    const history=row.history.filter(pt=>Number.isFinite(pt.values[key])).slice(-14);
    section.append(el("strong",metrics[key]+"变化"));
    if(history.length<2) {section.append(note("至少需要两个不同日期的有效读数。"));return section;}
    const values=history.map(pt=>pt.values[key]);
    const max=Math.max(...values,1);
    const bars=div("pi-bars");
    for(const point of history) {
      const bar=div("pi-column"),v=point.values[key];
      bar.style.height=Math.max(1,Math.round(100*v/max))+"%";
      bar.title=point.at.slice(0,10)+" · "+count(v);
      bars.append(bar);
    }
    const delta=values.at(-1)-values[0];
    section.append(bars,note(history[0].at.slice(0,10)+" 至 "+history.at(-1).at.slice(0,10)+" UTC · 净变化 "+(delta>0?"+":"")+countAbs(delta)));
    return section;
  }
  function countAbs(n){return (n<0?"−":"")+count(Math.abs(n));}
  function profile(row) {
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
      const associated=Object.values(snapshots).flatMap(feed=>feed.rows.filter(x=>x.localId===p.id)
        .map(x=>({feed,x})));
      const links=div("pi-links");
      for(const {feed,x} of associated){
        links.append(button(names[feed.platform]+" · "+x.name+" ↗",()=>{
          choose(feed.platform);$("search").value=x.id;selected=x.id;list();focusDetail();
        }));
      }
      dest.append(el("h3","平台关联"),associated.length?links:note("切换到上方平台读取作品后，可在详情里关联本机档案。"));
      dest.append(details("本机版本与来源",pairs([["档案 ID",p.id],["来源说明",p.source_note],
        ...[...(p.publications||[])].reverse().map(v=>["R"+v.version,when(v.at)])]),note("本机入库与平台审核、上架分开记录。")));
      dest.append(button("查看制作记录",()=>openProject(p.id),"primary"));
    } else {
      const fields=Object.entries(row.values).map(([key,v])=>[metrics[key],v]);
      const key=Object.hasOwn(row.values,$("sort").value)?$("sort").value:Object.keys(row.values)[0];
      dest.append(metricCards(fields),trend(row,key));
      if(isPublic()) {
        dest.append(pairs([["来源",names[platform]],["作品 ID",row.id],
          ["成长形象",count(row.growth)],["附加套装",count(row.outfits)],["公开署名",row.author]]),
          note("附加套装不含基础形象。公开版本与在用版本一致时显示已上架。预约和爱心不代表领养人数。"));
      } else {
        const info=[["来源",names[platform]],["作品 ID",row.id],["平台版本",row.version||row.revision?.toString()],
          ["已关联",p?.name || "未关联"]];
        if(isClass()) info.push(["署名",row.author]);
        dest.append(pairs(info));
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
  function list() {
    const q=$("search").value.toLowerCase().trim(), sort=$("sort").value;
    const rows=(local()?projects():current()?.rows||[]).filter(item=>
      (!isPublic() || statusFilter==="all" || publicState(item)===statusFilter) &&
      [item.name,item.id,item.author,item.edition].some(v=>v?.toLowerCase().includes(q)));
    if(sort==="name") rows.sort((a,b)=>a.name.localeCompare(b.name,"zh-CN"));
    if(sort==="versions") rows.sort((a,b)=>(b.publications?.length||0)-(a.publications?.length||0));
    if(Object.hasOwn(metrics,sort)) rows.sort((a,b)=>(b.values[sort]??-1)-(a.values[sort]??-1));
    const pages=Math.max(1,Math.ceil(rows.length/tabSize));
    page=Math.min(page,pages-1);
    const visibleRows=rows.slice(page*tabSize,(page+1)*tabSize);
    if(!visibleRows.some(x=>x.id===selected)) selected=visibleRows[0]?.id;
    $("results").replaceChildren();
    $("pages").replaceChildren();
    if(!rows.length) {
      $("results").append(note(q?"没有符合条件的作品。":local()?"创建作品后，这里会显示本机档案。":"本次未读到作品。"));
    }
    for(const [i,row] of visibleRows.entries()){
      const item=button(null,()=>{
        selected=row.id;
        for(const sibling of $("results").querySelectorAll("button")) sibling.setAttribute("aria-pressed",String(sibling===item));
        profile(row);focusDetail();
      },"pi-entry");
      item.setAttribute("aria-pressed",String(row.id===selected));
      const meta=div("pi-copy");
      meta.append(el("strong",row.name),el("span",local()?[row.edition,series[row.series]].filter(Boolean).join(" · "):state(row)));
      const amount=local()?(row.status==="published" && row.published?.mediaMode==="image-first" ?
        "图片已入库" : row.progress.completedSlots+" / "+row.progress.required+" 项"):
        Object.entries(row.values).map(([key,v])=>metrics[key]+" "+count(v)).join("  ·  ");
      if(Object.hasOwn(metrics,sort) && row.values[sort]!=null)
        item.append(el("b",String(page*tabSize+i+1)));
      item.append(picture(project(row),row),meta,el("span",amount,{class:"pi-value"}));
      $("results").append(item);
    }
    const prev=button("上一页",()=>{page--;list();}),next=button("下一页",()=>{page++;list();});
    prev.disabled=page===0;
    next.disabled=page>=pages-1;
    $("pages").append(prev,el("span", (page+1)+" / "+pages+" 页 · "+rows.length+" 份"),next);
    profile(visibleRows.find(x=>x.id===selected));
  }
  function render() {
    const all=projects();
    $("summary").textContent=all.length+" 份本机档案 · "+all.filter(x=>x.status==="published").length+" 份已入库";
    $("tabs").replaceChildren(...Object.entries(names).map(([id,text])=>{
      const tab=button(text,()=>choose(id));
      tab.setAttribute("aria-pressed",String(platform===id));
      return tab;
    }));
    source();
    $("grid").hidden=!local() && !current();
    if(!$("grid").hidden) list();
    else { $("detail").replaceChildren();$("results").replaceChildren();$("pages").replaceChildren(); }
    if(busy) document.querySelectorAll("#insight-panel button").forEach(b=>b.disabled=true);
  }
  $("search").oninput=$("sort").onchange=()=>{page=0;selected=null;list();};
  return {
    show(){ if(!visible){visible=true;choose("local");}else render(); },
    hide(){ if(visible) {visible=false;session++;busy=false;forget();} }
  };
};
