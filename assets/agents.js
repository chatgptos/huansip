// The existing AI queue hosts scoped collaborations. No second client or credentials in the page.
window.agentPanel=function({api,el,button,copy,load,message,project,openProject,viewAsset,src,getState,inQueue,redraw,goToDraft,academyProgress}){
  const desk=()=>getState()?.agentDesk;
  const owner=(action,body={})=>api("/api/agents/v1/"+action,body);
  const kind=k=>k==="video"?"视频":"图片";
  const tag=w=>w.name+" · "+kind(w.kind)+" · "+w.id.slice(0,8);
  const clock=value=>new Date(value).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
  const pending=j=>j.agent&&j.agent.state!=="delivered";
  const blocked=a=>desk().paused||a.epoch!==desk().epoch||Date.parse(a.expiresAt)<=Date.now();
  const guide=()=>{
    const rev=getState().doctor.build?.commit;
    return /^[a-f0-9]{40}$/.test(rev)
      ?"https://raw.githubusercontent.com/chatgptos/huansip/"+rev+"/references/agent-desk.md"
      :"当前安装包 references/agent-desk.md";
  };
  function label(j){
    const a=j.agent;
    if(!pending(j))return "已交回";
    if(a.epoch!==desk().epoch||desk().paused)return "已停止";
    if(blocked(a))return "授权到期";
    return a.state==="active"?"已接手":"等待接手";
  }
  function description(j){
    const a=j.agent;
    return a.name+" · "+(pending(j)?blocked(a)?"请收回后再分配":clock(a.expiresAt)+" 到期":clock(a.deliveredAt)+" 交回，审核结果见图片与视频");
  }
  function taskPrompt(j){
    return "请阅读 "+guide()+"。只用已配对的本机客户端核对授权，接手编号 "+j.agent.id+" 的"+kind(j.kind)+"任务。交回一份合格文件后停止。禁止付费、代审或对外投稿。";
  }
  function modal(title){
    const d=el("dialog",null,{class:"agent-dialog","aria-label":title}),head=el("header");
    const close=button("×",()=>d.close());
    close.setAttribute("aria-label","关闭");
    head.append(el("h2",title),close);d.append(head);
    document.body.append(d);
    const leave=()=>d.close();
    window.addEventListener("hashchange",leave);
    d.onclose=()=>{window.removeEventListener("hashchange",leave);d.remove();};
    d.showModal();
    return d;
  }
  function intro(container){
    const explain=el("div",null,{class:"agent-help"});
    explain.append(el("strong","按任务分工，原作品一起完成"),
      el("p","在软件目录打开 PowerShell，复制配对命令交给本机操作者。每个工作位使用独立的私有配置文件。"),
      el("p","配对后在作品的「AI任务」中逐项分配。两项就绪后可点「批量分工」，分别复制图片和视频指令。审核和投稿由作者确认。"));
    const tools=el("div",null,{class:"agent-tools"});
    for(const k of ["image","video"]){
      const name=k==="image"?"StudioArt":"StudioVideo";
      const cmd='node scripts/studio.cjs agent-pair --profile "$env:USERPROFILE\\'+name+'.agent.json" --worker '+name+' --kind '+k;
      tools.append(button("复制"+kind(k)+"配对命令",()=>copy(cmd)));
    }
    tools.append(button("复制协作规则",()=>copy(guide())));
    explain.append(tools);
    if(desk()?.profiles.length){
      explain.append(el("p","本机已配对　"+desk().profiles.map(tag).join("　")));
    }
    container.replaceChildren(explain);
  }
  async function assign(p,j){
    const d=modal("分配给 AI");
    d.append(el("p",p.name+"　/　"+j.label+"　/　"+kind(j.kind),{class:"agent-subtitle"}));
    const profiles=desk().profiles.filter(w=>w.kind===j.kind);
    if(!profiles.length){
      const section=el("section");
      intro(section);
      d.append(el("p","当前没有已配对的"+kind(j.kind)+"助手。"),section,
        button("已配对，刷新工作位",async()=>{await load();d.close();
          const next=project()?.jobs.find(t=>t.id===j.id);
          if(next?.ready)await assign(project(),next);
        },"primary"));
      return;
    }
    const worker=el("select",null,{"aria-label":"接手工作位"}),time=el("select",null,{"aria-label":"授权时长"});
    for(const w of profiles)worker.append(el("option",tag(w),{value:w.id}));
    for(const value of [15,60,240])time.append(el("option",value===15?"15 分钟":(value/60)+" 小时",{value}));
    time.value="60";
    const field=(title,input)=>{const l=el("label",title);l.append(input);return l;};
    const reference=el("select",null,{"aria-label":"附带本作反馈"});
    reference.append(el("option","不附带平台数据",{value:""}));
    const feedback=el("div",null,{class:"agent-feedback"});
    const snapshot=el("p","正在核对已关联的读数…");
    feedback.append(snapshot);
    owner("references",{projectId:p.id}).then(({choices})=>{
      if(!d.open)return;
      if(!choices.length){
        snapshot.textContent="如需附带参考，请先在数据中心更新并关联本站已公开的作品。";
        return;
      }
      for(const {snapshot:s,labels,seal} of choices){
        const counts=Object.entries(s.counts).map(([key,n])=>labels[key]+" "+n).join("、");
        reference.append(el("option",(s.platform==="classroom"?"Class":"学院")+" · "+s.workId+" · "+counts,{value:seal}));
      }
      feedback.replaceChildren(field("附带本作反馈（可选）",reference),snapshot);
      reference.onchange=()=>{
        const s=choices.find(t=>t.seal===reference.value)?.snapshot;
        snapshot.textContent=s?"仅附此作品编号和上列汇总，采集于 "+new Date(s.at).toLocaleString()+"。交回或收回后清除任务内读数。":"仅提供制作要求和已审参考图，不附带平台反馈。";
      };
      reference.onchange();
    }).catch(()=>{snapshot.textContent="当前读数暂不可用，可以不附带数据继续制作。";});
    const hint=el("div",null,{class:"agent-help"});
    hint.append(el("strong","授权范围"),el("p","允许读取这一项的制作要求和已审参考图，交回一份待审文件。请核对配对编号。"),
      el("p","没有付款、审核或发布权限。可随时收回。"));
    const foot=el("footer");
    foot.append(button("取消",()=>d.close()),button("确认分配",async()=>{
      const result=await owner("assign",{projectId:p.id,jobId:j.id,workerId:worker.value,minutes:Number(time.value),revision:p.revision,confirm:true,...(reference.value?{reference:reference.value}:{})});
      d.close();
      await load();
      const next=project()?.jobs.find(t=>t.agent?.id===result.agent.id);
      if(next&&pending(next))share(next);
    },"primary"));
    d.append(field("接手工作位",worker),field("授权时长",time),feedback,hint,foot);
    worker.focus();
  }
  function share(j){
    const d=modal("交给 "+j.agent.name);
    const foot=el("footer");
    foot.append(button("完成",()=>d.close()),button("复制任务指令",async()=>{
      if(blocked(j.agent))throw Error("授权已结束，请返回队列。");
      await copy(taskPrompt(j));
    },"primary"));
    d.append(el("p","只发送以下文字给已配对的本机助手，配置文件请留在本机。"),
      el("pre",taskPrompt(j),{class:"agent-prompt"}),foot);
  }
  function available(p){
    return p.jobs.filter(j=>j.ready&&!j.agent&&!j.lease&&!j.generation?.id&&!j.supersededBy&&
      desk().profiles.some(w=>w.kind===j.kind)&&
      [undefined,"rejected"].includes(p.assets.findLast(a=>a.kind===j.kind&&a.slot===j.slot)?.review?.state));
  }
  function batchPrompt(p,batch,jobs){
    const first=jobs[0].agent;
    return "先读 "+guide()+"。在已配对的"+kind(first.kind)+"工作位 "+first.workerId.slice(0,8)+
      " 上，只处理项目 "+p.id+" 的批次 "+batch+"。使用 pet_agent_next 或 agent-next 按顺序领取，最多 "+
      jobs.length+" 项，每次只用返回的 grant 交回一份素材。重复领取须恢复原工作。遇到 done、stopped、授权结束、失败或费用立即停止。不得代审或对外投稿。";
  }
  function batchHeader(p,subtitle){
    const box=el("div",null,{class:"agent-batch-heading"});
    const master=p.assets.findLast(a=>["adult","base-10"].includes(a.slot)&&a.review?.state==="approved");
    if(master)box.append(el("img",null,{alt:"",src:src(p,master)}));
    const title=el("div");
    title.append(el("strong",p.name),el("span",(p.target==="classroom"?"Class":"幻兽学院")+"  ·  "+subtitle));
    box.append(title);
    return box;
  }
  function assignBatch(p){
    const d=modal("批量分工"),jobs=available(p),rows=[];
    d.classList.add("agent-batch-dialog");
    const content=el("div",null,{class:"agent-batch-scroll"});
    content.append(batchHeader(p,jobs.length+" 项可分配"),el("p","参考图通过后，助手按顺序交回，审核由你完成。本批不附带平台数据，不授权付费或投稿。",{class:"agent-subtitle"}));
    const foot=el("footer"),count=el("strong",null,{"aria-live":"polite"});
    const time=el("select",null,{"aria-label":"整批授权时长"});
    for(const [value,title] of [[15,"15 分钟"],[60,"1 小时"],[240,"4 小时"]])time.append(el("option",title,{value}));
    time.value="60";
    const selected=()=>rows.filter(x=>x.box.checked);
    const submit=button("确认分工",async()=>{
      const tasks=selected().map(({j,worker})=>({jobId:j.id,workerId:worker.value}));
      const result=await owner("assign-batch",{projectId:p.id,revision:p.revision,confirm:true,minutes:Number(time.value),tasks});
      d.close();await load();
      if(inQueue()&&project()?.id===p.id)batchDetails(project(),result.batch);
    },"primary");
    const update=()=>{
      const n=selected().length;
      submit.disabled=n<2;
      count.textContent=n<2?"至少选 2 项":"已选 "+n+" 项";
    };
    for(const k of ["image","video"]){
      const subset=jobs.filter(j=>j.kind===k);
      if(!subset.length)continue;
      const box=el("section",null,{class:"agent-batch-group"}),worker=el("select",null,{"aria-label":kind(k)+"助手"});
      const head=el("div",null,{class:"agent-batch-head"}),slots=el("div",null,{class:"agent-slot-grid"});
      const all=button("全选"+kind(k),()=>{
        const group=rows.filter(x=>x.worker===worker),next=!group.every(x=>x.box.checked);
        for(const row of group)row.box.checked=next;
        sync();
      });
      const sync=()=>{
        all.textContent=(rows.filter(x=>x.worker===worker).every(x=>x.box.checked)?"取消全选":"全选")+kind(k);
        update();
      };
      for(const w of desk().profiles.filter(w=>w.kind===k))worker.append(el("option",tag(w),{value:w.id}));
      head.append(el("strong",k==="image"?"形态与套装":"动作与进化"),all);
      for(const j of subset){
        const label=el("label"),input=el("input",null,{type:"checkbox"});
        rows.push({j,box:input,worker});
        input.onchange=sync;
        label.append(input,el("span",j.label));slots.append(label);
      }
      box.append(head,worker,slots);content.append(box);
    }
    foot.className="agent-batch-footer";
    foot.append(count,time,submit);
    d.append(content,foot);
    update();
  }
  function batchDetails(p,batch){
    const d=modal("交给协作助手");
    const tasks=p.jobs.filter(j=>j.agent?.batch===batch&&pending(j));
    d.append(batchHeader(p,"批次 "+batch.slice(0,8)),el("p","将各自的指令发给对应助手。工作位只可领取自己的任务，已交回的文件会留在原作品中。",{class:"agent-subtitle"}));
    for(const id of new Set(tasks.map(j=>j.agent.workerId))){
      const group=tasks.filter(j=>j.agent.workerId===id),a=group[0].agent;
      const part=el("section",null,{class:"agent-batch-group"}),head=el("div",null,{class:"agent-batch-head"});
      head.append(el("strong",a.name+" · "+kind(a.kind)),el("span",id.slice(0,8)));
      part.append(head,el("p",group.map(j=>j.label).join("、")));
      if(blocked(a))part.append(el("small","授权已停止或到期，请收回剩余任务。"));
      else{
        const footer=el("div",null,{class:"agent-batch-head"});
        footer.append(el("small",clock(a.expiresAt)+" 到期 · 剩 "+group.length+" 项"),
          button("复制"+kind(a.kind)+"指令",async()=>{
            if(blocked(a))throw Error("授权已结束，请返回队列。");
            await copy(batchPrompt(p,batch,group));
          },"primary"));
        part.append(footer);
      }
      d.append(part);
    }
    const foot=el("footer");
    if(tasks.length){
      const stop=button("收回未交付任务",async()=>{
        if(!stop.dataset.confirm){
          stop.dataset.confirm="true";stop.textContent="确认收回本批剩余任务";return;
        }
        await owner("revoke-batch",{projectId:p.id,batch,confirm:true});
        d.close();await load();message("未交回的任务已收回，已交回的素材保留。");
      });
      foot.append(stop);
    }else d.append(el("p","本批次已没有待交回的任务。"));
    foot.append(button("完成",()=>d.close(),"primary"));d.append(foot);
  }
  function batchRows(p,panel){
    for(const batch of new Set(p.jobs.filter(j=>j.agent?.batch&&pending(j)).map(j=>j.agent.batch))){
      const group=p.jobs.filter(j=>j.agent?.batch===batch),left=group.filter(pending);
      const row=el("div",null,{class:"agent-batch-line"});
      const body=el("div");
      body.append(el("strong","批次 "+batch.slice(0,8)+" · "+left.length+" 项待交回"),
        el("span",[...new Set(left.map(j=>j.agent.name))].join("、")+" · "+
          (blocked(left[0].agent)?"已停止或到期":clock(left[0].agent.expiresAt)+" 到期")));
      row.append(body,button("查看分工",()=>batchDetails(p,batch)));
      panel.append(row);
    }
  }
  function actions(box,p,j){
    if(!desk())return;
    if(j.ready&&!desk().paused)box.append(button("分配给 AI",()=>assign(p,j),"agent-action"));
    if(pending(j)){
      if(!blocked(j.agent)&&!j.agent.batch)box.append(button("任务指令",()=>share(j),"agent-action"));
      box.append(button("收回任务",async()=>{
        await owner("revoke",{projectId:p.id,jobId:j.id,grant:j.agent.id});
        await load();message("已收回，原工作位不能继续交回。");
      }));
    }
    if(j.agent?.state==="delivered"){
      const asset=p.assets.find(a=>a.id===j.agent.assetId);
      if(asset)box.append(button("查看产物",()=>viewAsset(p,asset),"agent-action"));
    }
  }
  const outcomes={draft:"私人草稿",uploading:"上传中",ready:"已备齐，待送审",pending:"待审核",preview:"预约预览",
    approved:"审核通过，尚未确认上架",published:"已上架",rejected:"已退回",withdrawn:"已下架",unconfirmed:"尚未确认上架"};
  const version=p=>({projectId:p.id,revision:p.revision,publication:p.published.id});
  const creditLabels={egg:"幻兽蛋",baby:"幼年形态",juvenile:"成长形态",adult:"成年形态",ultimate:"终极形态",
    feeding:"喂养视频",petting:"抚摸视频",bathing:"洗澡视频",evolution:"进化视频"};
  function academyCredit(d,p,r){
    const a=r.activity, posted=["pending","published"].includes(a.status);
    const copy={new:"未送审",pending:"等待学院审核",published:"审核通过",withdrawn:"已撤回",rejected:"已退回",removed:"已下架"};
    const reasons={scope:"参与环节有误",source:"来源需核实",changed:"原作已更新或隐藏"};
    const box=el("section",null,{class:"agent-credit","aria-label":"学院制作动态"});
    const info=el("div"), tags=el("div",null,{class:"agent-credit-slots"});
    info.append(el("strong","制作动态"),el("span",copy[a.status]));
    const slots=posted||a.status==="removed"?a.slots:a.adopted;
    for(const k of Object.keys(creditLabels))if(slots.includes(k))tags.append(el("span",creditLabels[k]));
    box.append(info,el("p","AI 协作 · 作者声明的参与环节"),tags);
    if(a.reason)box.append(el("p",reasons[a.reason]));
    d.append(box);
    if(a.status==="removed"||(!posted&&desk().paused))return;
    const inspect=button(posted?"撤回动态":"预览并送审",()=>{
      const back=[...d.children].slice(1);
      const heading=d.querySelector("h2"),oldTitle=heading.textContent;
      heading.textContent=posted?"撤回学院动态":"预览学院动态";
      back.forEach(n=>n.remove());
      const card=el("div",null,{class:"agent-credit"});
      const photo=el("div"),title=el("div");
      const cover=p.assets.find(f=>f.slot==="adult"&&p.published.assetIds.includes(f.id));
      if(cover)photo.append(el("img",null,{alt:"",src:src(p,cover)}));
      title.append(el("strong",p.name),el("p","AI 协作 · 作者声明"),tags.cloneNode(true));
      photo.append(title);card.append(photo);
      const explain=posted?"只撤回这条动态。原作、投稿和领养入口保留。":
        "通过审核后，学院会在「创作者小屋 → 制作动态」展示作品和以上环节。不会公开助手账号、任务指令或文件。";
      const agree=el("label",null,{class:"agent-credit-consent"}),check=el("input",null,{type:"checkbox"});
      agree.append(check,document.createTextNode(posted?"我确认撤回这条动态":"我已核对参与环节，同意将这条动态送审"));
      const footer=el("footer"),status=el("p","",{role:"status",class:"agent-subtitle"});
      const goBack=button("返回核对结果",()=>{
        heading.textContent=oldTitle;
        d.replaceChildren(d.querySelector("header"),...back);inspect.focus();
      });
      let busy=false;
      const send=button(posted?"确认撤回":"确认送审",async()=>{
        if(busy||!check.checked)return;
        busy=true;goBack.disabled=true;check.disabled=true;
        status.textContent="正在等待学院回执…";
        try{
          const ack=await owner("activity",{...version(p),ticket:r.ticket,confirm:true,intent:posted?"withdraw":"submit"});
          heading.textContent=copy[ack.status];
          status.textContent=posted?"动态已撤回，原作品保持不变。":"学院已收到这条动态。审核通过后才会展示，在「我的学院投稿」可查看进度。";
          card.append(el("p","动态编号　"+ack.id,{class:"agent-work-id"}));
        }catch(e){
          status.textContent=e.message;
        }finally{
          agree.remove();
          footer.replaceChildren(button("完成",()=>d.close(),"primary"));
        }
      },"primary");
      send.disabled=true;
      check.onchange=()=>{send.disabled=!check.checked;};
      footer.append(goBack,send);
      d.append(card,el("p",explain,{class:"agent-subtitle"}),agree,status,footer);
      d.scrollTop=0;check.focus();
    });
    box.append(inspect);
  }
  function showResult(p,r){
    if(project()!==p||!inQueue())return;
    const d=modal("投稿核对结果"), rows=el("div",null,{class:"agent-recipients"});
    const title=el("div",null,{class:"agent-receipt"});
    const cover=p.assets.find(a=>p.published.assetIds.includes(a.id)&&["adult","base-10"].includes(a.slot));
    if(cover)title.append(el("img",null,{src:src(p,cover),alt:""}));
    const summary=el("div");
    summary.append(el("span",(r.platform==="classroom"?"Class":"幻兽学院")+" · 本机 R"+r.version+" · 平台修订 "+r.revision),
      el("strong",p.name+" · "+outcomes[r.state]),el("span",r.total+" 项素材已核对　"+new Date(r.checkedAt).toLocaleString()));
    title.append(summary);
    d.append(title,el("p","作品号　"+r.workId,{class:"agent-work-id"}));
    if(r.platform==="academy"){
      if(r.state==="published"&&r.activity)academyCredit(d,p,r);
      else if(r.state==="approved"||r.state==="published")d.append(el("p",r.state==="approved"?
        "学院确认本版上架后，才可针对本版送审制作动态。":"这版原作暂时没有可用的制作动态入口。仍可在协作贡献中预览本机文稿。",{class:"agent-subtitle"}));
    }
    const foot=el("footer");
    foot.append(button("仅本人查看",()=>d.close()));
    if(!desk().paused){
      const send=button("分享状态 1 小时",async()=>{
        const grants=Array.from(rows.querySelectorAll("input:checked"),n=>n.value);
        if(!grants.length)throw Error("请勾选本次要告知的助手。");
        await owner("share",{...version(p),confirm:true,ticket:r.ticket,grants});
        d.close();await load();message("状态已分享，可在本作 AI 任务里撤回。");
      },"primary");
      send.disabled=true;
      rows.onchange=()=>{send.disabled=!rows.querySelector("input:checked");};
      for(const grant of r.contributors){
        const j=p.jobs.find(j=>j.agent?.id===grant),a=p.assets.find(a=>a.id===j.agent.assetId);
        const line=el("label"),name=el("span"),box=el("input",null,{type:"checkbox",value:grant});
        name.append(el("strong",j.agent.name+" · "+j.agent.workerId.slice(0,8)),el("span",j.label));
        line.append(box);
        if(a.kind==="image")line.append(el("img",null,{src:src(p,a),alt:""}));
        else line.append(el("span","▶",{class:"agent-video-mark","aria-label":"视频"}));
        line.append(name);rows.append(line);
      }
      d.append(el("strong","可选 · 告知本版的协作助手"),rows,
        el("p","只分享本次状态、平台、本机版本和核对时间。作品号、账号和审核意见仅本人可见。",{class:"agent-subtitle"}));
      foot.append(send);
    }else d.append(el("p","已暂停协作。恢复后请重新核对。"));
    d.append(foot);
    return d;
  }
  function results(root,p,ready){
    const selected=ready.filter(a=>p.status==="published"&&p.published?.assetIds.includes(a.id));
    if(!selected.length)return;
    const box=el("section",null,{class:"agent-outcomes","aria-label":"本版投稿"});
    const title=el("div"),tools=el("div",null,{class:"agent-tools"});
    const cls=p.target==="classroom", site=cls?"Class":"学院", complete=cls||p.published.assetIds.length===9;
    title.append(el("strong",site+" · 本机 R"+p.published.version+" 已采用 "+selected.length+" 份协作素材"),
      el("p",complete?"从发布中心保存草稿。已有原稿可直接核对，本机入库不会自动发布。":"图片版保留在本机。补齐四段视频并重新入库后可核对投稿。"));
    tools.append(button("前往发布中心",async()=>{
      const ready=await owner("prepare",version(p));
      if(project()===p)goToDraft(p,ready);
    }));
    if(complete)tools.append(button("核对投稿结果",async()=>{
      if(cls)return showResult(p,await owner("result",version(p)));
      academyProgress({name:p.name,read:(session,workId)=>owner("result",{...version(p),session,workId}),
        show:r=>showResult(p,r)});
    },"agent-primary"));
    box.append(title,tools);
    for(const j of p.jobs){
      const a=j.agent,r=a?.receipt;
      if(!r||r.publication!==p.published.id||desk().paused||desk().epoch!==r.epoch||
         !selected.some(v=>v.id===a.assetId)||Date.parse(r.until)<=Date.now())continue;
      const line=el("div",null,{class:"agent-sharing"});
      line.dataset.expiry=r.until;
      line.append(el("span",a.name+" · "+j.label+"　"+clock(r.checkedAt)+" 核对为「"+outcomes[r.state]+"」 · 分享至 "+clock(r.until)),
        button("撤回分享",async()=>{await owner("unshare",{...version(p),grants:[a.id]});await load();message("已停止向此任务提供平台状态。");}));
      box.append(line);
    }
    root.append(box);
  }
  async function contributions(p){
    const read=q=>owner("contributions",{projectId:q.id,revision:q.revision});
    let data=await read(p), subject=p;
    if(project()!==p||!inQueue())return;
    const d=modal("协作贡献");
    d.classList.add("agent-contributions");
    const content=el("div",null,{class:"agent-contribution-body"});
    d.append(content);
    let member="",status="all",limit=8;
    function draw(){
      const keep=content.scrollTop;
      const authors=new Map(data.authors.map(a=>[a.id,a]));
      if(!authors.has(member))member="";
      const items=data.rows.filter(r=>!member||r.workerId===member);
      const byStatus=(r,k)=>k==="all"||(k==="adopted"?r.adopted:r.review===k);
      const count=k=>items.filter(r=>byStatus(r,k)).length;
      const scope=el("select",null,{"aria-label":"按助手查看"});
      scope.append(el("option","全部助手 · "+authors.size+" 位",{value:""}));
      for(const w of authors.values())scope.append(el("option",w.name+" · "+w.id.slice(0,8),{value:w.id}));
      scope.value=member;
      scope.onchange=()=>{member=scope.value;status="all";limit=8;content.scrollTop=0;draw();};
      const info=el("div",null,{class:"agent-scope"});
      const ver=data.version?"本机 R"+data.version:"本机尚未入库";
      info.append(batchHeader(subject,ver),scope);
      const w=authors.get(member);
      if(w)info.append(el("p","参与制作　"+w.skills.join(" · ")+"　｜　已交回 "+w.delivered+" 份",{class:"agent-subtitle"}));
      const filters=el("div",null,{class:"agent-filters","aria-label":"按交付结果筛选"});
      for(const [k,label] of [["all","交回"],["pending","待审"],["approved","通过"],["rejected","退回"],["adopted","本版采用"]]){
        const pick=button("",()=>{status=k;limit=8;content.scrollTop=0;draw();});
        pick.append(el("strong",count(k)),el("span",label));
        pick.setAttribute("aria-label",label+" "+count(k));
        pick.setAttribute("aria-pressed",String(k===status));
        filters.append(pick);
      }
      const list=el("div",null,{class:"agent-contribution-list"});
      content.replaceChildren(info,filters,list);
      const rows=items.filter(r=>byStatus(r,status));
      if(!rows.length)list.append(el("p","当前筛选下还没有交付记录。",{class:"agent-subtitle"}));
      for(const r of rows.slice(0,limit)){
        const a=subject.assets.find(v=>v.id===r.assetId);
        const worker=authors.get(r.workerId);
        const box=el("div",null,{class:"agent-work"});
        const thumb=el("div",null,{class:"agent-frame"});
        const poster=a.kind==="image"?a:subject.assets.findLast(v=>v.slot==="adult"&&v.review?.state==="approved");
        if(poster)thumb.append(el("img",null,{src:src(subject,poster),alt:"",loading:"lazy"}));
        if(a.kind==="video")thumb.append(el("span","▶",{class:"agent-play","aria-hidden":"true"}));
        const detail=el("div",null,{class:"agent-work-text"});
        const version=r.adopted?"R"+data.version+" 已采用":({approved:"本机通过",rejected:"已退回",pending:"待审核"})[r.review];
        detail.append(el("b",r.label.includes(r.skill)?r.label:r.label+" · "+r.skill),
          el("span",worker.name+" · "+worker.id.slice(0,8)+" · 第 "+r.attempt+" 次"),
          el("small",version+(r.rework?" · 已建返工":""),{class:"credit-"+r.review}));
        const view=button(r.review==="pending"?"审核":"查看",()=>{
          const viewer=document.querySelector("#asset-dialog");
          const returnToList=async()=>{
            if(!d.open||!inQueue()||project()?.id!==p.id)return;
            try{
              const next=project(),updated=await read(next);
              if(!d.open)return;
              subject=next;data=updated;draw();
              const focus=Array.from(content.querySelectorAll(".agent-work")).find(n=>n.dataset.material===r.assetId);
              (focus?.querySelector("button")||content.querySelector('[aria-pressed="true"]'))?.focus({preventScroll:true});
            }catch(e){if(d.open){d.close();message(e.message,true);}}
          };
          viewAsset(subject,a);
          viewer.addEventListener("close",returnToList,{once:true});
        });
        box.dataset.material=r.assetId;
        const top=el("div",null,{class:"agent-work-row"});
        top.append(thumb,detail,view);box.append(top);
        const history=el("details"),toggle=el("summary","交付与采用记录");
        const moment=t=>new Date(t).toLocaleString();
        history.append(toggle,el("p","交回于 "+moment(r.deliveredAt)+" · 文件摘要 "+a.sha256.slice(0,12)));
        if(r.reviewedAt)history.append(el("p","最近审核 "+moment(r.reviewedAt)+" · "+a.review.note));
        if(r.versions.length)history.append(el("p","曾入库　"+r.versions.map(n=>"R"+n).join("、")));
        box.append(history);
        if(r.canRetry)box.append(button("安排返工",async()=>{
          const update=await api("/api/projects/"+p.id+"/retry",{jobId:r.jobId,revision:subject.revision});
          const added=update.jobs.find(j=>j.previousJobId===r.jobId);
          d.close();await load();
          const j=project()?.id===p.id&&project().jobs.find(v=>v.id===added?.id);
          if(j?.ready&&!desk().paused)return assign(project(),j);
          message("已在原队列创建返工任务，请核对参考图与协作开关。");
        },"agent-rework"));
        list.append(box);
      }
      if(rows.length>limit)list.append(button("查看更多 · 还剩 "+(rows.length-limit)+" 份",()=>{limit+=8;draw();}));
      if(data.unmatched)content.append(el("p",data.unmatched+" 条交付未匹配到原文件记录，暂不计入。",{class:"agent-subtitle"}));
      if(data.draft&&!member&&status==="all"){
        const preview=el("details",null,{class:"agent-draft-text"});
        preview.append(el("summary","预览制作动态"),el("p",data.draft),
          el("small","仅复制文字。请核对作品名和权属后自行决定是否分享。"),
          button("复制动态草稿",async()=>{
            const fresh=await read(subject);
            if(!fresh.draft||fresh.draft!==data.draft)throw Error("作品已变化，请重新核对。");
            await copy(fresh.draft);
          }));
        content.append(preview);
      }
      content.append(el("p","每份交付只计一次。本版采用只统计当前入库版本仍通过审核的素材。这里不发放平台积分。",{class:"agent-subtitle"}));
      content.scrollTop=keep;
    }
    draw();
  }
  function summary(panel,p){
    if(!desk())return;
    const section=el("section",null,{class:"agent-strip","aria-label":"单项协作"});
    const body=el("div"),tools=el("div",null,{class:"agent-tools"});
    const pendingRows=p.jobs.filter(pending), workers=desk().profiles;
    const received=p.assets.filter(a=>a.agent);
    const ready=received.filter(a=>a.review?.state==="approved");
    const running=pendingRows.filter(j=>!blocked(j.agent));
    body.append(el("strong",desk().paused?"单项协作已暂停":"协作助手 · "+workers.length+" 个已配对"),
      el("p","本作已授权 "+running.length+" 项　已交回 "+received.length+" 份　本机通过 "+ready.length+" 份"));
    if(pendingRows.length>running.length)
      body.append(el("p","有 "+(pendingRows.length-running.length)+" 项已停止或过期，可收回重新分配。"));
    if(desk().batches&&!desk().paused&&available(p).length>=2)
      tools.append(button("批量分工",()=>assignBatch(p),"agent-main"));
    if(desk().contributions&&received.length)
      tools.append(button("协作贡献",()=>contributions(p)));
    tools.append(button("接入说明",()=>document.querySelector("#ai-help").click()));
    if(workers.length){
      const paused=desk().paused;
      tools.append(button(paused?"恢复协作":"暂停协作",async()=>{
        await owner(paused?"resume":"pause");await load();
        message(paused?"可重新分配。已停止的旧授权保持失效。":"全部作品的单项授权已停止。外部工具需另行停止。");
      }));
      tools.lastElementChild.title="作用于当前工作区全部单项授权，不影响原有人工制作";
    }
    section.append(body,tools);panel.append(section);
    batchRows(p,panel);
    if(received.length){
      const list=el("div",null,{class:"agent-counts","aria-label":"本机协作记录"});
      for(const a of received.slice().reverse()){
        const result={pending:"待审",approved:"已通过",rejected:"已退回"}[a.review?.state]||"待核对";
        const card=button("",()=>viewAsset(p,a),"agent-delivery");
        const preview=a.kind==="image"?a:p.assets.findLast(t=>t.slot==="adult"&&t.review?.state==="approved");
        const frame=el("span",null,{class:"agent-frame"});
        if(preview)frame.append(el("img",null,{src:src(p,preview),alt:"",loading:"lazy"}));
        if(a.kind==="video")frame.append(el("span","▶",{class:"agent-play","aria-hidden":"true"}));
        const label=el("span",null,{class:"agent-delivery-name"});
        label.append(el("strong",getState().labels[a.slot]||a.slot),el("span",a.agent.name+" · "+(a.kind==="image"?"图片":a.duration.toFixed(1)+" 秒")));
        card.append(frame,label,el("span",result,{class:"agent-result "+a.review?.state}));
        card.title="查看原尺寸与审核";
        list.append(card);
      }
      panel.append(list);
      results(panel,p,ready);
    }
  }
  // Piggyback the existing activity cadence and only read the open project in the task tab.
  async function refresh(){
    if(!desk()||!inQueue()||document.querySelector("dialog[open]"))return;
    const p=project(), state=getState();
    const reply=await api("/api/agents/v1/progress?"+new URLSearchParams({id:p.id,revision:p.revision}));
    if(state!==getState()||!inQueue()||project()!==p||document.querySelector("dialog[open]"))return;
    const expired=Array.from(document.querySelectorAll("#panel [data-expiry]")).some(e=>Date.parse(e.dataset.expiry)<=Date.now());
    if(!reply.project&&!expired&&JSON.stringify(state.agentDesk)===JSON.stringify(reply.roster))return;
    state.agentDesk=reply.roster;
    if(reply.project)state.projects[state.projects.indexOf(p)]=reply.project;
    const focused=document.activeElement, row=focused?.closest("[data-job]")?.dataset.job;
    const scrollY=window.scrollY;
    redraw(project());
    if(window.scrollY!==scrollY)window.scrollTo(0,scrollY);
    if(row)Array.from(document.querySelectorAll("#panel .job button")).find(b=>
      b.closest("[data-job]").dataset.job===row&&b.textContent===focused.textContent)?.focus({preventScroll:true});
  }
  function includeActivity(data){
    const roster=desk();
    if(!roster?.profiles.length)return;
    const logs=[];
    let active=0,offered=0,review=0;
    for(const p of getState().projects){
      const jobs=new Map();
      for(const j of p.jobs){
        jobs.set(j.id,j);
        if(pending(j)&&!blocked(j.agent)){
          if(j.agent.state==="active")active++;
          else offered++;
        }
      }
      for(const a of p.assets)if(a.agent&&a.review?.state==="pending")review++;
      for(const e of (p.events||[]).slice(-30)){
        if(e.batch&&e.tasks){
          logs.push({id:e.id,worker:"主理人",at:e.at,message:(e.type==="agent-batch-assigned"?"批量分工":"收回剩余任务")+" · "+p.name+" · "+e.tasks.length+" 项"});
          continue;
        }
        if(!e.grant)continue;
        const action={"agent-assigned":"分配任务","agent-claimed":"接手任务","agent-revoked":"收回任务","artifact-attached":"交回素材"}[e.type];
        if(action)logs.push({id:e.id,worker:e.worker,at:e.at,message:action+" · "+p.name+" · "+(jobs.get(e.jobId)?.label||"作品")});
      }
    }
    data.logs=data.logs.concat(logs).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,40);
    data.agentSummary=[roster.paused?"单项协作已暂停":roster.profiles.length+" 个助手已配对",
      active&&active+" 项已接手",offered&&offered+" 项等接手",review&&review+" 份待审核"].filter(Boolean).join(" · ");
  }
  return {intro,summary,actions,description,label,refresh,blocked,includeActivity};
};
