// Product-specific contract; no remote publishing or consent on behalf of a creator.
const slots = Array.from({length:10},(_,i)=>i+1).flatMap(n=>['base-'+n,'academy-'+n]);
const stages=['完整宠物蛋','裂壳探眼','破壳出生','幼小伙伴','幼年站立','成长走动','少年伸展','青年形态','成年伙伴','守护形态'];
function plan(p){return slots.map(slot=>{
 const [set,value]=slot.split('-'),n=Number(value),base=set==='base';
 const deps=base?(n===10?[]:['image.base-10']):(n===10?['image.base-10']:['image.base-'+n,'image.academy-10']);
 return {kind:'image',slot,label:(base?'基础成长':'主题套装')+' Lv.'+n,dependsOn:deps,
 prompt:`原创角色：${p.name}。身份：${p.identity}。风格：${p.style}。颜色：${p.palette.join('、')}。\n制作${base?'基础造型':'配套服装：'+p.edition}第${n}级：${stages[n-1]}。使用已审核参考，保持同一物种、脸部、年龄、成长比例与统一脚底线；换装只能改变衣服外观。128–1024px方形PNG/WebP，每张不超过512KiB、四角完全透明、完整耳尾和脚；不加文字白底、不能复制或缩放另一等级冒充。`};
 });}
module.exports={slots,plan};
