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
    note:"本机预览六张动作原图。竿尖和坐标须由站点另行校对。",min:128,max:2048,maxBytes:2097152,
    slots:Object.entries(poses).map(([key,label],i)=>({key,label,level:i+1})),
    levelMap:[0,1,2,3,4,5],videos:[],types:[{id:"fishing",name:"钓鱼伙伴"}],categories};
}
const categories = ["日常","节日","限定","进化","专属","定制"];
const defaultMap = [0,0,1,1,2,2,3,3,4,4];
const routes = {
  academy: {label:"幻兽学院", slots:stages, levelMap:defaultMap, videos,
    source:"五形态 · 10 级", note:"图片优先，动作沿用原作。独立套装须由学院开放对应位置。"},
  classroom: {label:"Class", slots:levels, levelMap:levels.map((_,i)=>i), videos:[],
    source:"十级套装 · 10 级", note:"常规投稿为 10 张基础图和 10 张学院装。其他主题仅供本机试穿。"},
};
function describe(project,type) {
  const target=project.target||"academy", r=routes[target];
  if(!["academy","classroom"].includes(target)) throw Error("暂不支持此平台");
  const isClass=target==="classroom", starts=project.formLevelStarts;
  if(isClass&&type==="fishing")return fishing();
  if(!isClass && starts!=null && !(Array.isArray(starts) && starts.length===5 && starts[0]===1 &&
    starts.every((v,i)=>Number.isInteger(v) && v<=10 && (!i || v>starts[i-1])))) throw Error("请核对原作的五形态等级");
  const levelMap=isClass||!starts ? r.levelMap : defaultMap.map((_,i)=>starts.findLastIndex(n=>n<=i+1));
  return {target,version:1,label:r.label,source:r.source,note:r.note,levelMap,
    ...(isClass?{fishing:fishing()}:{historyMap:[0,1,1,2,2,3,3,3,4,4]}),
    slots:r.slots.map((key,i)=>({key,label:isClass?"Lv."+ (i+1):labels[key].replace("定稿",""),
      base:isClass?"base-"+(i+1):key,level:levelMap.indexOf(i)+1})),
    videos:r.videos.map(key=>({key,label:labels[key]})),
    categories,types:types[target].map(([id,name])=>({id,name})),
    min:isClass ? 128 : project.quality?.minImageWidth||1024, max:isClass ? 1024 : 4096,
    maxBytes:isClass?524288:6*1024*1024,
  };
}
module.exports={describe};
