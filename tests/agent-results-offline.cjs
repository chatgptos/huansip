// Loaded exclusively by agent-desk-browser.cjs in a throwaway process.
// Exercise the shipped adapters. Prevent all access to external networks.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
assert.equal(process.env.S5_RECEIPT_TEST,"isolated");
const {ClassSession}=require(path.resolve("scripts/lib/class-session.cjs"));
const owner=crypto.randomBytes(32).toString("hex"),id=crypto.randomUUID(),items=new Set();
const response=data=>Response.json({code:0,data});
let draft;
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
const token="hsxy_pa_"+crypto.randomBytes(32).toString("base64url");
const permit={id:sha(token),expiresAt:Date.now()+600000,scopes:["draft","upload","status","submit"]};
const legal={id:"pet-production-submission",version:"本机隔离验证",paragraphs:["请核对创作授权及全部素材。本地测试不会向公网发送作品。"]};
const raws=new Map();
let hs,granted=false,interrupted=false;
const localFetch=global.fetch;
let site;
if(process.env.HS_TEST_FIXTURE==="isolated") process.on("message",m=>{
  if(m.askFixture){
    assert.equal(hs.state,"approved");
    process.send({fixture:{id,revision:hs.revision,assets:hs.assets}});
  }else if(m.loopback){
    assert(!site && /^http:\/\/127\.0\.0\.1:\d+$/.test(m.loopback));
    site=m;process.send({linked:true});
  }
});
global.fetch=async (url,opts)=>{
  const u=new URL(url);
  assert.equal(u.origin,"https://ai.guogunag.com");
  const r=u.pathname.replace(/^\/api\/(pet-production\/)?/,"");
  if(site && r==="capabilities")return localFetch(site.loopback+u.pathname,{...opts,redirect:"error"});
  if(r==="capabilities")return response({scopedAgentGrant:true,uploadQueue:"mysql",maxFileBytes:33554432,academyCreators:1});
  if(r==="health")return response({registrationLegal:{termsPath:"/terms.html",privacyPath:"/privacy.html",termsVersion:"v1",privacyVersion:"v1"}});
  if(r==="agreement")return response({...legal,sha256:sha(JSON.stringify(legal))});
  if(r==="auth/login")return response({token:owner});
  if(r.startsWith("agent/")||r==="upload"){
    assert.equal(opts.headers.Authorization,"PetAgent "+token);
    if(r==="upload"){
      const slot=u.searchParams.get("ticketId");
      assert.equal(opts.method,"PUT");assert(!raws.has(slot));
      const chunks=[];
      for await(const chunk of opts.body)chunks.push(chunk);
      const data=Buffer.concat(chunks);
      raws.set(slot,data);
      hs.assets[slot]={sha256:sha(data),bytes:data.length,kind:data.toString("ascii",4,8)==="ftyp"?"video":"image"};
      hs.revision++;
      process.send({uploaded:slot});
      if(raws.size===3&&!interrupted){interrupted=true;throw Error("本地演练 · 第 3 项回执中断");}
      return response({});
    }
    const body=JSON.parse(opts.body);
    if(r==="agent/create"){
      assert(!hs&&granted);
      hs={id,name:body.name,revision:0,state:"draft",assets:{},grantId:permit.id};
      process.send({created:id});
      return response(hs);
    }
    if(r==="agent/ticket")return response({ticketId:body.ticketId,state:"ready"});
    assert.equal(body.id,id);
    if(r==="agent/status")return response(hs);
    if(r==="agent/progress")return response({});
    if(r==="agent/reserve")return response({ticketId:body.slot,state:"ready"});
    if(r==="agent/submit"){
      assert.equal(hs.state,"draft");assert.equal(raws.size,9);
      assert.equal(body.expectedRevision,hs.revision);
      assert.equal(body.agreementSha256,sha(JSON.stringify(legal)));
      process.send({sent:id});hs.state="pending";return response(hs);
    }
    throw Error("Unplanned agent action");
  }
  assert.equal(opts.headers.Authorization,"Bearer "+owner);
  if(site && ["creator/projects","creator/activity-submit","creator/activity-withdraw","creator/merit-register","creator/merit-appeal","owner/detail"].includes(r)){
    return localFetch(site.loopback+u.pathname,{...opts,redirect:"error",headers:{...opts.headers,Authorization:"Bearer "+site.key}});
  }
  if(r==="auth/logout")return response({});
  if(r==="owner/list")return response({projects:hs?[hs]:[],grants:granted?[permit]:[]});
  if(r==="pet-library/catalog")return response({pets:[]});
  if(r==="owner/grant"){assert(!granted);granted=true;return response({...permit,token});}
  if(r==="asset"){
    const data=raws.get(u.searchParams.get("slot"));
    assert.equal(u.searchParams.get("projectId"),id);
    return new Response(data,{headers:{"content-length":String(data.length)}});
  }
  if(r==="creator/projects"){
    assert(["pending","approved"].includes(hs?.state));
    hs.state="approved";
    return response({items:[{id,name:hs.name,revision:hs.revision,images:5,videos:4,state:hs.state,outfits:[]}]});
  }
  if(r==="owner/detail"){assert.equal(JSON.parse(opts.body).id,id);return response(hs);}
  throw Error("Unknown request");
};
Object.assign(ClassSession.prototype,{
  async request(){throw Error("Unplanned request");},
  async identify(){return {account:"本机隔离样例",owner,canCreate:true,quota:{used:0,limit:1,remaining:1}};},
  async detail(workId){assert.equal(workId,draft.id);return draft;},
  async create(data){
    assert.equal(draft,undefined);
    draft={id:crypto.randomBytes(16).toString("hex"),review_status:"draft",visibility:"private",live:false,revision:1,draft:data};
    return draft;
  },
  async upload(workId,row){
    assert.equal(workId,draft.id);
    assert.equal(crypto.createHash("sha256").update(Buffer.from(row.base64,"base64")).digest("hex"),row.sha256);
    assert(!items.has(row.slot));items.add(row.slot);
    return {width:row.width,height:row.height,sha256:crypto.createHash("sha256").update("transcode"+row.sha256).digest("hex")};
  },
  async save(workId,fields){
    assert.equal(workId,draft.id);
    assert.equal(items.size,20);assert.equal(fields.license_accepted,false);
    draft.draft=fields;draft.revision++;
  }
});
