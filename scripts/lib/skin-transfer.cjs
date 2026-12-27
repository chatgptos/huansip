"use strict";
const fs=require("node:fs"),path=require("node:path"),{execFile}=require("node:child_process");
const {sha}=require("./media.cjs"), {python}=require("./runtime.cjs");
const {fail}=require("./store.cjs"), {describe,points}=require("./skin-specs.cjs");
const limit=31*1024*1024;
const format="huansip-local-skin", scope="local-preview";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
let interpreter;

function codec(body) {
  interpreter ||= python();
  return new Promise((resolve,reject)=>{
    const child=execFile(interpreter,["-I","-X","utf8",path.join(__dirname,"../skin-transfer.py")],
      {timeout:45000,windowsHide:true,maxBuffer:44*1024*1024},(err,text)=>{
        try{
          if(err)fail("皮肤包处理失败，请检查 Python 和素材大小",422);
          const result=JSON.parse(text);
          if(result.error)fail(result.error,422);
          resolve(result);
        }catch(e){reject(e);}
      });
    child.stdin.on("error",()=>{});
    child.stdin.end(JSON.stringify(body));
  });
}

// Pin the *actual* drawing set, not a pet's mutable name, machine path or account.
function sourceKey(wardrobe,p) {
  const spec=describe(p);
  const hashes=spec.slots.map(({base})=>{
    const choices=p.assets.filter(a=>a.slot===base);
    const asset=choices.find(a=>p.published?.assetIds?.includes(a.id))||choices.at(-1);
    if(!asset||!/^[0-9a-f]{64}$/.test(asset.sha256))fail("请先补齐原装形态，再交接皮肤",409);
    if(!p.id.startsWith("pack:")){
      const file=wardrobe.store.assetFile(p,asset);
      if(fs.statSync(file).size>32*1024*1024||sha(fs.readFileSync(file))!==asset.sha256)
        fail("本机原装素材已变化，请重新核对原作",409);
    }
    return [base,asset.sha256];
  });
  return sha(Buffer.from(JSON.stringify([spec.target,spec.levelMap,hashes])));
}

const shape=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).sort().join(",")===keys.split(" ").sort().join(",");
function verifyManifest(m,p,original) {
  const extra=m?.type==="fishing"&&Object.hasOwn(m,"anchors")?" anchors":"";
  if(!shape(m,"kind protocol scope target original id name author category type revision files"+extra)||
     m.protocol!==1||m.kind!==format||m.scope!==scope||typeof m.id!=="string"||!uuid.test(m.id)||
     !Number.isSafeInteger(m.revision)||m.revision<1||typeof m.type!=="string")
    fail("请选择原制造机导出的本机皮肤包",422);
  if(extra)m.anchors=points(m.anchors);
  const spec=describe(p,m.type);
  if(m.target!==spec.target||original!==m.original)fail("平台、原装形态或成长分级不匹配，请选择对应的原作品",409);
  if(!spec.types.some(t=>t.id===m.type)||!spec.categories.includes(m.category)||
     !Array.isArray(m.files)||m.files.length!==spec.slots.length)
    fail("当前平台不接受此皮肤规格",422);
  for(const [s,max] of [[m.name,32],[m.author,40]])
    if(typeof s!=="string"||!s||s.trim()!==s||s.length>max||/[\x00-\x1f]/.test(s))
      fail("皮肤署名或名称无效",422);
  for(const [i,a] of m.files.entries()){
    if(!shape(a,"path slot bytes sha256")||a.slot!==spec.slots[i].key||
       !["png","webp"].some(ext=>a.path==="images/"+a.slot+"."+ext)||
       !Number.isSafeInteger(a.bytes)||a.bytes<32||a.bytes>spec.maxBytes||
       typeof a.sha256!=="string"||!/^[0-9a-f]{64}$/.test(a.sha256))
      fail("皮肤位置或摘要不符合原作品规格",422);
  }
  return spec;
}
async function pack(wardrobe,input) {
  if(input.confirmLocal!==true)fail("请确认仅在有权使用的个人设备之间交接",403);
  const {projectId,id,revision}=input, p=wardrobe.source(projectId);
  const doc=wardrobe.read(),v=doc.variants.find(t=>t.projectId===projectId&&t.id===id);
  const r=v?.versions.find(row=>row.revision===revision);
  if(!r||r.rights!==scope)fail("请选择本机可试穿的皮肤版本",409);
  const original=sourceKey(wardrobe,p), pictures={};
  const files=describe(p,v.type).slots.map(({key})=>{
    const a=r.assets[key];
    if(!a)fail("请先补齐所有形态，再导出皮肤包",409);
    const raw=fs.readFileSync(wardrobe.file(a.file,doc));
    pictures[key]=raw.toString("base64");
    return {path:"images/"+key+path.extname(a.file),slot:key,sha256:a.sha256,bytes:a.bytes};
  });
  const manifest={kind:format,protocol:1,scope,original,target:v.target,id,revision,
    name:v.name,author:v.author,type:v.type,category:v.category,files,...(r.anchors?{anchors:r.anchors}:{})};
  verifyManifest(manifest,p,original);
  const result=await codec({action:"encode",manifest,pictures});
  return {version:1,filename:v.target+"-"+id+"-r"+revision+".skin.zip",...result};
}
async function receive(wardrobe,input,inspect) {
  const {projectId,archive}=input, p=wardrobe.source(projectId);
  if(typeof archive!=="string"||!archive||archive.length>4*Math.ceil(limit/3))fail("请选择 31 MiB 以内的原始皮肤包",413);
  const {manifest:m,pictures,digest}=await codec({action:"decode",archive});
  const spec=verifyManifest(m,p,sourceKey(wardrobe,p));
  if(!inspect&&(input.confirmDigest!==digest||!Number.isSafeInteger(input.revision)||input.revision<0))
    fail("请先预览并确认同一份皮肤包",409);
  const rows=m.files.map((a,i)=>({slot:a.slot,format:a.path.split(".").pop(),base64:pictures[i]}));
  const request={projectId,name:m.name,author:m.author,category:m.category,target:m.target,type:m.type,rights:scope,
    note:"本机皮肤包 · 来源 R"+m.revision,revision:input.revision??0,rows};
  const result=await wardrobe.save(request,{inspect,manifest:m,digest});
  if(!inspect)return result;
  return {version:1,digest,manifest:m,...result,
    preview:rows.map((r,i)=>({label:spec.slots[i].label,src:"data:image/"+r.format+";base64,"+r.base64}))};
}
async function transfer(wardrobe,action,input){
  if(wardrobe.transferring||wardrobe.checking)fail("请等待当前皮肤校验结束",423);
  wardrobe.transferring=true;
  try{
    return await (action==="pack"?pack(wardrobe,input):receive(wardrobe,input,action==="inspect"));
  }finally{wardrobe.transferring=false;}
}
function fileData(file) {
  if(typeof file!=="string"||!file.endsWith(".zip"))fail("请指定 --source 原始皮肤 ZIP");
  const st=fs.lstatSync(file);
  if(!st.isFile()||st.isSymbolicLink()||st.size>limit)fail("皮肤文件无效或超过 31 MiB");
  return fs.readFileSync(file).toString("base64");
}
module.exports={transfer,fileData};
