"use strict";
const { official } = require("../academy-agent.cjs");
const { openWindow, loginWindow } = require("./official-window.cjs");

const {publicList}=require("./class-pilot.cjs");
const {setTimeout:wait}=require("node:timers/promises");

function reject(reason, status=422) {
  throw Object.assign(new Error(reason), {status, insight:true});
}
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;

// One registration controls the site field, numeric whitelist and workbench label.
// Unavailable counters stay null. Account totals do not belong to a single work.
const indicators={
  classroom:{support:["support_count","爱心"],reservations:["reservation_count","预约"]},
  academy:{likes:["likeCount","喜欢"]},
};
function measure(platform,row) {
  return Object.fromEntries(Object.entries(indicators[platform]).map(([key,[field]])=>[key,count(row[field])]));
}
function metricLabels(platform) {
  return Object.fromEntries(Object.entries(indicators[platform]).map(([key,[,label]])=>[key,label]));
}
const clean = (text, max=100) => typeof text === "string" ?
  text.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0,max) : "";
const id32 = /^[0-9a-f]{32}$/;
const petId = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
function label(row) {
  const name=clean(row.name);
  if (!name) reject("平台作品缺少名称，已保留上次记录");
  return name;
}
function category(value, known) {
  return known.includes(value) ? value : null;
}
function classRow(row) {
  if (typeof row?.id !== "string" || !id32.test(row.id)) reject("Class 作品号无效");
  return {
    id:row.id, name:label(row), author:clean(row.author_name),
    revision:count(row.revision), version:clean(row.draft?.version_id), series:clean(row.style_tag),
    review:category(row.review_status,["draft","pending","preview","published","rejected","withdrawn"]),
    visibility:category(row.visibility,["private","preview","published","hidden","withdrawn"]),
    live: typeof row.live === "boolean" ? row.live : null,
    values:measure("classroom",row),
  };
}

function checkIdle(drafts) {
  if (drafts.busy || drafts.batch?.running || drafts.batch?.pending)
    reject("Class 正在投稿，请在当前任务完成后更新数据",409);
}

// Never pass through author drafts, review notes, query strings or arbitrary hosts.
function publicRow(item) {
  const {id,name,author,visibility,live,values}=classRow(item);
  if(!["published","preview"].includes(visibility) || item.has_public_version!==true)
    reject("Class 公开状态发生变化，已保留上次快照",409);
  const url=typeof item.thumbnail==="string" ? item.thumbnail : "";
  let thumbnail=null;
  if(/^https:\/\/img\.bjcwyuan\.com\/class\/api\/pet-assets\/[a-f0-9]{64}\.webp$/.test(url))
    thumbnail=url;
  else if(url==="/api/community-public/projects/"+id+"/image/10" ||
    /^\/api\/creator-media55\/[a-f0-9]{64}\.webp$/.test(url))
    thumbnail="https://class.bjcwyuan.com"+url;
  const updated=count(item.updated_at);
  return {id,name,author,visibility,live,values,thumbnail,
    updatedAt:updated && updated<=8640000000000 ? new Date(updated*1000).toISOString():null,
    growth:count(item.growth_count),outfits:count(item.outfit_count)};
}

const publicCatalog={scope:"class-public-v1",audience:"public",source:"/api/community-public/projects"};
class ClassPublicInsights {
  constructor(drafts,get=fetch) { this.drafts=drafts; this.get=get; }
  ready() { return true; }
  async collect(progress) {
    let first=true;
    const entries=await publicList(async (url,options)=>{
      if(!first) await wait(170);
      first=false;
      checkIdle(this.drafts);
      const response=await this.get(url,options);
      if(response.status===429) reject("公开目录暂时限流，请稍后再试",429);
      if(response.status!==200) reject("无法读取 Class 公开目录，请稍后重试",502);
      return response;
    },{project:publicRow,progress});
    checkIdle(this.drafts);
    return {...publicCatalog,rows:[...entries.values()]};
  }
}

