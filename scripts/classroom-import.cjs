#!/usr/bin/env node
// Local import only. No login, API calls, consent acceptance, review or site publication.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Studio}=require('./lib/store.cjs');
function importPack({project,id,workspace,edition=''}){
 const file=fs.realpathSync(project),root=path.dirname(file),data=JSON.parse(fs.readFileSync(file,'utf8'));
 if(data.version!==1||typeof data.name!=='string'||typeof data.source_note!=='string')throw Error('Invalid classroom project.json');
 const roles=[];
 for(const [set,map] of [['base',data.images],['academy',data.outfits?.academy]]){
  if(!map||Object.keys(map).sort().join(',')!=='1,10,2,3,4,5,6,7,8,9')throw Error('Twenty image slots required');
  for(let n=1;n<=10;n++){
   const rel=map[n];if(typeof rel!=='string'||!new RegExp('^'+set+'/(?:[1-9]|10)\\.(png|webp)$').test(rel))throw Error('Invalid package path');
   const image=fs.realpathSync(path.join(root,rel));if(!image.startsWith(root+path.sep))throw Error('Package link escapes root');
   const sha=crypto.createHash('sha256').update(fs.readFileSync(image)).digest('hex');roles.push({slot:set+'-'+n,image,sha});
  }
 }
 if(new Set(roles.map(x=>x.sha)).size!==20)throw Error('Duplicate growth/costume art');
 const studio=new Studio(workspace);let p;
 try{p=studio.read(id);}catch(e){if(e.status!==404)throw e;}
 if(p&&p.target!=='classroom')throw Error('Cannot import into another product');
 if(!p)p=studio.create({id,target:'classroom',name:data.name,identity:data.identity||data.summary||data.source_note,summary:data.summary,author_name:data.author_name,source_note:data.source_note,edition,quality:{minImageWidth:512,minVideoWidth:720}});
 for(const row of roles){
  const current=studio.current(studio.read(id),'image',row.slot);
  if(current){if(current.sha256!==row.sha)throw Error('Existing slot differs; use reviewed revision flow');continue;}
  studio.attach(id,{kind:'image',slot:row.slot,source:data.source_note},row.image);
 }
 return studio.status(studio.read(id));
}
if(require.main===module){
 const args=process.argv.slice(2),get=k=>args[args.indexOf('--'+k)+1];
 try{if(!args.includes('--project')||!args.includes('--id'))throw Error('Use --project project.json --id new-id [--workspace DIR] [--edition SET]');
 const p=importPack({project:get('project'),id:get('id'),workspace:args.includes('--workspace')?get('workspace'):'.pet-production',edition:args.includes('--edition')?get('edition'):''});
 console.log(JSON.stringify({id:p.id,target:p.target,required:p.progress.required,assets:p.assets.length,state:'pending-local-review',remoteRequests:0}));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={importPack};
