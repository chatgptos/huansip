"use strict";
const fs=require("node:fs"), path=require("node:path"), crypto=require("node:crypto");
const {execFile}=require("node:child_process"), {python}=require("./runtime.cjs");
const {fail}=require("./store.cjs"), {sha}=require("./media.cjs");
const {describe,points,reference}=require("./skin-specs.cjs");
const uid=()=>crypto.randomUUID(), now=()=>new Date().toISOString();
const required=(v,n,label)=>{
  if(typeof v!=="string" || !v.trim() || v.trim().length>n || /[\u0000-\u001f]/.test(v))
    fail("请填写"+label+"，最多 "+n+" 个字符");
  return v.trim();
};
let decoder;
async function checkImages(files,spec) {
  decoder ||= python();
  const result=await new Promise((resolve,reject)=>{
    const child=execFile(decoder,["-I","-X","utf8",path.join(__dirname,"../skin-check.py")],
      {windowsHide:true,maxBuffer:128*1024,timeout:45000},(e,text)=>{
        if(e) return reject(Error("皮肤检查未完成，请核对 Python 和 Pillow"));
        try { resolve(JSON.parse(text)); } catch { reject(Error("无法读取图片校验结果")); }
      });
    child.stdin.on("error",()=>{});
    child.stdin.end(JSON.stringify({files,min:spec.min,max:spec.max,classroom:spec.target==="classroom",fishing:spec.mode==="fishing"}));
  });
  return result;
}
function folder(p) {
  if(!fs.existsSync(p))fs.mkdirSync(p,{mode:0o700});
  const st=fs.lstatSync(p);
  if(!st.isDirectory()||st.isSymbolicLink())fail("皮肤目录无效",403);
}
const regular=file=>{
  const st=fs.lstatSync(file);
  if(!st.isFile()||st.isSymbolicLink()) fail("皮肤文件无效",403);
};
const fingerprint=data=>sha(Buffer.from(JSON.stringify(data)));
const last=v=>v.versions.at(-1);
function snapshot(v,rev) {
  const row=v?.versions.find(x=>x.revision===rev);
  if(!row)fail("未找到指定皮肤版本",404);
  return row;
}
function hasMissing(v,rev) {
  return v.slots.some(k=>!rev.assets[k]);
}
class Wardrobe {
  constructor(store) {
    this.store=store;
    this.root=path.join(store.home,"skins-v1");
    this.catalog=path.join(this.root,"registry.json");
    this.media=path.join(this.root,"images");
    this.packs=new Map();
  }
  // A validated preview grants a local, digest-bound view. No scan or copy of Class files.
  remember(pack) {
    const id="pack:"+pack.digest;
    const project={id,target:"classroom",name:pack.fields.name,assets:pack.rows.map(({slot,sha256})=>({slot,sha256}))};
    this.packs.set(id,project);
    if(this.packs.size>12)this.packs.delete(this.packs.keys().next().value);
  }
  source(id) {
    if(typeof id!=="string")fail("请选择一只本机宠物");
    const p=id.startsWith("pack:")?this.packs.get(id):this.store.read(id);
    if(!p||p.id!==id)fail("请回发布中心重新预览此份 Class 作品",409);
    return p;
  }
  read() {
    if(!fs.existsSync(this.root))return {version:1,variants:[],selected:{},uses:[],requests:[]};
    folder(this.root);
    if(!fs.existsSync(this.catalog))return {version:1,variants:[],selected:{},uses:[],requests:[]};
    regular(this.catalog);
    const doc=JSON.parse(fs.readFileSync(this.catalog,"utf8"));
    if(doc.version!==1||!Array.isArray(doc.variants))fail("皮肤档案版本不匹配，已保留旧文件",409);
    return doc;
  }
  write(doc) {
    folder(this.root);
    const tmp=this.catalog+"."+uid()+".part";
    fs.writeFileSync(tmp,JSON.stringify(doc)+"\n",{flag:"wx",mode:0o600,flush:true});
    fs.renameSync(tmp,this.catalog);
  }
  list({projectId}) {
    const p=this.source(projectId),spec=describe(p),doc=this.read();
    const variants=doc.variants.filter(v=>v.projectId===projectId);
    const others=doc.variants.filter(v=>v.type!=="fishing"&&v.target!==spec.target&&
      !doc.variants.some(t=>t.id===v.id && t.target===spec.target));
    return {version:1,spec,variants,selected:Object.hasOwn(doc.selected,projectId)?doc.selected[projectId]:null,
      uses:doc.uses.filter(r=>r.projectId===projectId).slice(-10).reverse(),
      requests:doc.requests.filter(r=>r.projectId===projectId),
      linkable:others.map(({id,name,author,pet,category})=>({id,name,author,pet,category}))};
  }
  file(name,doc=this.read()) {
    if(!/^[0-9a-f]{64}\.(png|webp)$/.test(name))fail("皮肤资源无效",400);
    if(!doc.variants.some(v=>v.versions.some(r=>Object.values(r.assets).some(a=>a.file===name))))
      fail("未找到这份皮肤素材",404);
    folder(this.media);
    const f=path.join(this.media,name);
    if(!fs.existsSync(f))fail("皮肤素材缺失，请从本机原图补齐",404);
    regular(f);
    if(sha(fs.readFileSync(f))!==name.split(".")[0])fail("皮肤文件摘要不符",409);
    return f;
  }
  async save(body,transfer=null) {
    if(this.checking)fail("正在校验另一套皮肤，请稍后重试",423);
    const {projectId,rows,revision,type}=body, p=this.source(projectId), spec=describe(p,type);
    if(body.target!==spec.target||!spec.types.some(t=>t.id===type))fail("皮肤规格与原作平台不符");
    if(!Number.isSafeInteger(revision)||revision<0)fail("请先读取本机版本");
    if(!Array.isArray(rows)||!rows.length||rows.length>spec.slots.length)fail("请选择本次补充的图片");
    if(body.rights!=="local-preview")fail("仅支持本机预览，请核对素材使用范围");
    const note=required(body.note,180,"来源说明"), seen=new Set();
    const prepared=rows.map(row=>{
      const slot=spec.slots.find(s=>s.key===row?.slot);
      if(!slot||seen.has(slot.key))fail("图片位置重复或与平台不符");
      seen.add(slot.key);
      if(!["webp","png"].includes(row.format)||typeof row.base64!=="string"||
        row.base64.length>4*Math.ceil(spec.maxBytes/3))fail(slot.label+" 的格式或大小不符合要求");
      const bytes=Buffer.from(row.base64,"base64");
      if(bytes.length<32||bytes.length>spec.maxBytes||bytes.toString("base64")!==row.base64)
        fail(slot.label+" 的图片数据不完整");
      const digest=sha(bytes);
      if(p.assets.some(a=>a.sha256===digest))fail(slot.label+" 与原作品已有素材相同，请使用新造型");
      return {slot,bytes,digest,name:digest+"."+row.format};
    });
    const anchors=transfer?.manifest.anchors;
    const batchKey=fingerprint([projectId,type,revision,note,prepared.map(r=>[r.slot.key,r.digest]).sort(),...(anchors?[anchors]:[])]);
    this.checking=true;
    let tmp;
    try {
      folder(this.root);
      tmp=fs.mkdtempSync(path.join(this.root,"incoming-"));
      const files=prepared.map((r,i)=>{
        const file=path.join(tmp,i+"."+r.name);
        fs.writeFileSync(file,r.bytes,{flag:"wx",mode:0o600});
        return file;
      });
      const checked=await checkImages(files,spec);
      if(checked.error)fail(prepared[checked.index].slot.label+" · "+checked.error);
      return this.store.lock(()=>{
        const doc=this.read(), fresh=this.source(projectId);
        if(fresh.revision!==p.revision || (fresh.target||"academy")!==spec.target)fail("原作刚刚有变化，请刷新再保存",409);
        const mine=doc.variants.filter(v=>v.projectId===projectId);
        let v=mine.find(v=>v.id===body.id);
        if(transfer){
          // Only the verified ZIP reader can supply an imported ID. Never modify another platform or default.
          const {inspect,manifest:m,digest}=transfer;
          const other=doc.variants.find(t=>t.id===m.id&&t.projectId!==projectId);
          v=mine.find(t=>t.id===m.id);
          if((other&&!v)||(!v&&mine.some(t=>t.name===m.name)))
            fail("本机已有同名皮肤或其他作品占用该档案，请核对原作品",409);
          if(v&&["name","author","category","type","target"].some(k=>v[k]!==m[k]))
            fail("皮肤身份与已有档案冲突，未修改本机版本",409);
          if(new Set(checked.rows.map(a=>a.pixels)).size!==prepared.length)
            fail("不同阶段不能重复使用同一幅画面",409);
          const old=v?.versions.find(r=>prepared.every(row=>r.assets[row.slot.key]?.sha256===row.digest)&&
            JSON.stringify(r.anchors)===JSON.stringify(anchors));
          const current=v?.versions.length||0;
          if(inspect)return {revision:current,existing:old?.revision||null};
          if(old)return {version:1,id:v.id,revision:old.revision,reused:true,missing:[]};
          if(revision!==current)fail("预览后已有新版本，请重新核对",409);
          if(v?.versions.some(r=>r.imported?.revision>=m.revision&&r.imported.digest!==digest))
            fail("来源版本已接收或已过期，请从原设备导出更新版本",409);
        }
        if(body.id&&!v)fail("皮肤与当前作品不匹配",404);
        if(!v){
          if(revision!==0)fail("版本已改变，请刷新后再保存",409);
          const sibling=doc.variants.find(v=>v.id===body.linkId);
          if(body.linkId && (type==="fishing"||sibling?.type==="fishing"))fail("钓鱼动作不能绑定为成长装扮",409);
          const attached=body.linkId && mine.find(x=>x.id===body.linkId);
          if(attached && last(attached).batchKey===batchKey)
            return {version:1,id:attached.id,revision:last(attached).revision,reused:true};
          if(body.linkId && (!sibling||sibling.target===spec.target||
              doc.variants.some(t=>t.target===spec.target&&t.id===body.linkId)))
            fail("该皮肤已经关联，或不适用于当前站点",409);
          const name=sibling?.name||required(body.name,32,"皮肤名"),
            author=sibling?.author||required(body.author,40,"创作者"),
            category=sibling?.category||body.category;
          if(!spec.categories.includes(category))fail("请选择皮肤分类");
          const existing=mine.find(x=>x.name===name);
          if(existing){
            if(!body.linkId && last(existing).batchKey===batchKey && existing.author===author && existing.category===category)
              return {version:1,id:existing.id,revision:last(existing).revision,reused:true};
            fail("此宠物已有同名皮肤，请选择已有皮肤补图",409);
          }
          v={id:transfer?.manifest.id||sibling?.id||uid(),name,author,category,projectId,pet:p.name,target:spec.target,
            type,format:spec.version,slots:spec.slots.map(s=>s.key),versions:[]};
          doc.variants.push(v);
        }
        if(v.type!==type||body.linkId&&v.id!==body.linkId)fail("不能更改皮肤原有的规格",409);
        const prev=last(v);
        if(prev?.batchKey===batchKey)return {version:1,id:v.id,revision:prev.revision,reused:true};
        if(v.versions.length!==revision)fail("其他窗口已保存新版本，请刷新后再补制",409);
        const assets={...prev?.assets};
        prepared.forEach((r,i)=>{
          assets[r.slot.key]={file:r.name,sha256:r.digest,bytes:r.bytes.length,...checked.rows[i]};
        });
        const rowsNow=Object.values(assets);
        if(new Set(rowsNow.map(r=>r.pixels)).size!==rowsNow.length)fail("不同阶段不能重复使用同一幅画面",409);
        const sameImages=prev&&prepared.every(r=>prev.assets[r.slot.key]?.sha256===r.digest);
        const keepPoints=transfer?anchors:(sameImages?prev.anchors:undefined);
        const unchanged=sameImages&&prev.note===note&&JSON.stringify(prev.anchors)===JSON.stringify(keepPoints);
        folder(this.media);
        for(const [i,r] of prepared.entries()){
          const dest=path.join(this.media,r.name);
          if(fs.existsSync(dest)){
            regular(dest);
            if(sha(fs.readFileSync(dest))!==r.digest)fail("已有素材摘要异常，保留原文件",409);
          }else fs.renameSync(files[i],dest);
        }
        if(!unchanged){
          v.versions.push({revision:revision+1,at:now(),note,rights:"local-preview",batchKey,assets,...(keepPoints?{anchors:keepPoints}:{}),
            ...(transfer?{imported:{digest:transfer.digest,revision:transfer.manifest.revision}}:{})});
          this.write(doc);
        }
        return {version:1,id:v.id,revision:last(v).revision,reused:!!unchanged,
          missing:v.slots.filter(key=>!assets[key])};
      });
    }finally{
      this.checking=false;
      if(tmp&&path.dirname(tmp)===this.root&&path.basename(tmp).startsWith("incoming-"))
        fs.rmSync(tmp,{force:true,recursive:true});
    }
  }

