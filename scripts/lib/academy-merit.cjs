'use strict';
// Only the owner's My Academy submissions dialog can obtain a one-use ticket.
// No credentials, hashes of user files, or administrator controls in the browser.
const {randomUUID}=require('node:crypto');
const {request}=require('./academy-owner.cjs');
const rule='academy-delivery-v1';
const check=(ok,message)=>{if(!ok)throw Error(message);};
const validId=s=>typeof s==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s);
const actions=['delivery','revoke','appeal','resolve'];
const reasons=[['delivery'],['rights','evidence','duplicate'],['authorship','distinct','recheck'],['verified','duplicate','rights','insufficient']];
function summary(m){
  if(m?.protocol!==1 || m.rule!==rule || !Number.isSafeInteger(m.version) || m.version<0 ||
     !Array.isArray(m.events) || m.events.length!==m.revision)return;
  const expected={credited:1,revoked:2,appealing:3,restored:4,upheld:4};
  if(!Object.hasOwn(expected,m.status) || expected[m.status]!==m.revision || !validId(m.id) ||
     typeof m.proof!=='string' || !/^[0-9a-f]{12}$/.test(m.proof))return;
  const events=[];
  for(const [i,r] of m.events.entries()){
    const delta=[1,-1,0,m.status==='restored'?1:0][i];
    if(!r || !Number.isSafeInteger(r.at) || r.at<=0 || r.at>8640000000000000 ||
       !reasons[i].includes(r.reason) || delta!==r.delta ||
       (actions[i]==='resolve' && (r.reason==='verified')!==(m.status==='restored')))return;
    events.push({at:r.at,delta,reason:r.reason});
  }
  if(m.balance!==events.reduce((v,e)=>v+e.delta,0))return;
  return {rule,status:m.status,id:m.id,proof:m.proof,version:m.version,balance:m.balance,revision:m.revision,events};
}
function attach(s,items,source){
  if(s?.local!==null || !s.manageMerit)return items;
  const tickets=new Map();
  for(const [i,p] of items.entries()){
    const m=source[i]?.merit;
    if(!m)continue;
    const eligible=m.status==='eligible'&&m.protocol===1&&m.rule===rule&&p.state==='published'&&p.images===5&&p.videos===4&&
      p.petId&&validId(p.id)&&Number.isSafeInteger(p.revision)&&p.revision===m.version&&m.balance===0&&m.revision===0&&
      typeof m.seal==='string'&&/^[0-9a-f]{64}$/.test(m.seal);
    const display=eligible?{status:'eligible',rule,version:p.revision,balance:0,events:[]}:summary(m);
    if(!display){p.merit={status:'unknown'};continue;}
    if(eligible||display.status==='revoked'){
      const ticket=randomUUID();
      tickets.set(ticket,{work:p.id,op:eligible?'register':'appeal',expires:Date.now()+300000,
        revision:m.revision,id:display.id,seal:eligible?m.seal:null,version:m.version,proof:display.proof});
      display.ticket=ticket;
    }
    p.merit=display;
  }
  s.meritTickets=tickets;
  return items;
}
async function confirm(s,b){
  const r=s?.meritTickets?.get(b.ticket);
  check(s?.token&&s.local===null&&s.manageMerit&&r&&r.expires>Date.now()&&b.confirmed===true&&
    b.work===r.work&&b.action===r.op,'请在本人投稿列表刷新后单独确认贡献操作。');
  const body={rule,work:r.work,confirmed:true,revision:r.revision};
  if(r.op==='register')body.seal=r.seal;
  else{
    check(reasons[2].includes(b.reason),'请选择申诉原因。');
    body.id=r.id;body.reason=b.reason;
  }
  s.meritTickets.delete(b.ticket);
  let receipt;
  try{receipt=summary(await request('/api/pet-production/creator/merit-'+r.op,s.token,body));}
  catch(error){
    const http=/HTTP (401|403|404|409|429)\b/.exec(error.message)?.[1];
    throw Error(({401:'连接已失效，请重新连接本人账号。',403:'当前账号不能处理该笔贡献。',404:'当前记录或贡献功能不可用。',
      409:'相同作品已登记或版本发生变化，请刷新后核对。',429:'操作频繁或队列已满，请稍后刷新。'})[http]||
      '贡献回执待确认，请刷新本人投稿，避免重复操作。');
  }
  check(receipt && receipt.version===r.version && receipt.revision===r.revision+1 &&
    (r.op==='register'?receipt.status==='credited':receipt.id===r.id && receipt.proof===r.proof && receipt.status==='appealing'),
    '贡献结果已更新，请刷新本人投稿核对流水。');
  return receipt;
}
module.exports={attach,confirm,rule};