class ClassInsights {
  constructor(drafts) { this.drafts=drafts; }
  connection() { return loginWindow(this.drafts.api.page); }
  ready() { return this.drafts.api.ready(); }
  checkIdle() { checkIdle(this.drafts); }
  async open() {
    this.checkIdle();
    return this.drafts.api.open();
  }
  async collect(progress) {
    this.checkIdle();
    const {api}=this.drafts;
    const identity=await api.identify({contribution:true});
    const sameAccount=()=>!this.drafts.owner || this.drafts.owner===identity.owner;
    if (!sameAccount()) reject("请在发布中心重新确认 Class 账号",401);
    const rows=[], ids=new Set();
    let pages=1, total;
    for(let page=1;page<=pages;page++){
      this.checkIdle();
      const result=await api.listForInsights(page);
      if (result?.page!==page || !Array.isArray(result.items) || result.items.length>100 ||
          !Number.isSafeInteger(result.pages) || result.pages<1 || result.pages>30 ||
          count(result.total)===null || result.total>300 ||
          (page>1 && (total!==result.total || pages!==result.pages)))
        reject("Class 列表有变动或分页不完整，未更新快照");
      pages=result.pages;
      total=result.total;
      for (const item of result.items) {
        const row=classRow(item);
        if(ids.has(row.id)) reject("检测到重复作品号，未更新快照");
        ids.add(row.id);
        rows.push(row);
      }
      progress(rows.length,total);
    }
    const end=await api.identify();
    if (!sameAccount() || end.owner!==identity.owner) reject("Class 登录账号已改变，已放弃本次结果",401);
    if(rows.length!==total || [identity.projects,end.projects].some(n=>n!==total))
      reject("Class 作品数与作者汇总不一致，请在投稿结束后更新");
    const stats={};
    for (const key of ["projects","published","reservations","hearts","teacher_hearts","family_hearts","style_expectations"])
      stats[key]=count(identity.contribution?.[key]);
    return {scope:identity.owner, source:"/api/developer/community/projects", rows,
      contributor:{source:"/api/developer/community/self",values:stats}};
  }
}

function academyRows(response) {
  if (!Array.isArray(response?.pets) || response.pets.length>2000) reject("学院目录不完整");
  const rows=[], seen=new Set();
  for(const row of response.pets) {
    if(typeof row?.id!=="string" || !petId.test(row.id) || seen.has(row.id))
      reject("学院目录存在无效或重复的宠物 ID");
    seen.add(row.id);
    // A moderator may see additional hidden entries. Never include those in a shared catalog.
    if(row.settings?.directoryVisible!==true || row.settings.existingVisible===false ||
       row.settings.rightsStatus==="blocked") continue;
    rows.push({id:row.id,name:label(row),series:clean(row.series),
      version:clean(row.edition),family:clean(row.familyId,128),
      visibility:row.previewOnly===true?"preview":"catalog",
      values:measure("academy",row)});
  }
  return rows;
}
function issues(list) {
  if (!Array.isArray(list) || list.length>20) reject("学院反馈摘要不完整");
  const seen=new Set();
  return list.flatMap(issue=>{
    const id=clean(issue?.id);
    if(!/^[a-f0-9-]{36}$/.test(id) || seen.has(id) ||
        typeof issue?.petId!=="string" || !petId.test(issue.petId)) return [];
    seen.add(id);
    const at=new Date(issue.createdAt);
    return [{id,petId:issue.petId,
      category:category(issue.category,["image","interaction","source","other"]),
      status:category(issue.status,["open","reviewing","resolved","dismissed"]),
      at:issue.createdAt && Number.isFinite(+at) ? at.toISOString() : null}];
  });
}

