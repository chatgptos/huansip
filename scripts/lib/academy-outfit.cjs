'use strict';
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {official,probe,terms,client,uploadSlot}=require('../academy-agent.cjs');
const {request}=require('./academy-owner.cjs');
const merit=require('./academy-merit.cjs');
const {runDraft,saveJSON}=require('./publish-task.cjs');
const slots=['egg','baby','juvenile','adult','ultimate'];
const route='/api/pet-production/';
const digest=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const hex=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
const uid=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
function check(ok,message){if(!ok)throw Error(message);}
function snapshot(wardrobe,b){
  const p=wardrobe.source(b.projectId);
  const v=wardrobe.list(b).variants.find(v=>v.id===b.id), r=v?.versions.find(x=>x.revision===b.revision);
  check(r&&v.target==='academy'&&['skin2','skin3'].includes(v.type),'请选择学院的第二或第三套装');
  check(!v.versions.some(x=>x.revision<=r.revision&&x.imported),'接收的试穿包不能投稿，请使用自己的原创档案');
  const originalHashes=slots.map(slot=>p.assets.find(a=>a.slot===slot&&p.published?.assetIds?.includes(a.id)&&a.review?.state==='approved')?.sha256);
  check(originalHashes.every(hex)&&new Set(originalHashes).size===5,'请先在原作品库确认五形态定稿，再匹配学院原作');
  const rows=slots.map(slot=>{
    const a=r.assets[slot];
    check(a&&hex(a.sha256)&&a.file.split('.')[0]===a.sha256&&a.bytes>0&&a.bytes<=6291456&&a.width>=1024&&
      a.width<=4096&&a.height===a.width,'请补齐五张 1024 至 4096 像素的正方形原图');
    return {slot,sha256:a.sha256,bytes:a.bytes,file:a.file};
  });
  const hashes=rows.map(x=>x.sha256);
  check(new Set(hashes).size===5&&hashes.some((h,i)=>h!==originalHashes[i]),'请使用五张不同的装扮图片，不能重复提交原装');
  return {rows,hashes,originalHashes,key:v.type,name:v.name,pet:p.name,
    seal:digest([p.id,v.id,v.type,r.revision,v.name,originalHashes,hashes])};
}
async function policy(readOnly=false){
  check(process.env.NODE_TLS_REJECT_UNAUTHORIZED!=='0','请启用 HTTPS 证书验证');
  const caps=await probe(official);
  if(readOnly)check(caps.academyCreators===1,'学院暂未开放本人投稿查询。你的本机作品仍可正常制作和预览。');
  else check(caps.academyOutfits===1,'学院尚未开放单套投稿。作品已保留在本机，无需重发整只幻兽。');
  const legal=(await request('/api/health')).registrationLegal;
  check(legal?.termsPath==='/terms.html'&&legal.privacyPath==='/privacy.html'&&legal.privacyVersion&&legal.termsVersion,
    '学院登录协议暂不可用');
  const agreement=readOnly?null:await terms(official);
  const consent={termsVersion:legal.termsVersion,privacyVersion:legal.privacyVersion};
  const credits=readOnly&&caps.academyMerit===merit.rule;
  return {origin:official,consent,agreement,...(credits?{meritRule:merit.rule}:{}),
    seal:digest([consent,readOnly?(credits?merit.rule:'projects'):agreement.sha256])};
}
// Read only the authenticated creator's summaries. Never infer ownership from a name or local publish flag.
const creditSlots=[...slots,'feeding','petting','bathing','evolution'];
function creditSummary(a) {
  if(a?.protocol!==1 || !['new','pending','published','withdrawn','rejected','removed'].includes(a.status) ||
      !Number.isSafeInteger(a.revision) || a.revision<0 || !Array.isArray(a.slots) ||
      !a.slots.every(s=>creditSlots.includes(s)) || new Set(a.slots).size!==a.slots.length ||
      (a.status!=='new' && (!uid(a.id)||!a.slots.length))) return;
  return {protocol:1,status:a.status,id:a.status==='new'?null:a.id,revision:a.revision,
    slots:creditSlots.filter(s=>a.slots.includes(s)),available:a.available===true,
    reason:['scope','changed','source'].includes(a.reason)?a.reason:null};
}
function projectSummary(p,child=false){
  const valid=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
  check(uid(p?.id)&&typeof p.name==='string'&&valid(p.images,5)&&valid(p.videos,4),'学院投稿摘要不完整，请刷新');
  const state=['draft','uploading','ready','pending','rejected','approved','published'].includes(p.state)?p.state:'unknown';
  const row={id:p.id,name:p.name.slice(0,128),revision:Number.isSafeInteger(p.revision)?p.revision:null,
    state,images:p.images,videos:p.videos,reason:state==='rejected'?String(p.reason||'').slice(0,512):''};
  if(child)return {...row,number:[2,3].includes(p.number)?p.number:null};
  check(Array.isArray(p.outfits)&&p.outfits.length<=2,'学院装扮摘要不完整，请刷新');
  const petId=state==='published'&&typeof p.petId==='string'?p.petId.slice(0,128):null;
  const activity=creditSummary(p.activity);
  return {...row,petId,outfits:p.outfits.map(o=>projectSummary(o,true)),...(activity?{activity}:{})};
}
function item(s,p){
  const l=s.local,t=p.outfit;
  check(uid(p.id)&&hex(p.version)&&p.name===l.pet,'学院原作身份不匹配');
  let state='new',count=0,reason='',source='',edition=1;
  if(t){
    check(uid(t.id)&&t.originalId===p.id&&t.key===l.key&&t.version===p.version&&t.assets&&
      ['draft','pending','approved','rejected'].includes(t.state)&&Array.isArray(t.hashes)&&t.hashes.length===5,
      '平台回执与当前原作不符，请重新核对');
    const same=t.name===l.name&&l.hashes.every((h,i)=>t.hashes[i]===h);
    state=same?t.state:t.state==='rejected'?'revise':'conflict';
    reason=state==='conflict'?'该位置已有其他版本，不能覆盖。':t.reason;
    edition=t.edition+(state==='revise'?1:0);
    if(same){
      source=t.source;
      for(const a of l.rows){
        const x=t.assets[a.slot];
        if(!x)continue;
        check(x.sha256===a.sha256&&x.bytes===a.bytes&&x.kind==='image'&&x.source===source,'装扮回执含不同图片，已停止');
        count++;
      }
      check(state==='draft'||count===5,'平台审核回执缺图，请联系管理员');
    }
  }
  return {originalId:p.id,version:p.version,name:p.name,state,count,source,reason,edition,
    id:t?.id||null,revision:t?.revision||null,submittedAt:t?.submittedAt||null,
    seal:digest([s.id,l.seal,p.id,p.version,t?.id,t?.revision,count,state])};
}
class AcademyOutfits {
  constructor(wardrobe){this.wardrobe=wardrobe;this.sessions=new Map();this.active=new Set();}
  async close(s){
    this.sessions.delete(s.id);clearTimeout(s.timer);
    const credential=s.token;s.token=null;
    try{await request('/api/auth/logout',credential,{});}catch{throw Error('本机已断开，学院会话退出未确认');}
  }
  touch(s){
    clearTimeout(s.timer);
    s.timer=setTimeout(()=>this.close(s).catch(()=>{}),15*60*1000);
    s.timer.unref();
  }
  async login(b,l){
    check(b.accepted===true&&typeof b.username==='string'&&b.username.trim()&&typeof b.password==='string'&&b.password,
      '请填写本人学院主账号并确认协议');
    check(this.sessions.size<4,'请先关闭其他学院投稿窗口');
    const info=await policy(l===null);
    check(info.seal===b.policy,'协议已变更，请重新阅读');
    const username=b.username.trim();
    const auth=await request('/api/auth/login',null,{username,password:b.password,consentProtocol:1,legalConsent:{accepted:true,...info.consent}});
    check(hex(auth?.token),'请使用学院主账号登录');
    const s={id:crypto.randomUUID(),token:auth.token,username,local:l,policy:info};
    s.manageMerit=l===null&&info.meritRule===merit.rule&&b.manageMerit===true;
    this.sessions.set(s.id,s);this.touch(s);
    try{return {session:s.id,username,items:l===null?await this.projects(s):await this.list(s)};}
    catch(e){await this.close(s).catch(()=>{});throw e;}
  }
  async projects(s){
    check(s?.token&&s.local===null,'本次查询已断开，请重新连接学院账号');
    const result=await request(route+'creator/projects',s.token,{});
    check(Array.isArray(result?.items)&&result.items.length<=20,'学院未返回可核对的投稿清单');
    check(s.token,'本次查询已断开，请重新连接学院账号');
    this.touch(s);
    return merit.attach(s,result.items.map(p=>projectSummary(p)),result.items);
  }
  // Reuse the short-lived owner read session. Return no prompts, owners or grant data.
  async editionProgress(session,id,rows){
    const s=this.sessions.get(session);
    check(uid(id)&&s?.local===null&&s.token,'请先通过「我的学院投稿」登录');
    const row=(await this.projects(s)).find(r=>r.id===id);
    check(row&&row.images===5&&row.videos===4&&rows.length===9,'本人原作尚未核齐五形态和四段视频');
    const p=await request(route+'owner/detail',s.token,{id});
    check(s.token && this.sessions.get(session)===s,'连接已断开，请重新核对');
    check(p?.id===id&&!p.outfit&&p.revision===row.revision&&
      (row.state==='published'?p.state==='approved'&&row.petId:p.state===row.state)&&
      rows.every(a=>p.assets?.[a.slot]?.sha256===a.sha256&&p.assets[a.slot].bytes===a.bytes),
      '学院原作的版本或九份素材与本机不一致，请核对原稿。');
    const activity=row.state==='published'&&row.activity?.available?row.activity:null;
    return {workId:id,revision:row.revision,state:row.state,...(activity?{activity}:{})};
  }
  async activity(session,proof,action,selected){
    const s=this.sessions.get(session),a=proof.activity;
    check(s?.local===null && s.token && a?.available && proof.state==='published','连接或作品状态已变化，请重新核对');
    const submit=action==='submit',body={protocol:1,work:proof.workId,revision:a.revision,confirmed:true};
    if(submit){
      check(['new','withdrawn','rejected'].includes(a.status)&&selected.length>0,'请查看已有动态');
      Object.assign(body,{slots:creditSlots.filter(k=>selected.includes(k)),version:proof.revision,disclosure:'author-ai-v1'});
      check(body.slots.length===selected.length,'请核对已采用的制作环节');
    }else{
      check(action==='withdraw'&&uid(a.id)&&['pending','published'].includes(a.status),'当前动态不可撤回');
      body.id=a.id;
    }
    const ack=creditSummary(await request(route+'creator/activity-'+action,s.token,body));
    check(ack && ack.revision===a.revision+1 &&
      (submit ? ack.status==='pending' && ack.slots.join()===body.slots.join() :
        ack.id===a.id && ack.status==='withdrawn'),'动态回执待确认，请重新读取本人投稿');
    return {status:ack.status,id:ack.id};
  }
  async list(s){
    const l=s.local;
    const result=await request(route+'owner/outfit-list',s.token,{key:l.key,originalHashes:l.originalHashes});
    check(Array.isArray(result?.items)&&result.items.length<=20,'学院未返回有效原作列表');
    const items=result.items.filter(p=>p.name===l.pet).map(p=>item(s,p));
    for(const p of items){
      if(!p.id||!['pending','approved','rejected'].includes(p.state))continue;
      const folder=path.join(this.wardrobe.root,'academy-receipts'),file=path.join(folder,p.id+'.json');
      if(!fs.existsSync(file))continue;
      check(fs.lstatSync(folder).isDirectory()&&!fs.lstatSync(folder).isSymbolicLink()&&fs.lstatSync(file).isFile(),'原回执路径无效');
      const record=JSON.parse(fs.readFileSync(file,'utf8'));
      check(record.projectId===p.id&&record.originalId===p.originalId&&record.version===p.version&&
        record.transfer?.platform==='academy-outfit','原装扮回执不匹配');
      if(record.transfer.remoteState===p.state&&record.revision===p.revision)continue;
      record.revision=p.revision;record.submittedAt=p.submittedAt;
      record.transfer.remoteState=p.state;record.transfer.phase='read-only';
      record.transfer.updatedAt=new Date().toISOString();
      saveJSON(file,record);
    }
    return items;
  }
  async current(s,id){
    const found=(await this.list(s)).find(x=>x.originalId===id);
    check(found,'未找到本人审核通过的对应原作，请先核对原图和账号');
    return found;
  }
  async save(s,b,p){
    check((['new','revise'].includes(p.state)||p.state==='draft'&&p.count<5)&&b.authorized===true&&
      typeof b.password==='string'&&b.password,'请确认本次五图授权，已完成的稿件不能重传');
    const source=p.source||String(b.source||'').trim();
    check(source.length>=3&&source.length<=240&&!/hsxy_pa_|Bearer |[\x00-\x1f]/i.test(source),'请填写真实素材来源，勿含凭证');
    const l=s.local;
    const rows=l.rows.map(a=>({...a,file:this.wardrobe.file(a.file)}));
    const payload={originalId:p.originalId,key:l.key,name:l.name,hashes:l.hashes,version:p.version,source,
      previousId:p.id,authorized:true,password:b.password};
    const res=await request(route+'owner/outfit-draft',s.token,payload);
    check(uid(res?.project?.id)&&(!p.id||p.state==='revise'||p.id===res.project.id),'学院未确认原装扮编号，请先刷新');
    const id=res.project.id;
    const api=client({origin:official,token:res.token});
    const folder=path.join(this.wardrobe.root,'academy-receipts');
    fs.mkdirSync(folder,{recursive:true,mode:0o700});
    check(fs.lstatSync(folder).isDirectory()&&!fs.lstatSync(folder).isSymbolicLink(),'私人回执目录无效');
    const file=path.join(folder,id+'.json'),key=digest([official,p.originalId,p.version,l.key,l.name,l.hashes,source]);
    let record={projectId:id,originalId:p.originalId,version:p.version};
    if(fs.existsSync(file)){
      check(fs.lstatSync(file).isFile(),'原回执路径无效');
      record=JSON.parse(fs.readFileSync(file,'utf8'));
      check(record.projectId===id&&record.originalId===p.originalId&&record.version===p.version,'请核对原装扮回执');
    }
    let remote;
    const refresh=async()=>{
      remote=await api.call('agent/status',{id});
      check(remote.id===id&&remote.outfit?.originalId===p.originalId&&remote.outfit.version===p.version&&
        remote.outfit.key===l.key&&remote.state==='draft'&&remote.outfit.source===source&&
        l.hashes.every((h,i)=>h===remote.outfit.hashes[i]),'授权或草稿状态已改变，请先刷新');
    };
    const adapter={
      open:async()=>{await refresh();return {readOnly:false};},
      confirmedHash:a=>{
        const x=remote.assets[a.slot];
        check(!x||(x.sha256===a.sha256&&x.source===source&&x.bytes===a.bytes),'平台已存在不同的图片，请人工核实');
        return x?.sha256;
      },
      put:async a=>{
        check(s.token,'学院授权已断开，请重新登录后续传');
        await uploadSlot(api,id,a,source);await refresh();
      },
      verify:async()=>{
        const saved=await this.current(s,p.originalId);
        check(saved.id===id&&saved.state==='draft'&&saved.count===5,'私人草稿回读不完整');
        return saved;
      }
    };
    return runDraft({record,platform:'academy-outfit',taskId:id,digest:key,rows,adapter,
      persist:()=>{
        saveJSON(file,record);
        s.progress={count:Object.keys(record.transfer.confirmed).length,phase:record.transfer.phase};
      }});
  }
  async submit(s,b,p){
    check(b.accepted===true&&p.state==='draft'&&p.count===5&&uid(p.id),'请在回读五张图片后单独确认送审');
    const current=await terms(official);
    check(current.sha256===s.policy.agreement.sha256,'投稿协议有变化，请重新连接');
    for(const a of s.local.rows){
      await request(route+'asset?'+new URLSearchParams({projectId:p.id,slot:a.slot}),s.token,undefined,a);
    }
    const proof=await request(route+'owner/outfit-submit',s.token,{id:p.id,version:p.version,
      accepted:true,expectedRevision:p.revision,agreementSha256:current.sha256});
    const confirmed=await this.current(s,p.originalId);
    check(confirmed.id===p.id&&proof?.id===p.id&&['pending','approved'].includes(confirmed.state)&&confirmed.submittedAt,
      '送审回执待核对，请刷新原稿');
    return confirmed;
  }
  async dispatch(action,b){
    const s=this.sessions.get(b.session);
    if(action==='hsclose'){
      if(s)await this.close(s);
      return {closed:true};
    }
    if(action==='hsreadpolicy')return policy(true);
    if(action==='hsreadlogin')return this.login(b,null);
    if(action==='hsprojects')return {items:await this.projects(s)};
    if(action==='hsmerit')return merit.confirm(s,b);
    check(s?.local!==null,'查询连接仅可查看本人投稿，请在皮肤中心单独确认投稿');
    if(action==='hsprogress'&&s)return s.progress||{count:0,phase:'checking'};
    const l=snapshot(this.wardrobe,b);
    if(action==='hspolicy')return policy();
    if(action==='hslogin')return this.login(b,l);
    check(s&&s.token&&l.seal===s.local.seal,'本次学院连接已失效或本机文件已变化，请重新连接');
    this.touch(s);
    if(action==='hslist')return {items:await this.list(s)};
    check(['hsdraft','hssubmit'].includes(action)&&uid(b.originalId),'请选择学院原作');
    const lock=b.originalId+':'+l.key;
    check(!this.active.has(lock),'同一套装正在处理，请稍后刷新原记录');
    this.active.add(lock);
    s.progress=null;
    try{
      const p=await this.current(s,b.originalId);
      check(p.seal===b.seal,'平台进度已改变，请先刷新原稿');
      return action==='hsdraft'?await this.save(s,b,p):await this.submit(s,b,p);
    }finally{this.active.delete(lock);}
  }
}
module.exports={AcademyOutfits,snapshot};
