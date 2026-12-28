"use strict";
const fs=require("node:fs"),path=require("node:path");
const {sha}=require("./class-source.cjs");
const {runDraft,saveJSON}=require("./publish-task.cjs");
const isId=s=>typeof s==="string"&&/^[a-f0-9]{32}$/.test(s);
const hex=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const themes=new Set(["astronaut","baby","bee","suit","wizard"]);
const delta=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
const digest=items=>sha(JSON.stringify(items));
const base="/developer/community/projects/";
const licence="community-gift-v1";
function required(ok,msg){if(!ok)throw Error(msg);}
function localSet(wardrobe,b){
  const {variants}=wardrobe.list(b);
  const v=variants.find(it=>it.id===b.id),r=v?.versions.find(it=>it.revision===b.revision);
  required(r&&v.target==="classroom"&&themes.has(v.type),"请选择可投稿的 Class 成长装扮");
  required(!v.versions.some(x=>x.revision<=r.revision&&x.imported),"交接包限本机预览，请使用本人原始作品");
  const rows=Array.from({length:10},(_,i)=>{
    const slot="academy-"+(i+1),a=r.assets[slot];
    required(a&&hex(a.sha256)&&a.file.split(".")[0]===a.sha256&&a.bytes<=524288,"请先补齐十级图片");
    return {...a,slot,i};
  });
  const hashes=rows.map(row=>row.sha256);
  required(new Set(hashes).size===10,"各等级需使用独立图片");
  const name=wardrobe.source(b.projectId).name;
  return {rows,hashes,name,key:v.type,digest:digest([b.projectId,b.id,b.revision,v.type,hashes])};
}
// The contact is an existing Class first-party session. No cookie or login
// directory is copied. No endpoint creates a new pet or publishes a work.
class ClassOutfits {
  constructor(wardrobe,drafts){this.wardrobe=wardrobe;this.drafts=drafts;}
  async account(){
    const a=await this.drafts.authorInfo(true,{outfits:true});
    const pin=a.outfits;
    required(pin&&isId(pin.publisher_id)&&Number.isSafeInteger(pin.publisher_revision),
      "Class 尚未为当前账号开放单套投稿。原作品和本机皮肤已保留");
    return a;
  }
  view(l,p,a){
    required(isId(p?.id)&&p.name===l.name&&Number.isSafeInteger(p.revision)&&p.draft,
      "原作品编号或名称不一致，已停止");
    const d=p.draft,patch=d.outfit_patch,edition=d.outfit_editions?.[l.key];
    const saved=d.outfits?.[l.key]||{};
    const count=Object.keys(saved).length;
    const original=patch?.base||d.version_id;
    let state="blocked",message="原作未上架或正有其他修订，请先处理原稿";
    if(p.visibility==="published"&&isId(original)){
      if(patch?.key===l.key&&!delta(patch.digests,l.hashes)){
        if(["draft","pending","rejected"].includes(p.review_status))state=p.review_status;
      }else if(p.review_status==="published"&&!patch){
        if(edition&&!delta(edition.digests,l.hashes)&&count===10)state=p.live?"published":"delivery";
        else if(count)message="同一主题已有装扮，不能覆盖已有版本";
        else if(p.live)state="new";
      }
    }
    for(const [level,hash] of Object.entries(saved))
      required(/^([1-9]|10)$/.test(level)&&hex(hash),"Class 回读的图片记录无效");
    const delivered=["published","delivery"].includes(state);
    const submission=delivered?edition.submission_id:["pending","rejected"].includes(state)?p.submission_id:null;
    if(state==="pending"||delivered)
      required(count===10&&isId(submission),"投稿回执不完整，请核对 Class 原作");
    const seal=digest([a.owner,a.outfits,l.digest,p.id,p.revision,original,state,saved]);
    return {project:p.id,version:original,state,count,seal,name:p.name,source:patch?.source||"",
      reason:state==="blocked"?message:state==="rejected"?p.review_note||"":"",submission};
  }
  // Read the account's existing inbox only on request. The row binding expires
  // when the account, publisher, project or request changes. No local user copy.
  async wishes(b,account) {
    const a=account||await this.account(), page=b.page??1, filter=b.filter??"active";
    required(a.creatorRequests===true,"当前 Class 还未开放心愿接续。已有投稿和本机制作可继续使用");
    required(Number.isSafeInteger(page)&&page>=1&&page<=10000&&["active","reviewing","all"].includes(filter),"请重新选择进度和页码");
    const result=await this.drafts.api.request("/developer/community/wishes?scope=author&page="+page+"&filter="+filter);
    required(this.drafts.owner===a.owner&&result?.page===page&&Array.isArray(result.items)&&
      result.items.length<=10&&typeof result.more==="boolean","请重新连接 Class 并读取心愿");
    const items=result.items.map(row=>{
      const key=row?.outfit_key;
      required(isId(row?.id)&&isId(row.project_id)&&themes.has(key)&&Number.isSafeInteger(row.revision)&&
        [row.name,row.theme,row.label,row.state,row.purpose].every(t=>typeof t==="string"&&t.length<=96),"Class 心愿信息不完整");
      const base=row.booking?.base||null;
      if(row.booking)required(isId(base),"原作预约版本无效");
      const link=row.state==="making"&&row.visible===true ? {page,filter,project:row.project_id,
        pin:digest([a.owner,a.outfits,row.project_id,row.id,row.revision,key,base,row.state,row.name])}:null;
      return {name:row.name,theme:row.theme,purpose:row.purpose,state:row.state,label:row.label,key,
        suffix:row.project_id.slice(-8),base,link,
        deadline:row.state==="reserved"&&Number.isSafeInteger(row.booking?.start_by)?row.booking.start_by:null,
        credit:typeof row.booking?.credit?.label==="string"?row.booking.credit.label.slice(0,48):""};
    });
    return {page,more:result.more&&page<10000,items,account:a.account};
  }
  async linked(b,a,name,key) {
    const link=b.link;
    required(isId(link?.project)&&hex(link.pin),"请从收到的心愿重新选择");
    const fresh=await this.wishes(link,a);
    const wish=fresh.items.find(w=>w.link&&w.link.pin===link.pin&&w.link.project===link.project);
    required(wish&&wish.name===name&&(!key||wish.key===key),"账号、心愿进度或原作已变动，请刷新心愿后重新选择。本机作品已保留");
    const p=await this.drafts.api.detail(wish.link.project);
    const version=p?.draft?.outfit_patch?.base||p?.draft?.version_id;
    required(this.drafts.owner===a.owner&&p?.name===name&&p.id===wish.link.project&&p.visibility==="published"&&
      isId(version)&&(!wish.base||wish.base===version),"原作版本不一致，请回 Class 核对关联");
    return {wish,p};
  }
  async pick(b) {
    const src=this.wardrobe.source(b.projectId);
    required(src.target==="classroom","请选择本机 Class 原作");
    const a=await this.account();
    const {wish,p}=await this.linked(b,a,src.name);
    const patch=p.draft.outfit_patch;
    required(patch ? patch.key===wish.key&&["draft","rejected"].includes(p.review_status)
      : p.live&&p.review_status==="published"&&!Object.keys(p.draft.outfits?.[wish.key]||{}).length,
      "原作有其他修订或该主题已在架，请先核对 Class 作品");
    return {wish,account:a.account};
  }
  async list(b){
    const l=localSet(this.wardrobe,b),a=await this.account(),items=[];
    const page=b.page??1;
    required(Number.isInteger(page)&&page>0&&page<=10000,"页码无效");
    if(b.link){
      const {p,wish}=await this.linked(b,a,l.name,l.key);
      return {items:[this.view(l,p,a)],account:a.account,page:1,pages:1,name:l.name,wish};
    }
    const result=await this.drafts.api.listForInsights(page);
    required(Array.isArray(result.items)&&result.items.length<=100,"请重新读取本人作品");
    for(const p of result.items)if(p.name===l.name&&p.has_public_version)items.push(this.view(l,p,a));
    return {items,account:a.account,page,pages:result.pages||1,name:l.name};
  }
  async dispatch(action,b){
    if(action==="outfitprogress")return {count:this.current?.seal===b.seal?this.current.count:null};
    if(action==="outfitwishes"||action==="outfitpick"){
      required(!this.drafts.batch.running&&!this.drafts.batch.pending,"请先等待当前批量任务结束");
      return action==="outfitwishes"?this.wishes(b):this.pick(b);
    }
    if(action==="outfitlist")return this.list(b);
    const drafts=this.drafts;
    required(!drafts.batch.running&&!drafts.batch.pending,"请先暂停批量上传");
    const unlock=drafts.lock();
    try{
      const l=localSet(this.wardrobe,b),a=await this.account();
      required(isId(b.project)&&hex(b.seal),"请先选择本人已上架的原作");
      const api=drafts.api,get=()=>api.detail(b.project);
      const p=b.link?(await this.linked(b,a,l.name,l.key)).p:await get(),v=this.view(l,p,a);
      required(v.project===b.project&&v.seal===b.seal,"作品、登录或授权有变动，请刷新后核对");
      const post=(op,data)=>api.request(base+b.project+"/"+op,"POST",{...a.outfits,outfit_key:l.key,base_version:v.version,...data});
      const read=async()=>{
        const fresh=await get();
        required(fresh.id===p.id&&drafts.owner===a.owner,"请核对 Class 原作与账号");
        return this.view(l,fresh,a);
      };
      if(action==="outfitdiscard"){
        required(["draft","rejected"].includes(v.state)&&b.discard===true,"仅可撤回本人未送审或已退回的装扮草稿");
        await post("outfit",{revision:p.revision,action:"discard"});
        const result=await read();
        required(result.state==="new","请重新核对原作状态");
        return result;
      }
      if(action==="outfitsubmit"){
        required(v.state==="draft"&&v.count===10&&b.adult===true&&b.licence===true,
          "请核对十级图片，并由本人确认成年及免费教学许可");
        const submitted=await post("submit",{revision:p.revision,license_version:licence,adult:true,license_accepted:true});
        const check=await read();
        required(submitted.id===b.project&&isId(submitted.submission_id)&&submitted.submission_id===check.submission&&
          ["pending","published","delivery"].includes(check.state),"无法确认送审回执，请回读原作，勿重复提交");
        return check;
      }
      required(action==="outfitdraft"&&["new","draft"].includes(v.state)&&b.authorized===true,"请本人先核对原作和本套装扮的权利");
      const source=typeof b.source==="string"?b.source.trim():"";
      required(source.length>=5&&source.length<=500&&(v.state==="new"||source===v.source),"请按实际创作或授权情况填写 5 至 500 字来源");
      const files=l.rows.map(row=>{
        const bytes=fs.readFileSync(this.wardrobe.file(row.file));
        required(bytes.length===row.bytes&&sha(bytes)===row.sha256,"图片已变化，请重新校验");
        return bytes;
      });
      const taskId=digest([a.owner,l.digest,p.id,l.key,v.version]);
      const dir=path.join(drafts.dir,"outfits");
      fs.mkdirSync(dir,{recursive:true});
      required(!fs.lstatSync(dir).isSymbolicLink(),"本机回执目录异常");
      const file=path.join(dir,taskId+".json");
      const record={projectId:p.id};
      // Rebuild the checkpoint from the server, including a final write whose
      // response was lost. A discarded draft must not reuse the old local slots.
      let row=p,remote,verified;
      const check=next=>{
        const check=this.view(l,next,a);
        required(check.project===p.id&&check.version===v.version&&check.state==="draft"&&check.source===source,
          "未确认原作下的私人装扮草稿，请刷新");
        return check;
      };
      const adapter={
        open:async()=>{
          if(v.state==="new")row=await post("outfit",{revision:p.revision,action:"start",import_digests:l.hashes,source_note:source});
          check(row);
          remote=row.draft.outfits[l.key];
          return {};
        },
        confirmedHash:r=>remote[r.i+1],
        put:async r=>{
          const got=await post("assets",{revision:row.revision,import_slot:r.i,image_base64:files[r.i].toString("base64")});
          required(got.id===p.id&&got.revision===row.revision+1&&got.import_slot===r.i&&hex(got.sha256)&&
            got.width===r.width&&got.height===r.height&&!Object.values(remote).includes(got.sha256),
            "图片回执不符，已暂停。请刷新原稿");
          row.revision=got.revision;
          remote[r.i+1]=got.sha256;
        },
        verify:async()=>{
          const after=await get();
          verified=check(after);
          required(verified.count===10&&l.rows.every(r=>remote[r.i+1]===after.draft.outfits[l.key][r.i+1]),
            "十级回读未完成，请从原稿继续");
          return {id:p.id,state:"draft"};
        },
      };
      await runDraft({record,platform:"classroom",taskId,digest:l.digest,rows:l.rows,adapter,persist:()=>{
        this.current={seal:b.seal,count:Object.keys(record.transfer.confirmed).length};
        saveJSON(file,record);
      }});
      return verified;
    }finally{this.current=null;unlock();}
  }
}
module.exports={ClassOutfits};