// Runs solely inside the user-opened official Academy page. Credentials never
// leave the first-party page. Return a projection, never member data or free text.
async function inAcademy({site, withFeedback, feedbackScope}) {
  if (location.origin!==site) return {error:401};
  const token=localStorage.getItem("tt-auth-token");
  if(!token) return {error:401};
  async function read(route, input) {
    if(token!==localStorage.getItem("tt-auth-token")) return {error:401};
    const response=await fetch(route,{
      method:"POST",mode:"same-origin",credentials:"same-origin",redirect:"error",cache:"no-store",
      signal:AbortSignal.timeout(20000),
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
      body:JSON.stringify(input)
    });
    if(!response.ok) return {error:response.status};
    const packet=await response.json();
    if ([401,403,429].includes(packet?.code)) return {error:packet.code};
    return packet?.code===0 && packet.data ? packet.data : {error:502};
  }
  // The visible catalog has no stable account identifier. Resolve it within
  // the official window and return only a scoped digest, never the profile.
  const account=await read("/api/auth/verify",{});
  if(account.error) return {error:account.error};
  const id=account.userId;
  if(account.ok!==true || !(typeof id==="string" && id.length<=128 && id.trim() ||
    Number.isSafeInteger(id) && id>0)) return {error:401};
  const bytes=new TextEncoder().encode(JSON.stringify(["academy-catalog-v2",site,String(id)]));
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  const scope=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
  async function summaries() {
    const list=await read("/api/pet-library/admin-feedbacks",{state:"all",offset:0,limit:20});
    if(token!==localStorage.getItem("tt-auth-token")) return {error:401};
    if(list.error || !Array.isArray(list.items)) return {error:list.error||502};
    return {feedback:list.items.map(({id,petId,category,status,createdAt})=>
      ({id,petId,category,status,createdAt}))};
  }
  if(feedbackScope!==undefined) {
    if(feedbackScope!=="account-v2:"+scope) return {error:401};
    return summaries();
  }
  const catalog=await read("/api/pet-library/catalog",{catalogProtocol:3,catalogRevision:window.HSXY_PET_CATALOG_REVISION||""});
  if(catalog.error || !Array.isArray(catalog.pets)) return {error:catalog.error||502};
  const pets=catalog.pets.map(({id,name,series,edition,familyId,previewOnly,likeCount,settings})=>
    ({id,name,series,edition,familyId,previewOnly,likeCount,settings:{
      directoryVisible:settings?.directoryVisible,existingVisible:settings?.existingVisible,rightsStatus:settings?.rightsStatus
    }}));
  const data={pets,scope,isAdmin:catalog.isAdmin===true};
  if (withFeedback && data.isAdmin) {
    try {
      const list=await summaries();
      if(list.error===401) return {error:401};
      if(list.error===403) data.isAdmin=false;
      if(list.feedback) data.feedback=list.feedback;
    } catch { /* Catalog and feedback have independent availability. */ }
  }
  if (token!==localStorage.getItem("tt-auth-token")) return {error:401};
  return data;
}

class AcademyInsights {
  ready() { return !!this.page && !this.page.isClosed() && new URL(this.page.url()).origin===official; }
  connection() { return loginWindow(this.page); }
  open() { return openWindow(this,official,"幻兽学院",official+"/#/auth"); }
  async disconnect() {
    await this.browser?.close().catch(()=>{});
    this.page=this.browser=null;
    return {connected:false};
  }
  async feedback(feedbackScope) {
    const data=await this.page.evaluate(inAcademy,{site:official,feedbackScope});
    if(data?.error) throw Object.assign(Error(),{status:data.error});
    return issues(data?.feedback);
  }
  async collect(progress, withFeedback) {
    if(!this.ready()) reject("请先打开学院登录窗口",401);
    const data=await this.page.evaluate(inAcademy,{site:official,withFeedback});
    if(data?.error) throw Object.assign(Error(),{status:data.error});
    if(typeof data?.scope!=="string" || !/^[0-9a-f]{64}$/.test(data.scope))
      reject("未能核验学院账号，请在官方窗口重新登录",401);
    const rows=academyRows(data);
    progress(rows.length,rows.length);
    const feedback=withFeedback && data.isAdmin && data.feedback ? issues(data.feedback) : null;
    return {scope:"account-v2:"+data.scope,source:"/api/pet-library/catalog",rows,
      admin:data.isAdmin===true,feedback,feedbackSource:"/api/pet-library/admin-feedbacks",
      feedbackError:withFeedback && !feedback ? (data.isAdmin ? "反馈暂时无法读取" : "仅学院管理员可读取反馈摘要") : null};
  }
}
module.exports={publicCatalog,metricLabels,ClassInsights,ClassPublicInsights,AcademyInsights,reject,academyRows,issues,inAcademy};
