// Loaded only by the isolated browser regression. Never included in a distribution.
const path=require("node:path");
const root=process.env.S2_RELEASE_DIR || path.join(__dirname,"..");
const {ClassSession}=require(path.join(root,"scripts/lib/class-session.cjs"));
const {AcademyInsights,ClassPublicInsights}=require(path.join(root,"scripts/lib/insight-sources.cjs"));
const assert=require("node:assert/strict");
// Intercept the public list separately from the account, without a network fallback.
const readPublic=async (url,options)=>{
  assert.equal(url,"https://class.bjcwyuan.com/api/community-public/projects?page=1");
  assert.equal(options.credentials,"omit");
  const items=["公开名 · 山谷","公开名 · 旧版海星","隔离测试 · 草稿"].map((name,i)=>({
    id:[1,2,8][i].toString().repeat(32),name,has_public_version:true,
    author_name:i===2?"测试作者甲":"测试作者",updated_at:1798337000-i,
    live:true,visibility:"published",support_count:8,reservation_count:0,
  }));
  return {status:200,json:async()=>({page:1,pages:1,total:items.length,items})};
};
const collect=ClassPublicInsights.prototype.collect;
ClassPublicInsights.prototype.collect=async function(progress) {
  this.get=readPublic;
  return collect.call(this,progress);
};
ClassSession.prototype.ready=function(){return !!this.testActive;};
ClassSession.prototype.open=async function(){ this.testActive=true; return {opened:true}; };
ClassSession.prototype.testLogin={phase:"detected"};
const {ClassInsights}=require(path.join(root,"scripts/lib/insight-sources.cjs"));
ClassInsights.prototype.connection=function(){return this.drafts.api.testLogin;};
ClassSession.prototype.request=async function(route, method="GET"){
  assert.equal(method,"GET");
  if(route==="/auth/me") return {user:{id:1,username:"mock-s2"}};
  if(route==="/developer/community/self") return {contribution:{projects:3,hearts:10,teacher_hearts:6,family_hearts:4,
    style_expectations:7,reservations:5,published:2},can_create:false};
  assert.equal(route,"/developer/community/projects?size=100&page=1");
  return {page:1,pages:1,total:3,items:["山谷旅人","海星伙伴","草稿"].map((name,i)=>({
    id:(i+1).toString().repeat(32),name:"隔离测试 · "+name,author_name:"测试作者",live:i===0,
    visibility:i<2?"published":"private",review_status:["published","pending","draft"][i],
    revision:i+1,support_count:[0,10,null][i],reservation_count:[4,1,0][i]
  }))};
};
AcademyInsights.prototype.open=async function(){
  this.page={url:()=>require(path.join(root,"scripts/academy-agent.cjs")).official,
    isClosed:()=>false,evaluate:async(fn,args)=>({scope:"d".repeat(64),isAdmin:true,
      pets:[{id:"test-r1-studio",name:"隔离测试 · 雪地",likeCount:21,settings:{directoryVisible:true}}],
      feedback:args.withFeedback||args.feedbackScope?[{id:"7b85b489-80aa-49a7-a472-59660f380987",petId:"test-r1-studio",
        category:"interaction",status:"reviewing",createdAt:"2026-11-21T12:00:00Z",description:"do-not-display"}]:undefined
    })};
  return {opened:true};
};
