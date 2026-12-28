"use strict";
// Closed, versioned renderers. Neither project metadata nor an import can supply code.
const {labels, videos} = require("./prompts.cjs");
const stages = ["egg","baby","juvenile","adult","ultimate"];
const levels = Array.from({length:10},(_,n)=>"academy-"+(n+1));
const classroomThemes = {
  academy:"学院时光", astronaut:"星际漫游", baby:"软软睡衣", bee:"蜜糖小蜂",
  mid_autumn:"中秋团圆", suit:"礼服派对", wizard:"星月魔法",
};
const types = {
  academy: [
    ["skin2","第二套装"], ["skin3","第三套装"], ["background","场景造型"], ["theme","限定主题"],
  ],
  classroom: Object.entries(classroomThemes),
};
const poses={idle:"待机",windup:"蓄力",cast:"抛竿",wait:"等候",bite:"咬钩",reel:"收线"};
function fishing() {
  return {target:"classroom",label:"Class",version:1,mode:"fishing",source:"钓鱼 · 六姿态",
    note:"六张动作图配一个坐姿支点、六个竿尖。换图后请重新校对。",min:128,max:2048,maxBytes:2097152,
    slots:Object.entries(poses).map(([key,label],i)=>({key,label,level:i+1})),
    levelMap:[0,1,2,3,4,5],videos:[],types:[{id:"fishing",name:"钓鱼伙伴"}],categories};
}
const categories = ["日常","节日","限定","进化","专属","定制"];
const defaultMap = [0,0,1,1,2,2,3,3,4,4];
const routes = {
  academy: {label:"幻兽学院", slots:stages, levelMap:defaultMap, videos,
    source:"五形态 · 10 级", note:"图片优先，动作沿用原作。独立套装须由学院开放对应位置。"},
  classroom: {label:"Class", slots:levels, levelMap:levels.map((_,i)=>i), videos:[],
    source:"十级套装 · 10 级", note:"原作需要 10 张基础图和 10 张学院装。已上架原作可按 Class 开放主题单独投稿十级装扮。"},
};
// Read-only comparison for an already adopted, currently active pet. These are
// explicit examples, not a user's inventory or a permission to equip anything.
function fitting(target) {
  const hs=target==="academy";
  const profile=(id,name,reason,accept)=>({
    id,name,reason,levels:defaultMap.map((slot,i)=>!!accept(slot,i)),
  });
  const rows=[profile("owned",hs?"全阶段已拥有":"已拥有","",()=>true)];
  if(hs)rows.push(...stages.map((key,i)=>profile(key,"仅"+labels[key].replace("定稿","")+"已解锁",
    "该形态尚未解锁",slot=>slot===i)));
  rows.push(profile("locked",hs?"尚未解锁":"尚未获得",hs?"尚未解锁这套皮肤":"尚未获得这套装扮",()=>false));
  rows.push(profile("closed",hs?"老师未开放":"装扮未启用",hs?"班级未开放换装":"当前装扮未启用",()=>false));
  if(!hs)rows.push(profile("unsupported","尚未适配","装扮未适配这只宠物",()=>false));
  return {profiles:rows,levelMap:hs?defaultMap:routes.classroom.levelMap};
}
function describe(project,type) {
  const target=project.target||"academy", r=routes[target];
  if(!["academy","classroom"].includes(target)) throw Error("暂不支持此平台");
  const isClass=target==="classroom", starts=project.formLevelStarts;
  if(isClass&&type==="fishing")return fishing();
  if(!isClass && starts!=null && !(Array.isArray(starts) && starts.length===5 && starts[0]===1 &&
    starts.every((v,i)=>Number.isInteger(v) && v<=10 && (!i || v>starts[i-1])))) throw Error("请核对原作的五形态等级");
  const levelMap=isClass||!starts ? r.levelMap : defaultMap.map((_,i)=>starts.findLastIndex(n=>n<=i+1));
  return {target,version:1,label:r.label,source:r.source,note:r.note,levelMap,fitting:fitting(target),
    ...(isClass?{fishing:fishing()}:{historyMap:[0,1,1,2,2,3,3,3,4,4]}),
    slots:r.slots.map((key,i)=>({key,label:isClass?"Lv."+ (i+1):labels[key].replace("定稿",""),
      base:isClass?"base-"+(i+1):key,level:levelMap.indexOf(i)+1})),
    videos:r.videos.map(key=>({key,label:labels[key]})),
    categories,types:types[target].map(([id,name])=>({id,name})),
    min:isClass ? 128 : project.quality?.minImageWidth||1024, max:isClass ? 1024 : 4096,
    maxBytes:isClass?524288:6*1024*1024,
  };
}
// Same [0,1] coordinate system as Class. Return just data, never catalog URLs or permissions.
function points(input) {
  function one(p) {
    if(!p||Object.keys(p).length!==2||![p.x,p.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1))
      throw Error("请标出一个坐姿支点和每个动作的竿尖，坐标范围是 0 到 1");
    return {x:p.x,y:p.y};
  }
  if(!input||Object.keys(input).length!==2||Object.keys(input.rodTips||{}).length!==6)
    throw Error("请先完成坐姿支点和六个竿尖的定位");
  return {hip:one(input.hip),rodTips:Object.fromEntries(Object.keys(poses).map(k=>[k,one(input.rodTips[k])]))};
}
function reference(catalog,assets) {
  if(catalog?.schema!==1||!Array.isArray(catalog.items)||catalog.items.length>200)throw Error("请选择 Class 的钓鱼装扮清单");
  const matches=catalog.items.filter(item=>item?.kind==="skin"&&Object.keys(poses).every(k=>{
    const source=item.fishing?.poses?.[k];
    return assets[k]&&source?.sha256===assets[k].sha256&&source.bytes===assets[k].bytes;
  }));
  if(matches.length!==1)throw Error("没有唯一匹配的六张动作图，请核对版本或手动标记");
  const {hip,rodTips}=matches[0].fishing;
  return points({hip,rodTips});
}
module.exports={describe,points,reference};
