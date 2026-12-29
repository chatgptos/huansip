// Loaded exclusively by agent-desk-browser.cjs in a throwaway process.
// Exercise the shipped adapters. Prevent all access to external networks.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
assert.equal(process.env.S5_RECEIPT_TEST,"isolated");
const {ClassSession}=require(path.resolve("scripts/lib/class-session.cjs"));
const fixture=()=>JSON.parse(fs.readFileSync(path.join(process.argv[process.argv.indexOf("--workspace")+1],"projects","s5-bamboo","project.json")));
const owner=crypto.randomBytes(32).toString("hex"),id=crypto.randomUUID(),items=new Set();
const response=data=>Response.json({code:0,data});
let draft;
global.fetch=async (url,opts)=>{
  const u=new URL(url);
  assert.equal(u.origin,"https://ai.guogunag.com");
  const r=u.pathname.replace(/^\/api\/(pet-production\/)?/,"");
  if(r==="capabilities")return response({scopedAgentGrant:true,uploadQueue:"mysql",maxFileBytes:33554432,academyCreators:1});
  if(r==="health")return response({registrationLegal:{termsPath:"/terms.html",privacyPath:"/privacy.html",termsVersion:"v1",privacyVersion:"v1"}});
  if(r==="auth/login")return response({token:owner});
  assert.equal(opts.headers.Authorization,"Bearer "+owner);
  if(r==="auth/logout")return response({});
  const p=fixture(),row={id,name:p.name,revision:4,images:5,videos:4,state:"approved",outfits:[]};
  if(r==="creator/projects")return response({items:[row]});
  if(r==="owner/detail"){
    assert.equal(JSON.parse(opts.body).id,id);
    return response({...row,assets:Object.fromEntries(p.assets.map(a=>[a.slot,{sha256:a.sha256,bytes:a.bytes}]))});
  }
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