  update(action,input) {
    const {projectId,id,revision}=input;
    return this.store.lock(()=>{
      const p=this.source(projectId),doc=this.read();
      const v=doc.variants.find(s=>s.projectId===projectId&&s.id===id);
      if(action==="calibrate"||action==="reference"){
        const row=snapshot(v,revision);
        if(p.target!=="classroom"||v.type!=="fishing"||hasMissing(v,row))
          fail("请先选中一套完整的 Class 钓鱼六姿态",409);
        for(const key of v.slots)this.file(row.assets[key].file,doc);
        let anchors;
        try{anchors=action==="reference"?reference(input.catalog,row.assets):points(input.anchors);}
        catch(err){fail(err.message,422);}
        if(action==="reference")return {version:1,anchors};
        const batchKey=fingerprint([id,"anchors",revision,anchors]);
        if(last(v).batchKey===batchKey)return {version:1,id,revision:last(v).revision,reused:true};
        if(row!==last(v))fail("其他窗口已保存，请刷新后重新定位",409);
        if(JSON.stringify(row.anchors)===JSON.stringify(anchors))return {version:1,id,revision,reused:true};
        const next={revision:revision+1,at:now(),note:row.note,rights:"local-preview",batchKey,assets:row.assets,anchors};
        v.versions.push(next);
        this.write(doc);
        return {version:1,id,revision:next.revision,reused:false};
      }
      if(action==="wear"){
        const chosen=id===null?null:snapshot(v,revision);
        if(v?.type==="fishing")fail("钓鱼动作不能设为成长默认试穿",409);
        if(chosen&&hasMissing(v,chosen))fail("请补齐该版本全部形态后再设为默认试穿",409);
        if(chosen){
          for(const asset of Object.values(chosen.assets))this.file(asset.file,doc);
        }
        const value=chosen?{id,revision}:null;
        if(JSON.stringify(doc.selected[projectId]||null)===JSON.stringify(value))
          return {version:1,reused:true};
        doc.selected[projectId]=value;
        doc.uses.push({projectId,id,revision:chosen?.revision||null,at:now(),scope:"local-preview"});
        this.write(doc);
        return {version:1,selected:value};
      }
      if(action==="reserve"){
        const version=snapshot(v,revision);
        if(version!==last(v))fail("请从最新版本预约补制",409);
        const detail=required(input.detail,180,"需求"),due=required(input.due,10,"计划日期");
        if(!/^\d{4}-\d{2}-\d{2}$/.test(due)||isNaN(Date.parse(due))||
          new Date(due).toISOString().slice(0,10)!==due)fail("计划日期无效");
        const existing=doc.requests.find(q=>q.projectId===projectId&&q.skinId===id&&
          ["open","claimed"].includes(q.status));
        if(existing){
          if(existing.revision===revision&&existing.detail===detail&&existing.due===due)
            return {version:1,request:existing,reused:true};
          fail("这套皮肤已有待办，请先完成或取消",409);
        }
        const row={id:uid(),projectId,pet:p.name,skinId:id,revision,author:v.author,rights:version.rights,
          detail,due,status:"open",at:now(),missing:v.slots.filter(k=>!version.assets[k])};
        doc.requests.push(row);
        this.write(doc);
        return {version:1,request:row};
      }
      const q=doc.requests.find(q=>q.id===input.requestId&&q.projectId===projectId);
      if(!q)fail("补制任务不存在",404);
      if(action==="claim"){
        if(q.status!=="open")fail("该任务已被认领或已结束",409);
        q.worker=required(input.worker,40,"本机认领人");
        q.status="claimed";
      }else if(action==="cancel"&&["claimed","open"].includes(q.status)){
        q.status="cancelled";
      }else if(action==="finish"&&q.status==="claimed"){
        const next=last(doc.variants.find(s=>s.projectId===projectId&&s.id===q.skinId));
        if(next.revision<=q.revision||q.missing.some(key=>!next.assets[key]))
          fail("请先保存新版本并补齐预约时缺少的图片",409);
        q.result=next.revision;
        q.status="done";
      }else fail("该操作与任务状态不符",409);
      q.updatedAt=now();
      this.write(doc);
      return {version:1,request:q};
    });
  }
  dispatch(action,input) {
    if(!input||typeof input!=="object"||Array.isArray(input))fail("皮肤参数无效",400);
    if(action==="list")return this.list(input);
    if(["pack","inspect","receive"].includes(action))
      return require("./skin-transfer.cjs").transfer(this,action,input);
    if(action==="save")return this.save(input);
    if(["wear","reserve","claim","cancel","finish","reference","calibrate"].includes(action))return this.update(action,input);
    fail("未开放此项皮肤操作",404);
  }
}

function cliRows(files) {
  if(!Array.isArray(files)||files.length>10)fail("请提供至多十份皮肤原图");
  return files.map(({slot,file})=>{
    if(typeof file!=="string"||!/\.(?:png|webp)$/i.test(file))fail("只接受本机 PNG 或 WebP");
    regular(file);
    if(fs.statSync(file).size>6*1024*1024)fail("图片大于 6 MiB");
    return {slot,format:path.extname(file).slice(1).toLowerCase(),base64:fs.readFileSync(file).toString("base64")};
  });
}
module.exports={Wardrobe,cliRows};
