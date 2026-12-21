const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash,randomBytes}=require('node:crypto');
const {client,probe,terms,submit}=require('../scripts/academy-agent.cjs');
test('legacy auto-submit cannot contact the platform',async t=>{
 t.mock.method(global,'fetch',()=>assert.fail('no request allowed'));
 await assert.rejects(()=>submit({draftOnly:false}),/本人另行确认/);
 assert.equal(global.fetch.mock.callCount(),0);
});
const old='https://hsschool.bjcwyuan.com',site='https://ai.guogunag.com';
const token='hsxy_pa_'+randomBytes(32).toString('base64url');
const fixture=()=>({code:0,data:{version:'0.3.0-candidate',scopedAgentGrant:true,maxFileBytes:33554432,uploadQueue:'mysql'}});
test('legacy 301 is diagnosed without credentials or following Location',async t=>{
 let n=0;
 t.mock.method(global,'fetch',async (url,o)=>{
  n++;assert.equal(url,old+'/api/pet-production/capabilities');
  assert.equal(o.method,'GET');assert.equal(o.redirect,'manual');
  assert(!new Headers(o.headers).has('authorization'));
  return new Response(null,{status:301,headers:{location:site+'/api/pet-production/capabilities'}});
 });
 await assert.rejects(client({origin:old,token}).call('agent/create',{}),/301.*ai\.guogunag\.com/);
 assert.equal(n,1);
});
test('missing API never posts credentials or retries with a different verb',async t=>{
 const replies=[Response.json({code:405},{status:405}),new Response('<html>SPA</html>'),Response.json({code:0,data:{}})];
 t.mock.method(global,'fetch',async(url,o)=>{
  assert.equal(o.method,'GET');assert(!new Headers(o.headers).has('authorization'));return replies.shift();
 });
 const api=client({origin:site,token});
 await assert.rejects(api.ready(),/405/);
 await assert.rejects(api.call('agent/status',{}),/能力/);
 await assert.rejects(api.ready(),/授权/);
 assert.equal(replies.length,0);
 await assert.rejects(probe(site+'/api'),/根地址/);
});
test('capabilities once, same-origin agent calls and reviewed policy digest',async t=>{
 let n=0;
 const policy={id:'pet-production-submission',version:'v1',paragraphs:['author terms']};
 const sha256=createHash('sha256').update(JSON.stringify(policy)).digest('hex');
 t.mock.method(global,'fetch',async(url,o)=>{
  const u=new URL(url);
  assert.equal(u.origin,site);
  if(o.method==='GET'){
   assert(!new Headers(o.headers).has('authorization'));
   if(u.pathname.endsWith('/agreement'))return Response.json({code:0,data:{...policy,sha256}});
   n++;return Response.json(fixture());
  }
  assert.equal(o.method,'POST');assert.equal(o.redirect,'error');
  assert.equal(o.headers.Authorization,'PetAgent '+token);
  return Response.json({code:0,data:{id:'local-only'}});
 });
 const api=client({origin:site,token});
 await Promise.all([api.call('agent/status',{}),api.call('agent/status',{})]);
 assert.equal(n,1);
 assert.equal((await terms(site)).sha256,sha256);
 policy.version='v2';
 await assert.rejects(terms(site),/摘要/);
});
