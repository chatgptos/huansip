const fs = require("node:fs");
const path = require("node:path");
const {randomUUID} = require("node:crypto");
const {sha} = require("./class-source.cjs");
const checksum = rows => sha(JSON.stringify(rows.map(({id,digest,fields}) => [id,digest,fields])));
const working = new Set(["checking","uploading"]);
const idOK = id => /^[a-f0-9]{24}$/.test(id);

class ClassBatch {
  constructor(home, drafts, fieldsFor) {
    this.drafts = drafts;
    this.fieldsFor = fieldsFor;
    this.dir = path.join(home,"class-batches");
    this.running = false;
  }
  file(id) {
    if (!/^[a-f0-9]{64}$/.test(id)) throw Error("无效批次号");
    return path.join(this.dir,id+".json");
  }
  read(id) {
    const b = JSON.parse(fs.readFileSync(this.file(id),"utf8"));
    if (b.id !== id || b.target !== "classroom") throw Error("批次不匹配");
    return b;
  }
  write(b) {
    b.updated = Date.now();
    fs.mkdirSync(this.dir,{recursive:true});
    const dest=this.file(b.id), tmp=dest+"."+randomUUID()+".part";
    fs.writeFileSync(tmp,JSON.stringify(b),{mode:0o600,flag:"wx",flush:true});
    fs.renameSync(tmp,dest);
  }
  history() {
    if (!fs.existsSync(this.dir)) return [];
    return fs.readdirSync(this.dir).filter(n=>/^[a-f0-9]{64}\.json$/.test(n)).map(n=>{
      const file=path.join(this.dir,n);
      return {id:n.slice(0,64),updated:fs.statSync(file).mtimeMs};
    }).sort((a,b)=>b.updated-a.updated);
  }
  status(id) {
    const b=this.read(id);
    const active=this.running===id;
    const rows=b.rows.map(row=>{
      let r={...row};
      if (row.task && row.state==="uploading" && fs.existsSync(this.drafts.file(row.task))) {
        const t=this.drafts.status(row.task);
        r.confirmed=t.confirmed;
        r.projectId=t.projectId;
      }
      if (!active && working.has(row.state)) r.state="interrupted";
      return r;
    });
    if (working.has(b.state) && !active) b.state="paused";
    const {owner, ...info}=b;
    return {...info,rows,active,stopping:active && this.stopping,
      granted:!!(this.permit?.id===id && Date.now()<this.permit.until),
      checked:rows.filter(r=>r.digest).length,
      bytes:rows.reduce((total,r)=>total+(r.bytes || 0),0),
      saved:rows.filter(r=>r.state==="saved").length};
  }
  create({ids,defaults={}}) {
    if (!Array.isArray(ids) || !ids.length || ids.length>100 || new Set(ids).size!==ids.length ||
        !ids.every(id=>typeof id==="string" && idOK(id) && this.drafts.source.items.has(id)))
      throw Error("请从当前目录选择 1–100 只不同宠物");
    const values={};
    for (const k of ["author_name","summary","source_note"]) values[k]=String(defaults[k]||"").trim().slice(0,2001);
    return {id:sha(randomUUID()), schema_version:1, target:"classroom",defaults:values,
      rows:ids.map(id=>({id,name:this.drafts.source.items.get(id).label,state:"pending"}))};
  }
  run(b,state,work) {
    this.running=b.id;
    this.stopping=false;
    this.permit=null;
    delete b.error;
    b.state=state;
    try { this.write(b); } catch(e) {this.running=false;throw e;}
    this.done=Promise.resolve().then(()=>work()).catch(e=>{
      b.state="paused";b.error=e.message;
    }).finally(()=>{
      this.running=false;
      try {this.write(b);} catch {this.fault="无法保存批次，请核对磁盘空间并从原任务恢复";}
    });
    return this.status(b.id);
  }
  async check(b) {
    const seen=new Set(b.rows.filter(r=>r.state==="ready").map(r=>r.digest));
    for (const row of b.rows) {
      if(this.stopping)break;
      if(row.state==="ready") continue;
      row.state="checking";delete row.error;delete row.bytes;delete row.digest;
      this.write(b);
      try {
        const pack=await this.drafts.source.validate(row.id);
        const fields={...pack.fields};
        for(const [key,value] of Object.entries(b.defaults))
          if (!fields[key]?.trim()) fields[key]=value.replaceAll("{name}",()=>fields.name);
        row.bytes=pack.rows.reduce((sum,r)=>sum+(r.bytes||0),0);
        row.fields=this.fieldsFor(fields);
        row.name=row.fields.name;
        row.digest=pack.digest;
        if(seen.has(row.digest)) {row.state="duplicate";row.error="同批图片重复，已跳过";}
        else {seen.add(row.digest);row.state="ready";}
      } catch(e) {row.state="invalid";row.error=e.message;}
      this.write(b);
    }
    b.state=this.stopping?"paused":"ready";
    if (!this.stopping) b.digest=checksum(b.rows);
  }
  async authorize(b) {
    if (!b.digest || b.digest!==checksum(b.rows)) throw Error("请先完成预检并核对作品");
    if (!b.rows.some(r=>["ready","uploading","failed"].includes(r.state))) throw Error("没有待上传作品");
    const d=this.drafts, owner=await d.author();
    if (b.owner && b.owner!==owner) throw Error("请使用该批次原作者账号");
    // The handoff requires a small verified pilot before opening bulk uploads.
    const success=d.tasks().filter(t=>t.state==="saved" && t.verifiedDraft && t.remote?.mapped && d.read(t.task).owner===owner);
    if (!success.some(t=>t.via==="ui") || new Set(success.map(t=>t.projectId)).size<3)
      throw Error("请先用同一账号验证 3 只不同草稿，其中至少 1 只人工上传。批次可提前预检。");
    return owner;
  }
  async upload(b, via, until) {
    const d=this.drafts;
    for(const r of b.rows) {
      if(this.stopping)break;
      if(!["ready","failed","uploading"].includes(r.state))continue;
      if(Date.now()>=until) throw Error("批次授权到期，请重新确认剩余作品");
      r.task=d.key(b.owner,r.digest);
      r.state="uploading";delete r.error;
      this.write(b);
      try {
        // This uses the single-pet path, including re-hashing the source and
        // resuming a lost POST/PUT. The owner is checked before any remote write.
        const started=await d.start({id:r.id,digest:r.digest,fields:r.fields},via,b.owner);
        if(started.state!=="saved") await d.finished;
        const t=d.status(r.task);
        r.confirmed=t.confirmed;r.projectId=t.projectId;
        if(t.state!=="saved" || !t.verifiedDraft || !t.remote?.mapped || t.confirmed!==20)
          throw Object.assign(Error(t.error || "需核对草稿回执"), {status:d.read(r.task).httpStatus});
        r.state="saved"; r.revision=t.verifiedDraft.revision;
      } catch(e) {
        r.state="failed";r.error=e.message;
        if(!d.owner || e.status===401 || e.status===403 || e.status===429 || e.status>=500 ||
           /权限|网络|账号|身份|会话|未响应|超时|额度|配额|未找到原标记|ENOSPC/.test(e.message)) {
          this.stopping=true;b.error="已保护性暂停 · "+e.message;
        }
      }
      this.write(b);
    }
    b.state=this.stopping?"paused":b.rows.some(r=>r.state!=="saved")?"partial":"complete";
  }
  async dispatch(action,body,channel) {
    const cli=channel==="cli", id=body.task;
    if(action==="batchstatus") {
      if(this.fault)throw Error(this.fault);
      if(!id)return {items:this.history()};
      const info=this.status(id);
      if(cli) {delete info.defaults;for(const r of info.rows)delete r.fields;}
      return info;
    }
    if(cli && action!=="batchstart")throw Error("CLI 仅能查询或执行已授权批次");
    if(action==="batchpause" && this.running===id) {this.stopping=true;return this.status(id);}
    if(this.running || this.pending || this.drafts.busy)throw Error("请等待当前操作完成");
    if(action==="batchcheck") {
      const b=id?this.read(id):this.create(body);
      if(b.owner)throw Error("已开始上传，请继续原批次");
      return this.run(b,"checking",()=>this.check(b));
    }
    if(!["batchstart","batchgrant"].includes(action))throw Error("未知批次操作");
    const b=this.read(id);
    if(action==="batchgrant" && body.revoke){this.permit=null;return this.status(id);}
    if(!b.digest || b.digest!==body.digest)throw Error("请重新核对预检结果");
    if(cli && (this.permit?.id!==id || this.permit.digest!==b.digest ||
        this.permit.owner!==this.drafts.owner || this.permit.until<=Date.now()))
      throw Error("请在工作台授权此批次");
    this.pending=true;
    try {
      const owner=await this.authorize(b);
      const until=cli?this.permit?.until:Date.now()+3600000;
      if(!until || owner!==this.drafts.owner) throw Error("请重新连接并授权");
      if(action==="batchgrant") {
        this.permit={id,owner,digest:b.digest,until};
        return this.status(id);
      }
      b.owner=owner;
      this.run(b,"uploading",()=>this.upload(b,cli?"batch-cli":"batch-ui",until));
      return {task:id,state:"uploading"};
    } finally {this.pending=false;}
  }
}
module.exports={ClassBatch};
