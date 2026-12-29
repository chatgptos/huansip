"use strict";
window.skinPanel=function({api,el,src,projects,openProject}){
  const root=document.querySelector("#skin-panel"), $=selector=>root.querySelector(selector);
  const node=(tag,cls,text)=>el(tag,text,{class:cls});
  const image=(url,alt)=>el("img",null,{src:url,alt,draggable:"false"});
  const option=(value,label)=>el("option",label,{value});
  const button=(title,work,style="secondary")=>{
    const b=node("button",style,title);
    b.type="button";
    b.onclick=async()=>{try{await work();}catch(e){feedback(e.message,true);}};
    return b;
  };
  const box=html=>{const n=el("div");n.innerHTML=html;return n;};
  const call=(action,data={})=>api("/api/skins/v1/"+action,{...data,projectId:pid});
  const revision=(v,r)=>v?.versions.find(x=>x.revision===r)||v?.versions.at(-1);
  const variant=()=>data?.variants.find(v=>v.id===choice);
  const version=()=>revision(variant(),rev);
  const skinUrl=a=>"/skin-media/"+a.file;
  const isClass=()=>data.spec.target==="classroom";

  const fishing=(v=variant())=>v?.type==="fishing";
  const shape=(v=variant())=>fishing(v)?data.spec.fishing:data.spec;
  const levelMap=()=>legacy?data.spec.historyMap:shape().levelMap;
  let legacy=false,cycle,pose=1;
  const step=()=>fishing()?pose:level;
  let pid,pack,data,choice,rev,level=10,serial=0,base=false,dark=false,film,working=false;
  let pet,active=false,selectedWish=null;
  function select(p,external=false){
    selectedWish=null;
    if(external){
      pack={id:"pack:"+p.digest,name:p.fields.name,target:"classroom",external:true,
        assets:p.rows.map(r=>({slot:r.slot,url:"data:image/"+r.format+";base64,"+r.base64}))};
      p=pack;
    }
    pid=p.id;
    choice=rev=undefined;
    legacy=false;level=10;pose=1;
  }
  function stop(){

    clearTimeout(cycle);
    $(".ward-deal")?.remove();
    const seq=$(".ward-cycle");
    if(seq)seq.textContent="连播动作";
    if(film){film.pause();film.removeAttribute("src");film.load();film=null;}
  }
  function hide(){
    if(!active)return;
    active=false;
    selectedWish=null;
    serial++;
    stop();
    root.querySelector("dialog[open]")?.close();
  }
  function feedback(text,bad=false){
    const out=$(".ward-message");
    if(out){out.textContent=text;out.classList.toggle("ward-error",bad);}
  }
  function art(key){
    const list=pet.assets.filter(a=>a.slot===key);
    const a=list.find(a=>pet.published?.assetIds?.includes(a.id))||list.at(-1);
    return a&&(a.url||src(pet,a));
  }
  function lookup(index,kind=choice,r=version(),spec=shape()){
    const slot=spec.slots[index];
    if(kind==="base")return art(slot.base);
    if(kind==="included")return art(slot.key);
    return r?.assets[slot.key]&&skinUrl(r.assets[slot.key]);
  }
  function selectedName(){
    return choice==="base"?"原装":choice==="included"?"学院装":variant().name;
  }
  function missing(){
    return shape().slots.filter((s,i)=>!lookup(i));
  }
  function choose(id,r){
    choice=id;
    rev=r;
    base=false;
    paint();
  }
  async function show(){
    active=true;
    const ticket=++serial;
    stop();
    const list=projects().slice();
    const requested=new URLSearchParams(location.hash.slice(1)).get("pet");
    if(requested!==pid && list.some(p=>p.id===requested))select({id:requested});
    if(pack)list.unshift(pack);
    if(!list.some(p=>pid===p.id)){
      pid=(list.find(p=>p.assets.length)||list[0])?.id;
      choice=undefined;
    }
    root.replaceChildren();
    const title=box('<div><h1>皮肤中心</h1><p>给伙伴试新装，看看每个成长阶段的样子。</p></div>');
    title.className="section-heading ward-heading";
    const top=node("div","ward-tools");
    title.append(top);root.append(title);
    if(!pid){
      const empty=node("div","surface ward-empty");
      empty.append(node("h2","","还没有可试穿的伙伴"),node("p","","选择已有 Class 素材并预检，或从新建幻兽开始。"),
        button("去发布中心",()=>document.querySelector("#draft-center").click()),
        button("新建幻兽",()=>document.querySelector("#create").click(),"primary"));
      root.append(empty);return;
    }
    pet=list.find(p=>p.id===pid);
    const picker=el("select",null,{id:"ward-project","aria-label":"选择试穿作品"});
    for(const p of list)picker.append(option(p.id,(p.target==="classroom"?"Class":"学院")+" · "+p.name+(p.edition?" / "+p.edition:"")));
    picker.value=pid;
    picker.onchange=()=>{
      const row=list.find(p=>p.id===picker.value);
      select(row);
      history.replaceState(null,"","#view=skins"+(row.external?"":"&pet="+encodeURIComponent(row.id)));
      show().catch(e=>feedback(e.message,true));
    };
    const receive=button("接收皮肤包",receiveSkin,"ward-receive");
    receive.disabled=true;
    top.append(picker,receive,button("＋ 导入皮肤",()=>editor(false),"primary"));
    const note=node("div","ward-message","正在打开本机皮肤…");
    note.setAttribute("role","status");
    root.append(note);
    top.lastChild.disabled=true;
    let result;
    try{result=await call("list");}catch(e){if(serial===ticket)feedback(e.message,true);return;}
    if(serial!==ticket||!active)return;
    data=result;
    note.textContent="";
    top.lastChild.disabled=false;

    receive.disabled=false;
    if(isClass()){
      top.insertBefore(button("收到的心愿",wishInbox,"ward-wish-open"),receive);
      root.append(node("div","ward-wish-binding"));paintWish();
    }
    const main=box('<div class="ward-list"></div><div class="ward-fit"></div><div class="ward-info"></div>');
    main.className="ward-main";
    root.append(main);
    if(!choice || (choice!=="base"&&choice!=="included"&&!variant())){
      choice=data.selected?.id||data.variants.at(-1)?.id||(isClass()&&art("academy-10")?"included":"base");
      rev=data.selected?.revision;
    }
    base=false;
    paint();
  }
  async function reload(id=choice,revisionNumber=rev,msg=""){
    const ticket=serial;
    const result=await call("list");
    if(!active||ticket!==serial)return;
    data=result;
    choose(id,revisionNumber);
    paintWish();
    feedback(msg);
  }
  function paint(){
    stop();
    const rail=$(".ward-list"), info=$(".ward-info"), trial=$(".ward-fit");
    rail.replaceChildren();info.replaceChildren();trial.replaceChildren();
    const count=1+Number(isClass())+data.variants.length;
    const menu=node("div","ward-drawer");
    menu.append(node("h2","","我的衣橱"),node("span","ward-counter",count));
    rail.append(menu);
    const rack=node("div","ward-rack");
    rail.append(rack);

    function item(id,name,caption,v){
      const active=choice===id;
      const entry=button("",()=>choose(id,v?.versions.at(-1)?.revision),"ward-pick");
      entry.setAttribute("aria-pressed",String(active));
      const r=active?version():v?.versions.at(-1);
      const spec=shape(v||null);
      const link=lookup(spec.slots.length-1,id,r,spec)||spec.slots.map((s,i)=>lookup(i,id,r,spec)).find(Boolean);
      const frame=node("span","ward-thumb");
      if(link)frame.append(image(link,""));
      const labels=node("span","ward-item-name");
      labels.append(node("strong","",name),node("small","",caption));
      if(id===data.selected?.id)labels.append(node("small","ward-pin","默认 R"+data.selected.revision));
      entry.append(frame,labels);
      rack.append(entry);
    }
    item("base","原装",isClass()?"十级成长":"五种形态");
    if(isClass())item("included","学院装","原作套装");
    for(const v of data.variants){
      const current=v.versions.at(-1),left=v.slots.length-Object.keys(current.assets).length;
      item(v.id,v.name,v.category+" · "+(left?"缺 "+left+" 图":"R"+current.revision),v);
    }
    const currentCard=rack.querySelector('[aria-pressed="true"]');
    if(currentCard){
      if(rack.scrollWidth>rack.clientWidth)rack.scrollLeft=currentCard.offsetLeft-rack.offsetLeft-6;
      if(rack.scrollHeight>rack.clientHeight)rack.scrollTop=currentCard.offsetTop-rack.offsetTop-6;
    }
    const desc=node("div","ward-rail-note");
    desc.append(node("small","","仅在本机试穿"),node("p","","保留原作和投稿版本，不改变已领养的伙伴。"));
    desc.append(button(pet.external?"返回发布中心":"查看原作品",()=>pet.external?document.querySelector("#draft-center").click():openProject(pid),"ward-link"));
    rail.append(desc);
    const title=node("div","ward-fit-title");
    title.append(node("span","ward-label",legacy?"Class 历史对照":data.spec.label),node("h2","",pet.name));
    const bg=button(dark?"浅色":"深色",()=>{
      dark=!dark;
      $(".ward-stage").classList.toggle("night",dark);
      bg.textContent=dark?"浅色":"深色";
    },"ward-theme");
    bg.setAttribute("aria-label","切换预览背景");
    title.append(bg); trial.append(title);
    const stage=node("div","ward-stage"+(dark?" night":""));
    stage.append(node("span","ward-platform"),node("div","ward-picture"),node("div","ward-marker"));
    const compare=button("对比原装",()=>{base=film?false:!base;updatePicture("switch");},"ward-compare");
    compare.hidden=choice==="base"||fishing();
    stage.append(compare);
    trial.append(stage);
    const readout=node("div","ward-readout");
    const lv=node("strong","ward-lv"),form=node("span","ward-caption");
    readout.append(lv,form);
    const range=el("input",null,{class:"ward-range",type:"range",min:"1",max:"10",step:"1",value:String(level),"aria-label":"成长等级"});
    range.max=levelMap().length;
    if(fishing())range.setAttribute("aria-label","钓鱼姿态");
    range.oninput=()=>{if(fishing())pose=Number(range.value);else level=Number(range.value);updatePicture();};
    trial.append(readout,range);
    const samples=node("div","ward-samples"+(fishing()?" six":isClass()?" ten":""));
    shape().slots.forEach((s,i)=>{
      const b=button("",()=>{
        base=false;
        if(fishing())pose=s.level;
        else level=levelMap().indexOf(i)+1;
        updatePicture("switch");
      },"ward-form");
      const url=lookup(i);
      if(url)b.append(image(url,""));
      else b.append(node("span","ward-gap","+"));
      b.setAttribute("aria-label",s.label+(url?"":"缺图"));
      b.append(node("small","",s.label));
      samples.append(b);
    });
    trial.append(samples);
    const actions=node("div","ward-effects");
    if(fishing()){
      const play=button("连播动作",()=>{
        if(play.textContent==="暂停连播"){stop();return;}
        const next=n=>{
          pose=n;
          updatePicture("switch");
          play.textContent="暂停连播";
          cycle=setTimeout(()=>n===6?stop():next(n+1),720);
        };
        next(1);
      },"ward-cycle primary");
      play.disabled=missing().length>0;
      actions.append(play);
    }else actions.append(button("加分 +1",()=>burst("+1"),"ward-point"),
      button("升级预览",()=>{level=level===10?1:level+1;updatePicture("level");burst("Lv."+level);},"ward-level"));
    if(!isClass())actions.append(button("抽卡预览",reveal,"ward-reveal"));
    if(!fishing()&&choice!=="base"&&variant()?.type!=="theme"){
      const compareWear=button("领养换装",fittingPreview,"ward-wear");
      compareWear.title="预演已领养伙伴在各等级的换装条件";
      actions.append(compareWear);
    }
    trial.append(actions);
    updatePicture();
    const v=variant(),r=version();

    const mode=shape(v);
    const detail=node("div","ward-card"),head=node("div","ward-drawer");
    head.append(node("h2","",selectedName()));
    if(v){
      const history=el("select",null,{"aria-label":"皮肤版本",id:"ward-rev"});
      [...v.versions].reverse().forEach(item=>history.append(option(item.revision,"R"+item.revision)));
      history.value=r.revision;history.onchange=()=>choose(choice,Number(history.value));
      head.append(history);
    }
    detail.append(head);
    const gaps=missing(),total=mode.slots.length;
    const status=node("span",gaps.length?"ward-incomplete":"ward-ready",gaps.length?"待补 "+gaps.length+" 张":"形态齐全");
    const progress=node("div","ward-line");
    progress.append(status,node("span","",(total-gaps.length)+" / "+total+" 图"));
    detail.append(progress);
    if(v){
      const meta=node("dl","ward-meta");
      for(const [label,text] of [["创作者",v.author],["类型",v.category+" · "+mode.types.find(t=>t.id===v.type)?.name],["来源",r.note]]){
        meta.append(node("dt","",label),node("dd","",text));
      }
      detail.append(meta);
    }
    if(gaps.length)detail.append(node("p","ward-missing","缺少 "+gaps.map(s=>s.label).join("、")));
    const buttons=node("div","ward-buttons");
    if(v&&!gaps.length&&!fishing()){
      const pinned=data.selected?.id===choice&&data.selected.revision===r.revision;
      buttons.append(button(pinned?"取消默认试穿":"设为默认试穿",async()=>{
        const picked=choice,stamp=serial;
        await call("wear",{id:pinned?null:picked,revision:r.revision});
        if(stamp===serial)await reload(picked,r.revision,pinned?"默认试穿已取消":"默认试穿已保存到本机");
      },"primary"));
    }
    if(v&&r.revision===v.versions.length) buttons.append(button(gaps.length?"补齐皮肤":"另存新版",()=>editor(true)));
    if(!v)buttons.append(button("导入新造型",()=>editor(false),"primary"));
    if(v&&!gaps.length)buttons.append(button("导出皮肤包",()=>downloadSkin(v,r),"ward-export"));

    if(!isClass()&&v&&!gaps.length&&["skin2","skin3"].includes(v.type)){
      if(v.versions.some(x=>x.revision<=r.revision&&x.imported))
        detail.append(node("p","","交接包仅供本机试穿。请在原创电脑提交装扮。"));
      else buttons.append(button("学院装扮投稿",()=>academyOutfit(v,r),"primary"));
    }
    if(isClass()&&v&&!gaps.length&&["astronaut","baby","bee","suit","wizard"].includes(v.type)){
      if(v.versions.some(x=>x.revision<=r.revision&&x.imported))
        detail.append(node("p","","交接包仅供本机试穿。请在原创电脑提交装扮。"));
      else buttons.append(button("Class 装扮投稿",()=>classOutfit(v,r),"primary"));
    }
    detail.append(buttons);
    if(v&&r.revision!==v.versions.length)detail.append(node("p","","当前为旧版，选择最新版本可继续补图。"));
    info.append(detail);
    if(!isClass()){
      const motion=node("div","ward-card");
      motion.append(node("h3","","原作互动"),node("p","","播放原作视频，动作服装以原片为准。"));
      const actionGrid=node("div","ward-clipgrid");
      for(const s of data.spec.videos){
        const url=art(s.key);
        const btn=button(s.label+(url?"":" · 待补"),()=>clip(s,url));
        btn.disabled=!url;btn.dataset.clip=s.key;
        actionGrid.append(btn);
      }
      motion.append(actionGrid);
      if(data.spec.videos.some(s=>!art(s.key)))motion.append(button("到原作补视频",()=>openProject(pid,"assets"),"ward-link"));
      info.append(motion);
      const legacyPanel=node("div","ward-bridge");
      const view=button(legacy?"返回学院分级":"对照 Class 历史分级",()=>{
        legacy=!legacy;paint();
      },"ward-link");
      legacyPanel.append(view,node("p","",legacy?"五图对应 1 / 2–3 / 4–5 / 6–8 / 9–10 级。仅作对照，不能替代十图。":"查看五形态在 Class 旧装扮中的等级对应。"));
      info.append(legacyPanel);
    }else{
      const extra=node("div","ward-card");
      extra.append(node("h3","","钓鱼装扮"),node("p","",fishing()?mode.note:"逐张查看待机、蓄力、抛竿、等候、咬钩与收线。"));
      if(fishing()&&!gaps.length){
        if(r.anchors)extra.append(node("span","ward-ready","支点和六个竿尖已定位"));
        if(v.versions.length===r.revision)extra.append(button(r.anchors?"调整定位":"标记支点和竿尖",()=>calibrate(v,r),"ward-calibrate"));
      }
      extra.append(button("导入钓鱼六姿态",()=>editor(false,true),"ward-link"));
      info.append(extra);
    }
    if(v)requests(info,v,r);
    const more=node("details","ward-more");
    more.append(node("summary","","规格与试穿记录"),node("p","",mode.source+"。"+mode.note),
      node("p","","本机特效预览不计真实积分或使用量。"));
    for(const u of data.uses) {
      const item=data.variants.find(x=>x.id===u.id);
      more.append(node("p","",new Date(u.at).toLocaleString()+" · "+(item?item.name+" R"+u.revision:"恢复原装")));
    }
    info.append(more);
  }
  function updatePicture(effect){
    stop();
    const spec=shape(),index=levelMap()[step()-1],s=spec.slots[index];
    const url=lookup(index,base?"base":choice),view=$(".ward-picture");
    const title=(base?"原装":selectedName())+" · "+s.label;
    const draw=$(".ward-reveal");
    if(draw)draw.disabled=!url;
    view.replaceChildren();
    $(".ward-marker").textContent=base?"原装":selectedName();
    $(".ward-compare").hidden=choice==="base"||fishing();
    $(".ward-compare").textContent=base?"返回试穿":"对比原装";
    $(".ward-compare").setAttribute("aria-pressed",String(base));
    if(url){
      const petArt=image(url,pet.name+" · "+title);
      petArt.onerror=()=>view.replaceChildren(node("strong","ward-absent","图片无法读取，请核对本机素材"));
      if(effect)petArt.className="ward-arrive";
      view.append(petArt);
    }else view.append(node("strong","ward-absent",s.label+" · 尚未导入"));
    $(".ward-lv").textContent=fishing()?pose+" / 6":(legacy?"Class 历史 · Lv.":"Lv.")+level;
    $(".ward-caption").textContent=isClass()&&!fishing()?((base?"原装":selectedName())+" · 第 "+level+" 级"):s.label;
    $(".ward-range").value=step();
    [...$(".ward-samples").children].forEach((b,i)=>b.setAttribute("aria-pressed",String(i===index)));
  }
  function reveal(){
    const url=lookup(levelMap()[level-1],base?"base":choice);
    if(!url)return;
    stop();
    updatePicture();
    const deal=node("div","ward-deal");
    const cards=node("div","ward-cards");
    const text=node("span","ward-demo-note","抽卡预览 · 固定当前造型，不发奖");
    for(const n of [1,2,3]){
      const card=node("div","ward-card-flip");
      card.append(node("div","ward-card-back","✦"));
      if(n===2){
        const face=node("div","ward-card-face");
        face.append(image(url,pet.name),node("strong","",pet.name),node("small","",(base?"原装":selectedName())+" · Lv."+level));
        card.append(face);
      }
      cards.append(card);
    }
    const close=button("返回试穿",()=>{deal.remove();$(".ward-reveal").focus();},"ward-back");
    deal.append(cards,close,text);
    $(".ward-stage").append(deal);
    close.onkeydown=e=>{if(e.key==="Escape")close.click();};
    close.focus({preventScroll:true});
  }
  function burst(text){
    const target=$(".ward-stage");
    target.querySelector(".ward-burst")?.remove();
    const flash=node("strong","ward-burst",text);
    target.append(flash);
    setTimeout(()=>flash.remove(),1150);
  }
  function clip(slot,url){
    stop();
    const view=$(".ward-picture");
    const video=el("video",null,{controls:"",playsinline:"","aria-label":"原作"+slot.label,src:url});
    film=video;
    view.replaceChildren(video);
    $(".ward-marker").textContent="原片 · "+slot.label;
    $(".ward-compare").hidden=false;
    $(".ward-compare").textContent="返回试穿";

    video.onerror=()=>{if(film===video)feedback("原片无法播放，请核对本机文件",true);};
    video.play().catch(()=>{if(film===video)feedback("请在播放器内点击播放");});
    if(matchMedia("(max-width: 920px)").matches)view.scrollIntoView({block:"center"});
  }

  function modal(title,saveLabel,submit){
    const dialog=el("dialog",null,{class:"ward-dialog","aria-label":title});
    const form=el("form"),header=el("header"),footer=el("footer");
    const close=button("×",()=>dialog.close());
    close.setAttribute("aria-label","关闭");
    header.append(el("h2",title),close);
    const fields=node("div","ward-fields");
    const status=node("p","ward-status");status.setAttribute("role","alert");
    const save=node("button","primary",saveLabel);
    save.type="submit";
    footer.append(button("取消",()=>dialog.close()),save);
    form.append(header,fields,status,footer);
    dialog.append(form);
    root.append(dialog);
    const ticket=serial;
    form.onsubmit=async e=>{
      e.preventDefault();
      if(working||ticket!==serial)return;
      working=true;
      const fd=new FormData(form);
      const controls=[...form.elements].filter(n=>!n.disabled);
      for(const n of controls)n.disabled=true;
      status.classList.remove("ward-error");
      status.textContent="正在检查并保存到本机…";
      try{
        const result=await submit(Object.fromEntries(fd));
        dialog.close();
        if(active&&ticket===serial){
          if(result?.keep)feedback(result.msg);
          else await reload(result?.id||choice,result?.revision||rev,result?.msg||"已更新本机待办");
        }
      }catch(e){
        status.textContent=e.message;status.classList.add("ward-error");
        if(!dialog.open)feedback(e.message,true);
      }finally{
        for(const n of controls)n.disabled=false;
        working=false;
      }
    };
    dialog.oncancel=e=>{if(working)e.preventDefault();};
    dialog.onclose=()=>dialog.remove();
    return {dialog,form,fields,status};
  }
  function requests(info,v,r){
    const more=node("details","ward-more");
    const all=data.requests.filter(q=>q.skinId===v.id);
    const task=all.find(q=>["open","claimed"].includes(q.status));
    const labels={open:"待认领",claimed:"补制中",cancelled:"已取消",done:"已完成"};
    more.append(node("summary","",task?"补制预约 · "+labels[task.status]:"补制预约"));
    const buttons=node("div","ward-buttons");
    const update=async(action,q)=>{
      const ticket=serial;
      await call(action,{requestId:q.id});
      if(serial===ticket)await reload(choice,rev,"已更新本机待办");
    };
    if(task){
      more.open=true;
      more.append(node("strong","",task.detail),node("p","","计划 "+task.due+" · "+(task.worker||"待认领")));
      if(task.status==="open")buttons.append(button("认领补制",()=>{
        const m=modal("认领补制","确认认领",async body=>{
          await call("claim",{requestId:task.id,worker:body.worker});
        });
        m.fields.append(box('<label>本机认领人<input required name="worker" maxlength="40" placeholder="创作者或工作位名称"></label>'));
        m.dialog.showModal();
      }));
      else buttons.append(button("标记完成",()=>update("finish",task)));
      buttons.append(button("取消预约",()=>{
        const m=modal("取消补制预约","确认取消",async()=>{await call("cancel",{requestId:task.id});});
        m.fields.append(node("p","","取消此条本机待办，保留已经制作的全部文件。"));m.dialog.showModal();
      }));
    }else if(r.revision===v.versions.length){
      more.append(node("p","","记录一项本机补制计划，人工或已接入的工作位可以认领。"));
      buttons.append(button("预约补制",()=>{
        const m=modal("预约补制","保存预约",async body=>{
          await call("reserve",{id:v.id,revision:r.revision,...body});
        });
        m.fields.append(node("strong","",pet.name+" · "+v.name+" · R"+r.revision),box('<label>需要补制什么<textarea name="detail" required maxlength="180"></textarea></label><label>计划完成日期<input name="due" type="date" required></label>'));
        if(missing().length)m.form.elements.detail.value="补齐 "+missing().map(s=>s.label).join("、");
        m.dialog.showModal();
      }));
    }
    more.append(buttons);
    for(const q of all.filter(o=>!["open","claimed"].includes(o.status)).reverse().slice(0,4))
      more.append(node("p","",labels[q.status]+" · "+q.detail+(q.result?" · R"+q.result:"")));
    info.append(more);
  }



  function calibrate(v,r){
    stop();
    let loaded=false,loading=false;
    let marks=structuredClone(r.anchors||{hip:null,rodTips:{}});
    let index=pose-1,hip=!marks.hip;
    const slots=shape(v).slots;
    const m=modal("钓鱼动作定位","保存定位",async()=>{
      if(loading)throw Error("请等待清单核对完成");
      const result=await call("calibrate",{id:v.id,revision:r.revision,anchors:marks});
      pose=index+1;
      return {...result,msg:result.reused?"定位未变，已保留原版本":"定位已保存至 R"+result.revision+" · 未复制图片"};
    });
    const {dialog,fields,status,form}=m;
    const submit=form.querySelector('button[type="submit"]');
    const head=node("div","ward-drawer"),progress=node("span","ward-incomplete");
    head.append(node("strong","",v.name+" · R"+r.revision),progress);
    const sheet=node("div","ward-anchors"),main=node("div",""),aside=node("div","ward-anchortools");
    const drawing=node("div","ward-target"),photo=image(lookup(index),slots[index].label);
    drawing.tabIndex=0;drawing.setAttribute("role","group");
    drawing.setAttribute("aria-label","在图中选择位置，方向键可微调");
    const pin=node("span","ward-dot hip"),tip=node("span","ward-dot tip");
    pin.title="坐姿支点";tip.title="竿尖位置";
    drawing.append(photo,pin,tip);
    const location=node("p","ward-position");
    main.append(drawing,location);
    const points=node("div","ward-marker-mode");
    const sit=button("坐姿支点",()=>{hip=true;paintPins();});
    const rod=button("竿尖位置",()=>{hip=false;paintPins();});
    points.append(sit,rod);
    const prompt=node("p","","");
    const frames=node("div","ward-pose-switch");
    for(const [n,s] of slots.entries()){
      const tab=button("",()=>{index=n;hip=!marks.hip;render();},"ward-pose");
      tab.append(image(lookup(n),""),node("small","",s.label));
      tab.setAttribute("aria-label",s.label);
      frames.append(tab);
    }
    const pick=el("input",null,{type:"file",accept:".json",hidden:"","aria-label":"选取 Class 钓鱼清单"});
    const read=button("读取已有定位",()=>pick.click(),"secondary ward-read-poses");
    const note=node("p","ward-hint","已有 Class 的钓鱼清单？匹配六张原图后可直接带入位置。");
    const undo=button("恢复本次修改前的位置",()=>{
      marks=structuredClone(r.anchors||{hip:null,rodTips:{}});
      hip=!marks.hip;loaded=false;status.textContent="";render();
    },"ward-link");
    aside.append(points,prompt,frames,read,pick,note,undo);
    sheet.append(main,aside);
    fields.append(head,sheet);
    function total(){return Number(!!marks.hip)+Object.keys(marks.rodTips).length;}
    function put(dot,point){
      dot.hidden=!point;
      if(point){dot.style.left=point.x*100+"%";dot.style.top=point.y*100+"%";}
    }
    function paintPins(){
      put(pin,marks.hip);put(tip,marks.rodTips[slots[index].key]);
      sit.setAttribute("aria-pressed",String(hip));rod.setAttribute("aria-pressed",String(!hip));
      pin.classList.toggle("active",hip);tip.classList.toggle("active",!hip);
      const here=hip?marks.hip:marks.rodTips[slots[index].key];
      location.textContent=slots[index].label+" · "+(hip?"共用支点":"竿尖")+"  "+(here?here.x.toFixed(3)+" , "+here.y.toFixed(3):"待定位");
      prompt.textContent=hip?"点选伙伴坐下的位置，六个动作共用。":"点选图中的竿尖，再选择下一个动作。";
      const done=total();
      progress.textContent=done+" / 7 已定位";
      progress.className=done===7?"ward-ready":"ward-incomplete";
      submit.disabled=loading||done!==7||working;
      note.textContent=loaded?"六张原图均匹配，只带入位置。保存前仍可微调。":"可从已有 Class 钓鱼清单匹配六张原图，再带入位置。";
      [...frames.children].forEach((tab,n)=>{
        tab.setAttribute("aria-pressed",String(index===n));
        tab.classList.toggle("marked",!!marks.rodTips[slots[n].key]);
      });
    }
    function render(){
      if(photo.getAttribute("src")!==lookup(index))photo.src=lookup(index);
      photo.alt=slots[index].label;
      paintPins();
    }
    function assign(x,y){
      if(working||loading)return;
      const snap=n=>Math.min(1,Math.max(0,Math.round(n*1000)/1000));
      const position={x:snap(x),y:snap(y)};
      if(hip)marks.hip=position;else marks.rodTips[slots[index].key]=position;
      status.textContent="";
      paintPins();
    }
    drawing.onclick=e=>{
      if(!photo.complete||!photo.naturalWidth)return;
      const box=drawing.getBoundingClientRect();
      assign((e.clientX-box.left)/box.width,(e.clientY-box.top)/box.height);
    };
    drawing.onkeydown=e=>{
      const pos=hip?marks.hip:marks.rodTips[slots[index].key];
      if(!pos||!["ArrowUp","ArrowLeft","ArrowRight","ArrowDown"].includes(e.key))return;
      e.preventDefault();
      const by=e.shiftKey ? .01 : .001;
      assign(pos.x+(e.key==="ArrowRight"?by:e.key==="ArrowLeft"?-by:0),
        pos.y+(e.key==="ArrowDown"?by:e.key==="ArrowUp"?-by:0));
    };
    pick.onchange=async()=>{
      const file=pick.files[0];pick.value="";
      if(!file||loading)return;
      loading=true;read.disabled=true;paintPins();
      status.classList.remove("ward-error");status.textContent="正在核对六张图…";
      try{
        if(file.size>1048576||!file.size)throw Error("请选择不超过 1 MiB 的 Class 钓鱼清单");
        const text=await file.text();
        if(!dialog.open)return;
        const catalog=JSON.parse(text);
        const result=await call("reference",{id:v.id,revision:r.revision,catalog});
        if(!dialog.open)return;
        marks=result.anchors;hip=false;loaded=true;
        status.textContent="";
      }catch(e){
        status.textContent=e instanceof SyntaxError?"清单格式无效，请选择原 JSON 文件":e.message;
        status.classList.add("ward-error");
      }finally{loading=false;read.disabled=false;paintPins();}
    };
    render();
    dialog.showModal();
  }
  function fittingPreview(){
    stop();
    const {spec}=data,{profiles,levelMap:atLevel}=spec.fitting;
    const dialog=el("dialog",null,{class:"ward-dialog ward-adoption","aria-label":"领养换装预演"});
    const header=el("header"),exit=button("×",()=>dialog.close());
    exit.setAttribute("aria-label","关闭预演");
    const title=node("div","");
    title.append(node("h2","","领养换装预演"),node("p","",spec.label+" · "+pet.name+" / "+selectedName()));
    header.append(title,exit);
    const bar=node("div","ward-drawer");
    const state=el("select",null,{"aria-label":"模拟换装条件"});
    for(const row of profiles)state.append(option(row.id,row.name));
    const caption=node("strong","ward-adopt-lv");
    bar.append(caption,state);
    const split=node("div","ward-adopt-split"),old=node("div",""),current=node("div","");
    split.append(old,current);
    const message=node("div","ward-adopt-result");
    message.setAttribute("role","status");
    const levels=node("div","ward-adopt-levels");
    const hint=node("p","ward-hint","本机模拟同一只已领养伙伴。切换条件查看各级效果，不读取学生档案，不扣积分。");
    const back=button("返回试穿",()=>dialog.close(),"secondary ward-adopt-close");
    let index=level-1,original=false;
    const actions=node("div","ward-adopt-actions");
    const changeLook=button("恢复原装",()=>{original=!original;render();},"ward-adopt-switch");
    actions.append(back,changeLook);
    function place(panel,url,label,alt){
      panel.replaceChildren(node("span","",label));
      if(!url){panel.append(node("small","","缺少这一级原图"));return;}
      const img=image(url,alt);
      img.onerror=()=>{
        if(!panel.contains(img))return;
        img.replaceWith(node("small","","本机文件不可用"));
        message.className="ward-adopt-result hold";
        message.textContent="图片暂不可用，请核对本机素材。";
      };
      panel.append(img);
    }
    function available(profile,n){
      const i=atLevel[n];
      if(!profile.levels[n])return profile.reason;
      if(!lookup(i,"base"))return "原装缺图";
      if(!lookup(i))return "当前形态还未补齐";
      return "";
    }
    function render(){
      const scenario=profiles.find(row=>row.id===state.value);
      const slot=atLevel[index],blocked=available(scenario,index);
      const label=spec.slots[slot].label;
      const equipped=atLevel.filter((_,i)=>!available(scenario,i)).length;
      caption.textContent="Lv."+(index+1)+(isClass()?"":" · "+label);
      place(old,lookup(slot,"base"),"原装",pet.name+" · 原装");
      const useBase=blocked||original;
      place(current,lookup(slot,useBase?"base":choice),blocked?"保持原装":original?"已恢复原装":selectedName(),
        pet.name+" · "+(useBase?"原装":selectedName()));
      changeLook.textContent=original?"重新穿上":"恢复原装";
      changeLook.disabled=!!blocked;
      message.className="ward-adopt-result"+(blocked?" hold":"");
      message.textContent=(blocked?blocked+"，保持原装":original?"已恢复原装，保留已解锁装扮":"当前等级可换装")+" · "+equipped+"/10 级可穿";
      [...levels.children].forEach((b,n)=>{
        const why=available(scenario,n);
        b.setAttribute("aria-pressed",String(index===n));
        b.setAttribute("aria-label","查看 "+(n+1)+" 级 · "+(why||"可换装"));
        b.title=why||"可换装";
        b.classList.toggle("wait",!!why);
        b.lastChild.textContent=why?"原装":"可穿";
      });
    }
    state.onchange=render;
    for(let n=0;n<10;n++){
      const b=button("",()=>{index=n;render();},"ward-lv-choice");
      b.append(node("strong","","Lv."+(n+1)),node("small",""));
      levels.append(b);
    }
    dialog.append(header,bar,split,message,levels,hint);
    if(!isClass()&&spec.levelMap.some((x,i)=>x!==atLevel[i]))
      dialog.append(node("p","ward-hint","此处按学院换装规则每两级一形态，作品原有的自定义分级保留。"));
    dialog.append(actions);
    dialog.onclose=()=>dialog.remove();
    root.append(dialog);
    render();
    dialog.showModal();
  }
  function transferStrip(items){
    const grid=node("div","ward-transfer-strip");
    for(const {label,src} of items){
      const cell=node("div","");
      cell.append(image(src,label),node("small","",label));
      grid.append(cell);
    }
    if(items.length===6)grid.classList.add("six");
    return grid;
  }
  function academyOutfit(v,r,readOnly=false,lookup){
    const args=readOnly?{}:{id:v.id,revision:r.revision},stamp=serial;
    const title=readOnly?"我的学院投稿":"学院装扮投稿";
    const dialog=el("dialog",null,{class:"ward-dialog wardrobe-post hs-ward-post","aria-label":title});
    const head=node("header",""), close=button("关闭",()=>dialog.close());
    const panel=node("div","ward-post-fields"), status=node("p","ward-status"), actions=node("footer","");
    const live=()=>dialog.open&&(readOnly||stamp===serial);
    let busy=false,info,username,session;
    const send=(action,extra={})=>readOnly?api("/api/skins/v1/"+action,{session,...extra}):call(action,{...args,session,...extra});
    head.append(node("h2","",title),close);
    status.setAttribute("role","status");
    dialog.append(head);
    if(!readOnly){
      const grid=node("div","ward-post-grid"), label=data.spec.types.find(t=>t.id===v.type).name;
      for(const slot of data.spec.slots){
        const pic=node("figure","");
        pic.append(image(skinUrl(r.assets[slot.key]),slot.label),node("figcaption","",slot.label));
        grid.append(pic);
      }
      dialog.append(node("strong","",v.pet+"  ·  "+v.name+"  /  "+label+"  ·  本机 v"+r.revision),grid);
    }else dialog.classList.add("ward-projects");
    dialog.append(panel,status,actions);
    (lookup?document.body:readOnly?document.querySelector("#academy-area"):root).append(dialog);
    dialog.showModal();
    const disconnect=()=>{if(session)send("hsclose").catch(()=>{});session=null;};
    const leave=()=>dialog.close();
    if(readOnly)window.addEventListener("hashchange",leave);
    dialog.oncancel=e=>{if(busy&&!readOnly)e.preventDefault();};
    dialog.onclose=()=>{window.removeEventListener("hashchange",leave);disconnect();dialog.remove();};
    function note(message,bad=false){
      status.textContent=message;status.classList.toggle("ward-error",bad);
    }
    function command(title,fn,kind="secondary"){
      return button(title,async()=>{
        if(busy||!live())return;
        busy=true;
        const buttons=[...dialog.querySelectorAll("button,input,select,textarea")].filter(e=>!e.disabled);
        buttons.forEach(e=>e.disabled=true);
        try{await fn();}
        catch(e){note(e.message==="fetch failed"?"学院暂时无法连接。请检查网络后刷新状态，原作与进度已保留。":e.message,true);}
        finally{buttons.forEach(e=>e.disabled=false);busy=false;}
      },kind);
    }
    function consent(parent,text){
      const row=node("label","ward-post-consent"),box=el("input",null,{type:"checkbox"});
      row.append(box,document.createTextNode(text));parent.append(row);return box;
    }
    const secret=()=>el("input",null,{type:"password",placeholder:"学院密码","aria-label":"学院密码",autocomplete:"off",maxlength:1024});
    function login(){
      disconnect();
      const user=el("input",null,{type:"text",placeholder:"本人学院主账号","aria-label":"学院主账号",autocomplete:"off"});
      const credential=secret(),fields=node("div","hs-ward-log");
      fields.append(user,credential);
      const explain=node("p","","在 "+info.origin+" 核对本人原作。账号密码不保存，关闭后断开。");
      panel.replaceChildren(explain,fields);
      const legal=node("div","hs-ward-links");
      for(const [title,href] of [["用户协议","/terms.html"],["隐私政策","/privacy.html"]])
        legal.append(el("a",title,{href:info.origin+href,target:"_blank",rel:"noopener noreferrer"}));
      panel.append(legal);
      const agree=consent(panel,"我已阅读并同意学院用户协议和隐私政策。");
      note(lookup?"连接后核对本人投稿。制作动态需单独确认，关闭核对结果即断开。":readOnly?"只查询本人投稿和装扮进度，不会上传、送审或修改作品。":"只匹配本人已审核通过且原图一致的作品，不会新建宠物。");
      if(!lookup && readOnly && info.meritRule)note("连接后查询本人投稿与创作贡献。登记或申诉均需本人单独确认。");
      actions.replaceChildren(command("连接学院账号",async()=>{
        if(!user.value.trim()||!credential.value||!agree.checked)return note("请填写主账号和密码，并勾选协议。",true);
        note("正在核对本人原作…");
        const password = credential.value;
        const req=send(readOnly?"hsreadlogin":"hslogin",{username:user.value.trim(),password,accepted:true,policy:info.seal,manageMerit:!!(readOnly&&!lookup&&info.meritRule)});
        credential.value="";
        const result=await req;
        session=result.session;username=result.username;
        if(!live()){disconnect();return;}
        show(result.items);
      },"primary"));
    }
    const meritStates={eligible:"可登记",credited:"已登记",revoked:"已撤销",appealing:"复核中",restored:"已恢复",upheld:"维持撤销",unknown:"待核对"};
    const reasons={delivery:"独立审核与正式上架",duplicate:"重复登记",evidence:"交付记录不符",rights:"权属依据不足",
      authorship:"请核对作者与权属",distinct:"属于独立作品",recheck:"请复核交付凭据",verified:"交付及权属复核通过",insufficient:"凭据仍不完整"};
    const terms="已独立审核并上架的原作每件 1 分。同一作品或同套素材只记一次，和点赞、发动态或助手数量无关。不可兑换现金及课堂积分。";
    function meritForm(p,items){
      const m=p.merit,appeal=m.status==="revoked",verb=appeal?"申诉":"登记";
      const summary=node("section","ward-balance");
      summary.append(node("strong","",p.name+" · "+(appeal?"复核申请":"登记创作贡献")),
        node("p","",appeal?"撤销原因 · "+reasons[m.events.at(-1).reason]:terms),
        node("small","",username+"　·　学院主账号　·　原作版本 "+m.version));
      panel.replaceChildren(summary);
      let choices;
      if(appeal){
        choices=el("select",null,{"aria-label":"申诉原因"});
        choices.append(option("","选择申诉原因"),...["recheck","distinct","authorship"].map(k=>option(k,reasons[k])));
        panel.append(choices);
      }
      note(appeal?"仅能申诉一次，复核前分数不变。":"只登记这件已上架原作的贡献，不重新上传或发动态。");
      const back=command("返回投稿",()=>show(items));
      const submit=command("确认"+verb,async()=>{
        if(appeal&&!choices.value)return note("请选择申诉原因。",true);
        note("正在等待学院回执…");
        try{
          const receipt=await send("hsmerit",{work:p.id,ticket:m.ticket,action:appeal?"appeal":"register",
            confirmed:true,...(appeal?{reason:choices.value}:{})});
          if(!live())return;
          p.merit=receipt;
          show(items);
          note(p.name+" · "+(appeal?"申诉已收到，请在流水里查看复核进度。":"已登记 1 分创作贡献，可展开流水核对。"));
        }catch(e){
          if(live()){
            actions.replaceChildren(command("刷新状态",async()=>show((await send("hsprojects")).items)),command("重新连接",prepare));
            note(e.message,true);
          }
        }
      },"primary");
      if(choices){submit.disabled=true;choices.onchange=()=>{submit.disabled=!choices.value;};}
      actions.replaceChildren(back,submit);
      panel.scrollTop=0;dialog.scrollTop=0;
    }
    function meritRow(p,items){
      const m=p.merit,box=node("section","ward-merit"),row=node("div","ward-project-title");
      const display=m.status==="eligible"?"可登记 1 分":m.status==="unknown"?"请刷新核对":m.balance+" 分 · "+meritStates[m.status];
      row.append(node("strong","","创作贡献"),node("span","",display));
      if(m.ticket)row.append(command(m.status==="revoked"?"提交申诉":"登记贡献",()=>meritForm(p,items),"primary"));
      box.append(row);
      if(m.events?.length){
        const log=node("details","");
        log.append(node("summary","","查看贡献流水 · "+reasons[m.events.at(-1).reason]));
        for(const e of m.events){
          const entry=node("div","ward-merit-entry");
          entry.append(node("time","",new Date(e.at).toLocaleString()),node("span","",reasons[e.reason]),node("b","",(e.delta>0?"+":"")+e.delta));
          log.append(entry);
        }
        log.append(node("small","","规则 "+m.rule+"　原作版本 "+m.version+"　凭据 "+m.proof),node("code","",m.id));
        box.append(log);
      }
      return box;
    }
    function showProjects(items){
      actions.replaceChildren(command("刷新状态",async()=>{
        note("正在读取学院最新记录…");
        try{show((await send("hsprojects")).items);}
        catch(e){if(live()){panel.replaceChildren();actions.replaceChildren(command("重新连接",prepare));disconnect();}throw e;}
      }));
      if(!items.length)return note("此账号暂无投稿记录。本机制作或导出的作品需另行投稿。");
      if(!lookup && info.meritRule){
        const summary=node("section","ward-balance");
        const incomplete=items.some(p=>p.merit?.status==="unknown");
        const total=items.reduce((n,p)=>n+(p.merit?.balance||0),0);
        summary.append(node("strong","",incomplete?"创作贡献 · 待刷新":"我的创作贡献　"+total+" 分"),node("p","",terms));
        panel.append(summary);
      }
      const labels={draft:"私人草稿",uploading:"上传中",ready:"素材已齐，待送审",pending:"待审核",
        approved:"审核通过，尚未确认上架",rejected:"已退回",published:"已上架",unknown:"状态待核对"};
      const card=(p,child=false)=>{
        const row=node(child?"section":"article",child?"ward-project-child":"ward-project");
        const title=node("div","ward-project-title");
        title.append(node("strong","",(child?"装扮 · ":"")+p.name),node("span","ward-project-state "+p.state,labels[p.state]||labels.unknown));
        const counts="形态图 "+p.images+"/5"+(child?"":"　动作视频 "+p.videos+"/4");
        row.append(title,node("p","ward-project-media",counts));
        const a=p.activity;
        if(a && a.status!=="new"){
          const label={pending:"待审核",published:"审核通过",withdrawn:"已撤回",rejected:"已退回",removed:"已下架"};
          row.append(node("p","ward-project-media","AI 制作动态 · "+label[a.status]+(a.available?"":" · 暂不展示")));
        }
        if(p.reason)row.append(node("p","ward-error","退回原因　"+p.reason));
        const details=node("details","");
        details.append(node("summary","","作品编号"+(p.revision?" · 版本 "+p.revision:"")),node("code","",p.id));
        if(p.petId)details.append(node("p","","学院宠物编号　"+p.petId));
        row.append(details);
        return row;
      };
      for(const p of items){
        const original=card(p);
        if(!lookup && p.merit)original.append(meritRow(p,items));
        if(lookup && p.images===5 && p.videos===4)original.append(command("与本机版本核对",async()=>{
          note("正在核对原作编号、版本与 9 份素材…");
          const result=await lookup.read(session,p.id);
          if(live()){
            const next=lookup.show(result);
            if(result.activity && next?.open){
              // Keep this existing owner connection only until the receipt is closed.
              dialog.onclose=()=>{window.removeEventListener("hashchange",leave);dialog.remove();};
              next.addEventListener("close",disconnect,{once:true});
            }
            dialog.close();
          }
        }));
        for(const outfit of p.outfits)original.append(card(outfit,true));
        panel.append(original);
      }
      note(lookup?"请选择「"+lookup.name+"」对应的完整原稿。只核对状态，不改变投稿。":"最近 "+items.length+" 个学院原作及当前装扮，最多显示 20 个原作。");
    }
    function show(items,picked){
      if(!live())return;
      const account=node("div","ward-post-user");
      account.append(node("strong","",username+"  ·  学院主账号"),command("切换账号",login));
      panel.replaceChildren(account);
      if(readOnly)return showProjects(items);
      actions.replaceChildren(command("刷新状态",async()=>show((await send("hslist")).items,picked)));
      if(!items.length)return note("没有匹配的本人原作。请核对账号和五张定稿图，历史公开宠物需先确认归属。",true);
      if(items.length>1){
        const select=el("select",null,{"aria-label":"选择学院原作"});
        select.append(option("","选择要绑定的原作"),...items.map(p=>option(p.originalId,p.name+" · "+p.originalId)));
        select.value=picked||"";
        select.onchange=()=>show(items,select.value);panel.append(select);
        if(!select.value)return note("找到多条原作，请按平台编号选择。");
      }
      const p=items.length===1?items[0]:items.find(x=>x.originalId===picked);
      picked=p.originalId;
      const body={originalId:picked,seal:p.seal};
      const detail=node("div","ward-post-detail");
      const states={new:"新装扮",revise:"修改后再投",draft:"私人草稿",pending:"待审核",approved:"审核通过 · 未公开",rejected:"已退回",conflict:"位置已占用"};
      const progress=node("strong","",states[p.state]+"  ·  "+p.count+" / 5");
      const meter=el("progress",null,{max:5,value:p.count,"aria-label":"已回读的形态图"});
      const proof=node("details","ward-post-receipt");
      proof.append(node("summary","","学院原作与装扮回执"),node("p","","原作 "+picked),
        node("p","","原作版本 "+p.version));
      if(p.id)proof.append(node("p","","装扮 "+p.id+" · 修订 "+p.revision));
      if(p.submittedAt)proof.append(node("p","","送审时间 "+new Date(p.submittedAt).toLocaleString()));
      detail.append(progress,meter,proof);panel.append(detail);
      if(p.reason)detail.append(node("p","ward-post-reason",p.reason));
      if(["new","revise"].includes(p.state)||p.state==="draft"&&p.count<5){
        const source=el("textarea",null,{maxlength:240,placeholder:"请注明真实创作方式、工具或授权来源","aria-label":"素材来源",rows:2});
        source.value=p.source;source.readOnly=!!p.source;
        const credential=secret();credential.placeholder="再次验密，授权本次保存";
        detail.append(source,credential);
        const allowed=consent(detail,"我有权上传此装扮，授权本次补齐五张图，仅保存私人草稿。");
        note("本次授权限这一套图片，15 分钟内有效。原作和视频保持不变。");
        actions.append(command(p.state==="draft"?"续传剩余图片":"仅保存私人草稿",async()=>{
          if(!allowed.checked||!credential.value||source.value.trim().length<3)return note("请填写来源、确认授权并验密。",true);
          const password = credential.value;
          const wait=send("hsdraft",{...body,authorized:true,password,source:source.value.trim()});
          credential.value="";note("正在按形态保存。若中断，请先刷新状态。");
          const timer=setInterval(async()=>{
            try{const x=await send("hsprogress");if(x.count>=p.count){meter.value=x.count;progress.textContent="已回读 "+x.count+" / 5";}}catch{}
          },900);
          try{const saved=await wait;show([saved],picked);}
          finally{clearInterval(timer);}
        },"primary"));
      }else if(p.state==="draft"){
        const policy=node("details",""),terms=info.agreement;
        policy.append(node("summary","","投稿协议 · "+terms.version),...terms.paragraphs.map(t=>node("p","",t)));
        detail.append(node("p","","来源 · "+p.source),policy);
        const agreed=consent(detail,"我已核对五张图及素材来源，同意投稿协议并送交学院审核。");
        note("已存为私人草稿。现在关闭可稍后再送审。");
        actions.append(command("确认送审",async()=>{
          if(!agreed.checked)return note("请先核对图片及投稿协议。",true);
          note("正在逐张核对服务器图片与原稿…");
          show([await send("hssubmit",{...body,accepted:true})],picked);
        },"primary"));
      }else note(({pending:"已交学院审核。可随时回来刷新结果。",approved:"已完成装扮审核，暂未开放线上穿戴。",rejected:"请根据退回说明另存新版，原稿继续保留。"})[p.state]||"请先核对原版本。");
    }
    async function prepare(){
      note(readOnly?"正在检查学院是否开放投稿查询…":"正在检查学院是否开放单套装扮投稿…");
      actions.replaceChildren(command("重新连接",prepare));
      try{info=await send(readOnly?"hsreadpolicy":"hspolicy");if(live())login();}
      catch(e){note(e.message==="fetch failed"?"学院暂时无法连接。请检查网络后刷新状态，原作与进度已保留。":e.message,true);}
    }
    prepare();
  }
  // An inbox selection is temporary. It only narrows the existing editor and
  // posting dialog, and never claims a wish or grants upload permission.
  function currentWish(v){
    return selectedWish?.local===pid&&selectedWish.key===v.type&&selectedWish.variantId===v.id?selectedWish:null;
  }
  function paintWish(){
    const bar=$(".ward-wish-binding");
    if(!bar)return;
    bar.replaceChildren();
    const row=selectedWish;
    bar.hidden=!row||row.local!==pid;
    if(bar.hidden)return;
    const info=node("div","");
    info.append(node("b","",row.name+" · "+row.theme),node("small","",row.purpose+"　·　Class 原作尾号 "+row.suffix));
    const current=data.variants.find(v=>v.id===row.variantId);
    if(current)info.append(node("small","","本机装扮 · "+current.name));
    bar.append(info,button("回到装扮",()=>{if(current)choose(current.id,current.versions.at(-1).revision);}),button("退出接续",()=>{
      selectedWish=null;paintWish();feedback("已退出本次接续。本机作品与 Class 心愿均保留。");
    },"ward-link"));
  }
  function wishInbox(){
    stop();
    const stamp=serial,dialog=el("dialog",null,{class:"ward-dialog ward-wishes","aria-label":"收到的 Class 心愿"});
    const head=node("header",""),panel=node("div","ward-wish-list"),nav=node("footer","");
    const status=node("p","ward-status"),account=node("strong","ward-wish-account");
    status.setAttribute("role","status");
    const filters=el("select",null,{"aria-label":"心愿进度"});
    for(const [id,title] of [["active","待回应和制作中"],["reviewing","审核中"],["all","全部进度"]])filters.append(option(id,title));
    head.append(node("h2","","收到的 Class 心愿"),button("关闭",()=>dialog.close()));
    const tools=node("div","ward-wish-tools");
    tools.append(account,filters);
    dialog.append(head,tools,panel,status,nav);
    root.append(dialog);dialog.showModal();
    dialog.onclose=()=>dialog.remove();
    let busy=false,current=1;
    const here=()=>active&&stamp===serial&&dialog.open;
    const act=async work=>{
      if(busy||!here())return;
      busy=true;panel.inert=nav.inert=filters.disabled=true;
      status.textContent="正在核对本人心愿…";status.classList.remove("ward-error");
      try{await work();}catch(e){
        status.textContent=e.message;status.classList.add("ward-error");
      }finally{busy=false;panel.inert=nav.inert=filters.disabled=false;}
    };
    function next(n){return act(()=>load(n));}
    filters.onchange=()=>next(1);
    function reconnect(){
      panel.replaceChildren();account.textContent="Class 创作者";
      nav.replaceChildren(button("打开 Class 登录",()=>act(async()=>{
        await api("/api/classroom/login",{});
        status.textContent="完成登录后，在这里连接账号。";
      })),button("连接账号",()=>act(async()=>{
        await api("/api/classroom/connect",{});await load(1);
      }),"primary"),button("重新读取",()=>next(current)));
    }
    async function selectWish(item,v){
      const result=await call("outfitpick",{link:item.link});
      if(!here())return;
      const wish={...result.wish,local:pid};
      dialog.close();
      if(v) {
        selectedWish={...wish,variantId:v.id};paintWish();
        choose(v.id,v.versions.at(-1).revision);
        feedback("已选中「"+v.name+"」。请检查图片，完成后点「Class 装扮投稿」。");
      } else editor(false,false,wish);
    }
    function entry(item){
      const row=node("article","ward-wish-entry");
      const heading=node("div","ward-wish-tools");
      heading.append(node("b","",item.name+" · "+item.theme),node("span","ward-wish-tag",item.label));
      row.append(heading,node("small","",item.purpose+" · 原作尾号 "+item.suffix));
      if(item.deadline)row.append(node("p","","请在 "+new Date(item.deadline*1000).toLocaleDateString("zh-CN")+" 前到 Class 开工。"));
      if(item.credit)row.append(node("p","","贡献记录 · "+item.credit));
      if(item.link&&item.name===pet.name){
        const existing=data.variants.filter(v=>v.type===item.key&&!v.versions.some(r=>r.imported));
        const actions=node("div","ward-wish-action");
        for(const v of existing){
          const r=v.versions.at(-1);
          const name=v.name+" · "+Object.keys(r.assets).length+"/10";
          const open=button("接着制作",()=>act(()=>selectWish(item,v)),"primary");
          const pair=node("div","ward-wish-option"),preview=node("span","ward-thumb");
          const a=r.assets["academy-10"]||Object.values(r.assets).at(-1);
          if(a)preview.append(image(skinUrl(a),""));
          pair.append(preview,node("span","",name),open);actions.append(pair);
        }
        actions.append(button(existing.length?"另外导入一套":"导入这套装扮",()=>act(()=>selectWish(item)),existing.length?"secondary":"primary"));
        row.append(actions);
      }else if(item.link){
        row.append(node("p","","请先在皮肤中心选择本机「"+item.name+"」，再来接续。"));
      }else if(["open","reserved","claimed"].includes(item.state)){
        row.append(node("p","","在 Class 开发者中心确认开工并关联后，即可回到这里制作。"));
      }
      return row;
    }
    async function load(page){
      let result;
      try{result=await call("outfitwishes",{page,filter:filters.value});}
      catch(e){reconnect();throw e;}
      if(!here())return;
      current=result.page;
      account.textContent=result.account+" · 本机选中「"+pet.name+"」";
      panel.replaceChildren(...result.items.map(entry));
      if(!result.items.length)panel.append(node("p","ward-wish-blank","这一页暂无符合条件的心愿。"));
      nav.replaceChildren();
      if(current>1)nav.append(button("上一页",()=>next(current-1)));
      nav.append(node("small","","第 "+current+" 页"),button("刷新心愿",()=>next(current)));
      if(result.more)nav.append(button("下一页",()=>next(current+1)));
      status.textContent="只读取本人进度。选择装扮后先在本机制作，投稿时单独确认。";
    }
    next(1);
  }
  function classOutfit(v,r){
    const request=currentWish(v);
    if(selectedWish&&!request)throw Error("请先返回已接续的装扮，或退出接续后再选择其他投稿。");
    const args={id:v.id,revision:r.revision},stamp=serial;
    if(request)args.link=request.link;
    const dialog=el("dialog",null,{class:"ward-dialog wardrobe-post","aria-label":"Class 装扮投稿"});
    const close=button("关闭",()=>dialog.close());
    const panel=node("div","ward-post-fields"),status=node("p","ward-status"),actions=node("footer","");
    const head=node("header","");
    status.setAttribute("role","status");
    const label=data.spec.types.find(t=>t.id===v.type).name;
    head.append(node("h2","","Class 装扮投稿"),close);
    const pictures=node("div","ward-post-grid");
    for(const [i,key] of v.slots.entries()){
      const unit=node("figure","");
      unit.append(image(skinUrl(r.assets[key]),"第 "+(i+1)+" 级"),node("figcaption","","Lv."+(i+1)));
      pictures.append(unit);
    }
    dialog.append(head,node("strong","",v.pet+"  ·  "+label+"  /  本机 v"+r.revision),pictures,panel,status,actions);
    root.append(dialog);dialog.showModal();
    let busy=false,page=1,selected=null;
    dialog.oncancel=e=>{if(busy)e.preventDefault();};
    dialog.onclose=()=>dialog.remove();
    function note(message,bad=false){
      status.textContent=message;status.classList.toggle("ward-error",bad);
    }
    function command(title,fn,kind="secondary"){
      return button(title,async()=>{
        if(busy||stamp!==serial)return;
        busy=close.disabled=true;
        const inputs=[...dialog.querySelectorAll("button,input,textarea,select")].filter(e=>!e.disabled);
        inputs.forEach(e=>e.disabled=true);
        try{await fn();}
        catch(e){note(e.message,true);}
        finally{busy=close.disabled=false;inputs.forEach(e=>e.disabled=false);}
      },kind);
    }
    const reload=()=>command("刷新状态",()=>load(page));
    const login=()=>command("打开 Class 登录",async()=>{
      await api("/api/classroom/login",{});
      note("在 Class 窗口登录后，回到这里点「连接账号」。");
    });
    const connect=()=>command("连接账号",()=>load(1,true),"primary");
    async function load(n,attach=false){
      note("正在读取本人的 Class 作品…");
      try{
        if(attach)await api("/api/classroom/connect",{});
        const result=await call("outfitlist",{...args,page:n});
        if(!dialog.open||stamp!==serial)return;
        page=result.page;
        const owner=node("div","ward-post-user");
        owner.append(node("b","","Class · "+result.account),node("span","","第 "+page+" / "+result.pages+" 页"));
        if(result.wish)owner.append(node("strong","ward-wish-tag",result.wish.purpose+" · 已关联心愿"));
        const choose=el("select",null,{"aria-label":"本人已上架作品"});
        const group=node("div","ward-post-target");
        panel.replaceChildren(owner,group);
        actions.replaceChildren(reload());
        note("");
        const pages=node("div","ward-buttons");
        if(page>1)pages.append(command("上一页",()=>load(page-1)));
        if(page<result.pages)pages.append(command("下一页",()=>load(page+1)));
        if(pages.childElementCount)panel.append(pages);
        if(!result.items.length){
          group.append(node("p","","本页没有名为「"+result.name+"」的已上架作品。请核对 Class 账号、本机原作名称或翻页。"));
          return;
        }
        choose.append(option("","请选择要补充的原作"));
        for(const item of result.items)choose.append(option(item.project,item.name+" · "+item.project.slice(-8)));
        group.append(choose);
        const target=node("div","ward-post-detail");group.append(target);
        function show(item){
          selected=item?.project;
          target.replaceChildren();actions.replaceChildren(reload());note("");
          if(!item)return;
          const body={...args,project:item.project,seal:item.seal};
          const states={new:"可新增装扮",draft:"私人草稿",pending:"等待管理员审核",delivery:"审核通过 · 等待目录交付",
            published:"已进入 Class 目录",rejected:"已退回",blocked:"暂不可投稿"};
          const meter=el("progress",null,{max:"10",value:String(item.count)});
          const receipt=node("details","ward-post-receipt");
          receipt.append(node("summary","",item.submission?"查看投稿回执":"查看原作编号"),
            node("p","","原作 "+item.project));
          if(item.submission)receipt.append(node("p","","投稿 "+item.submission));
          const progress=node("b","",states[item.state]+"  ·  "+item.count+" / 10");
          target.append(receipt,progress,meter);
          if(item.reason)target.append(node("p","ward-post-reason",item.reason));
          if(item.state==="published")target.append(node("p","","老师可以到 Class 皮肤库认领，再到已领养伙伴的衣柜中换上。"));
          if(item.state==="pending")target.append(node("p","","管理员可在 Class「作品审核台」逐级对照原图。审核期间原来的伙伴和装扮照常使用。"));
          function consent(text){
            const c=el("input",null,{type:"checkbox"}),wrap=node("label","ward-post-consent");
            wrap.append(c,node("span","",text));target.append(wrap);
            c.onchange=()=>{if(status.classList.contains("ward-error"))note("");};
            return c;
          }
          const writable=item.state==="new"||item.state==="draft"&&item.count<10;
          if(writable){
            const source=el("textarea",null,{"aria-label":"素材来源",placeholder:"请填写实际创作方式、工具或授权来源（5 至 500 字）",maxlength:500,rows:2});
            source.value=item.source;
            source.readOnly=item.state!=="new";
            target.append(source);
            const rights=consent("我已核对原作和十级图片，有权将本套装扮上传到该作品的私人草稿。");
            actions.append(command(item.state==="new"?"仅保存私人草稿":"续传剩余图片",async()=>{
              if(!rights.checked||source.value.trim().length<5)return note("请填写来源并勾选本人授权。",true);
              note("正在逐张保存，完成后请单独确认送审。");
              const timer=setInterval(async()=>{
                try{
                  const x=await call("outfitprogress",body);
                  if(x.count!=null){meter.value=x.count;progress.textContent="正在保存 · "+x.count+" / 10";}
                }catch{}
              },550);
              try{
                show(await call("outfitdraft",{...body,authorized:true,source:source.value.trim()}));
                note("十张图均已在 Class 草稿中核对。原装扮仍可使用。");
              }catch(e){note(e.message+"。请点「刷新状态」核对已保存的等级后继续。",true);}
              finally{clearInterval(timer);}
            },"primary"));
          }else if(item.state==="draft"){
            target.append(node("p","","本次来源 · "+item.source));
            const adult=consent("我已年满 18 周岁。");
            const accept=consent("我有权投稿并同意向平台和用户授予非独占的无偿教学使用许可，本人保留原权利。");
            const terms=el("a","阅读 Class 共创条款",{href:"https://class.bjcwyuan.com/api/developer-hub#terms",target:"_blank",rel:"noopener noreferrer"});
            target.append(terms);
            actions.append(command("确认送审",async()=>{
              if(!adult.checked||!accept.checked)return note("请本人确认年龄及教学许可。",true);
              note("正在送审并回读投稿编号…");
              const sent=await call("outfitsubmit",{...body,adult:true,licence:true});
              if(request){delete args.link;selectedWish=null;paintWish();owner.querySelector(".ward-wish-tag")?.remove();}
              show(sent);
            },"primary"));
          }
          if(["draft","rejected"].includes(item.state)){
            actions.prepend(command("撤回草稿",async()=>{
              if(!confirm("撤回本套装扮草稿？保留原作、已发布装扮和本机文件。"))return;
              show(await call("outfitdiscard",{...body,discard:true}));
            },"ward-link"));
          }
        }
        choose.onchange=()=>show(result.items.find(it=>it.project===choose.value));
        choose.value=result.items.some(it=>it.project===selected)?selected:result.items.length===1?result.items[0].project:"";
        choose.onchange();
      }catch(e){
        panel.replaceChildren();
        actions.replaceChildren(login(),connect());note(e.message,true);
      }
    }
    load(1);
  }

  function downloadSkin(v,r) {
    stop();
    const m=modal("导出皮肤包","下载 ZIP",async()=>{
      const result=await call("pack",{id:v.id,revision:r.revision,confirmLocal:true});
      const file=new Blob([Uint8Array.from(atob(result.archive),ch=>ch.charCodeAt(0))],{type:"application/zip"});
      const url=URL.createObjectURL(file);
      const a=el("a",result.filename,{href:url,download:result.filename});
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      return {keep:true,msg:"已生成「"+v.name+"」R"+r.revision+" 皮肤包，请查看本机下载。"};
    });
    const images=shape(v).slots.map(s=>({label:s.label,src:skinUrl(r.assets[s.key])}));
    const bytes=Object.values(r.assets).reduce((sum,item)=>sum+item.bytes,0);
    m.fields.append(node("strong","",pet.name+" · "+v.name+" / R"+r.revision),
      node("p","ward-hint",data.spec.label+" · "+v.author+" · "+images.length+" 张原图 · "+(bytes/1048576).toFixed(2)+" MiB"),
      transferStrip(images),
      node("p","ward-hint","只含本套皮肤、署名和校验清单。保留图片本身附带的信息，不含原宠、视频、私人备注或账号。"),
      node("p","","仅在本人有权使用的设备之间传递。另一台电脑选择同一原装，点击「接收皮肤包」。不会提交平台审核。"));
    m.dialog.showModal();
  }
  function receiveSkin(){
    stop();
    let pending,seq=0;
    const m=modal("接收皮肤包","存入本机衣橱",async()=>{
      if(!pending)throw Error("请先选择并核对皮肤包");
      const {digest,revision,archive,manifest,existing}=pending;
      if(existing)return {id:manifest.id,revision:existing,msg:"已定位本机 R"+existing+"，没有重复保存。"};
      const result=await call("receive",{archive,confirmDigest:digest,revision});
      return {...result,msg:"已接收「"+manifest.name+"」到本机 R"+result.revision+"，默认试穿保持不变。"};
    });
    const {fields,dialog,status}=m,save=m.form.querySelector('button[type="submit"]');
    const pick=el("input",null,{type:"file",accept:".zip",hidden:"","aria-label":"选择皮肤 ZIP"});
    const band=node("div","ward-drawer");
    band.append(node("strong","",data.spec.label+" · "+pet.name),button("选择 ZIP",()=>pick.click()),pick);
    const panel=node("div","ward-transfer-view");
    const intro=node("p","","请选择原制造机导出的 .skin.zip。先核对原装和每张图，再决定是否保存。");
    fields.append(band,panel);
    panel.append(intro);
    save.disabled=true;
    pick.onchange=async()=>{
      const file=pick.files[0];
      if(!file)return;
      pick.value="";
      const turn=++seq;
      pending=null;save.disabled=true;
      panel.replaceChildren();
      status.textContent="核对原装、等级和每张图片…";
      status.classList.remove("ward-error");
      try{
        if(!/\.zip$/i.test(file.name)||file.size>31*1024*1024||!file.size)
          throw Error("请选择 31 MiB 以内的原始皮肤包");
        const archive=await fileData(file);
        if(!dialog.open||turn!==seq)return;
        const info=await call("inspect",{archive});
        if(!dialog.open||turn!==seq)return;
        const {manifest:item,existing,revision,preview}=info;
        pending={...info,archive};
        const outcome=existing?"本机已有相同图片 · R"+existing:revision?"另存为 R"+(revision+1)+" · 旧版保留":"存为本机 R1";
        const row=node("div","ward-drawer");
        row.append(node("h3","",item.name+" · 来源 R"+item.revision),node("span","ward-ready","原装匹配"));
        panel.append(row,node("p","",item.author+" · "+item.category+" · "+preview.length+" 张图已校验"),
          transferStrip(preview),node("strong","",outcome+(item.anchors?" · 含七个定位点":"")),
          node("p","ward-hint","仅供本机试穿。不会修改原作、替换默认造型或向平台投稿。"));
        status.textContent="";
        save.textContent=existing?"查看已有版本":"存入本机衣橱";
        save.disabled=false;
      }catch(e){
        if(dialog.open&&turn===seq){status.textContent=e.message;status.classList.add("ward-error");}
      }
    };
    dialog.onclose=()=>{seq++;pending=null;dialog.remove();};
    dialog.showModal();
  }
  function fileData(file){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onerror=()=>reject(Error("无法读取所选图片"));
      reader.onload=()=>resolve(reader.result.split(",")[1]);
      reader.readAsDataURL(file);
    });
  }
  function slotOf(name,spec){
    const stem=name.toLowerCase().replace(/\.(webp|png)$/i,"").trim();
    if(spec.mode==="fishing")return spec.slots.find(s=>s.key===stem||s.label===stem)?.key;
    if(spec.target==="classroom"){
      const match=/^(?:(?:academy|outfit|lv)[-_ ]?)?0?(10|[1-9])$/.exec(stem);
      return match?"academy-"+Number(match[1]):undefined;
    }
    const exact=spec.slots.find(s=>stem===s.key||stem===s.label);
    if(exact)return exact.key;
    const match=/^0?([1-5])(?:[_-](egg|baby|juvenile|adult|ultimate))?$/.exec(stem);
    if(!match)return;
    const key=spec.slots[Number(match[1])-1].key;
    if(!match[2]||key===match[2])return key;
  }
  function editor(extend,fish=false,wish=null){
    const original=extend?variant():null,prior=original?.versions.at(-1),spec=fish?data.spec.fishing:shape(original);
    const pending=new Map(),urls=new Map();
    const m=modal((extend?"补图与另存 · ":"导入皮肤 · ")+pet.name,"保存到本机",async values=>{
      if(!pending.size)throw Error("请先选图，可只补一张");
      const rows=[];
      for(const [slot,file] of pending){
        rows.push({slot,format:file.name.split(".").pop().toLowerCase(),base64:await fileData(file)});
      }
      const saved=await call("save",{...values,id:original?.id,revision:prior?.revision||0,type:original?.type||wish?.key||values.type,
        target:spec.target,rows,rights:"local-preview"});
      if(wish && active && wish.local===pid)selectedWish={...wish,variantId:saved.id};
      return {...saved,msg:saved.reused?"素材未变，已保留原版本":"已保存 R"+saved.revision+(saved.missing.length?" · 还需 "+saved.missing.length+" 张":" · 形态已齐全")};
    });
    m.dialog.addEventListener("close",()=>{for(const url of urls.values())URL.revokeObjectURL(url);});
    const {fields,form,status}=m;
    if(original)fields.append(node("strong","",original.name+" · 从 R"+prior.revision+" 补制，旧版本保留"));
    else{
      if(data.linkable.length&&!fish&&!wish){
        const linked=box('<label>皮肤档案<select name="linkId"><option value="">新建独立皮肤</option></select></label>');
        for(const family of data.linkable)linked.querySelector("select").append(option(family.id,"关联另一站 · "+family.pet+" / "+family.name+" / "+family.author));
        fields.append(linked);
      }
      const group=box('<label>皮肤名称<input name="name" maxlength="32" required placeholder="给这套衣服起个名字"></label><label>创作者<input name="author" required maxlength="40" placeholder="保留原创署名"></label><label>分类<select name="category"></select></label><label>平台规格<select name="type"></select></label>');
      group.className="ward-pair";
      fields.append(group);
      const controls=form.elements;
      for(const cat of spec.categories)controls.category.append(option(cat,cat));
      for(const type of spec.types)controls.type.append(option(type.id,type.name));
      if(wish){
        controls.type.value=wish.key;controls.type.disabled=true;
        controls.name.value=data.variants.some(v=>v.name===wish.theme)?"":wish.theme;
        controls.category.value="定制";
        fields.prepend(node("strong","ward-wish-tag",wish.purpose+" · Class 原作尾号 "+wish.suffix));
      }
      if(controls.linkId)controls.linkId.onchange=()=>{
        const picked=data.linkable.find(o=>o.id===controls.linkId.value);
        for(const key of ["name","author","category"]){
          controls[key].disabled=!!picked;
          controls[key].value=picked?.[key]||(key==="category"?spec.categories[0]:"");
        }
      };
    }
    fields.append(box('<label>素材来源<input name="note" maxlength="180" required placeholder="例如个人原创或授权来源"></label>'));
    if(prior)form.elements.note.value=prior.note;
    const band=node("div","ward-drawer"), count=node("strong",""),grid=node("div","ward-upload");
    const bulk=el("input",null,{type:"file",multiple:"",accept:".png,.webp",hidden:"","aria-label":"批量选择皮肤图片"});
    if(spec.mode==="fishing")grid.classList.add("six");
    band.append(count,button("批量选图",()=>bulk.click()),bulk);
    fields.append(band,grid);
    fields.append(node("p","ward-hint",spec.min+"–"+spec.max+" px 正方形 PNG / WebP。"+(spec.mode==="fishing"?
      "透明背景，每张 ≤ 2 MiB。文件名 idle、windup、cast、wait、bite、reel。":isClass()?
      "透明四角，每张 ≤ 512 KiB。文件名 1–10 或 academy-1 至 academy-10。":
      "每张 ≤ 6 MiB。文件名 1–5 或 egg、baby、juvenile、adult、ultimate。")+"单独选图可直接点对应位置，无需改名。"),
      node("small","","只保存在本机供试穿，不授权投稿。"));
    function draw(){
      grid.replaceChildren();
      const gaps=spec.slots.filter(s=>!pending.has(s.key)&&!prior?.assets[s.key]).length;
      count.textContent="本次选中 "+pending.size+" 张 · "+(gaps?"尚缺 "+gaps+" 张":"已选齐");
      for(const s of spec.slots){
        const url=urls.get(s.key)||(prior?.assets[s.key]&&skinUrl(prior.assets[s.key]));
        const card=node("div","ward-upload-box");
        const one=el("input",null,{type:"file",accept:".webp,.png",hidden:"","aria-label":"选择"+s.label});
        const chooseOne=button("",()=>one.click(),"ward-slot");
        chooseOne.setAttribute("aria-label","选图 "+s.label);
        chooseOne.append(url?image(url,""):node("span","ward-gap","+"),node("small","",s.label));
        one.onchange=()=>{if(one.files.length)assign([...one.files],s.key);};
        card.append(one,chooseOne);
        if(pending.has(s.key))card.append(button("撤回",()=>{
          URL.revokeObjectURL(urls.get(s.key));urls.delete(s.key);pending.delete(s.key);draw();
        },"ward-undo"));
        grid.append(card);
      }
    }
    function assign(files,target){
      const incoming=new Map();
      try{
        for(const file of files){
          const key=target||slotOf(file.name,spec);
          if(!key)throw Error(file.name+" 无法对应形态，请单独选择该位置。");
          if(incoming.has(key))throw Error(file.name+" 的位置与另一张重复。");
          if(!/\.(png|webp)$/i.test(file.name)||file.size>spec.maxBytes||file.size<32)throw Error(file.name+" 格式或大小不合要求。");
          incoming.set(key,file);
        }
        for(const [key,file] of incoming){
          if(urls.has(key))URL.revokeObjectURL(urls.get(key));
          pending.set(key,file);urls.set(key,URL.createObjectURL(file));
        }
        status.textContent="";
        draw();
      }catch(e){status.textContent=e.message;status.classList.add("ward-error");}
    }
    bulk.onchange=()=>{assign([...bulk.files]);bulk.value="";};
    draw();m.dialog.showModal();
  }
  return {show,hide,select,academyProgress:lookup=>academyOutfit(null,null,true,lookup)};
};
