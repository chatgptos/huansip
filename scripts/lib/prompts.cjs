const images = ["adult", "egg", "baby", "juvenile", "ultimate"],
  videos = ["feeding", "petting", "bathing", "evolution"];
const labels = {
  adult: "成年定稿",
  egg: "幻兽蛋",
  baby: "幼年",
  juvenile: "少年",
  ultimate: "究极",
  feeding: "喂养",
  petting: "抚摸",
  bathing: "洗澡",
  evolution: "进化",
};
const style =
  "Premium original 3D soft-clay collectible for a classroom pet game; pastel lavender, mint and cream studio lighting. Crisp material details, readable silhouette, friendly expression. No text, watermark, logo, UI, frame, copyrighted character imitation, depth-of-field blur, motion smear or cropped ears/tails.";
function brief(p) {
  return `Character: ${p.name}${p.edition ? " · " + p.edition : ""}. Identity that must stay consistent: ${p.identity}. Visual direction: ${p.style || style}. Palette: ${(p.palette || []).join(", ") || "lavender, mint, cream"}.`;
}
function prompt(p, kind, slot) {
  const growth = {
    adult:
      "Create the ADULT master identity image. Full body, three-quarter front view, all paws/ears/tails visible, 15% safe margins. This is the consistency anchor for all following assets.",
    egg: "A distinct CLOSED EGG representing the same identity: shell motifs echo the adult palette and ornaments. No visible animal face or paws. Do not shrink the adult image.",
    baby: "A separately illustrated BABY form of the reference adult: rounder head, shorter body and simpler ornaments, preserving signature markings. Do not resize or crop the adult.",
    juvenile:
      "A separately illustrated JUVENILE form, visibly between baby and adult, same markings and materials, with intermediate ornaments and proportions.",
    ultimate:
      "A distinct ULTIMATE guardian form, recognizably the same individual; richer signature ornaments and mature silhouette, friendly rather than aggressive. All appendages fit the frame.",
  };
  const motions = {
    feeding:
      "0–1s the pet notices a small bowl; 1–3s it gently takes one bite; 3–5s it happily returns to the starting pose. Keep anatomy, markings and bowl consistent.",
    petting:
      "A gentle hand enters from the top corner, strokes the head once, and exits. The pet closes its eyes briefly, leans into the touch and returns to its idle pose. No extra fingers or merged anatomy.",
    bathing:
      "A few pale, translucent soap bubbles drift past; the pet gently shakes its fur and smiles. Bubbles are bright and transparent, never solid black spheres. No dark splashes.",
    evolution:
      "One continuous transformation from the selected starting form to the selected ultimate form: a restrained pastel glow, signature ornaments gradually develop, then the final reference pose is held clearly for the last second. No sudden cuts, black frames, identity change or invented species.",
  };
  if (kind === "image")
    return `${brief(p)}\n${growth[slot]}\n${style}\nSquare raster asset at 1024×1024 or higher. Genuine transparent alpha, no black/green/chroma background, no floor or scenery. Use the supplied adult reference for all non-adult forms; produce a new illustration, not a scaled duplicate.`;
  return `${brief(p)}\nAnimate the supplied reference image(s), preserving face, markings, proportions and materials. ${motions[slot]}\n${style}\nSquare video, native resolution at least ${p.quality.minVideoWidth}px, 24fps or higher, about 4–5 seconds. Locked camera, full body with safe margins. Finished pale lavender-to-mint studio background in EVERY frame, not transparency or a black cutout. No zoom, camera shake, heavy bloom, artificial sharpening halos or blur. Keep still fur and eye details sharply in focus. Do not add speech. Music may be added later from an owned/licensed local track; do not copy another game's soundtrack.`;
}
function plan(p) {
  if(p.target === "classroom") return require("./classroom-target.cjs").plan(p);
  return [
    ...images.map((slot) => ({
      kind: "image",
      slot,
      dependsOn: slot === "adult" ? [] : ["image.adult"],
    })),
    ...videos.map((slot) => ({
      kind: "video",
      slot,
      dependsOn: slot === "evolution" ? ["image.adult", "image.ultimate"] : ["image.adult"],
    })),
  ].map((j) => ({ ...j, label: labels[j.slot], prompt: prompt(p, j.kind, j.slot) }));
}
for(const slot of require("./classroom-target.cjs").slots) labels[slot]=(slot.startsWith("base-")?"基础成长 Lv.":"主题套装 Lv.")+slot.split("-")[1];
function required(p){return p.target === "classroom" ? {images:require("./classroom-target.cjs").slots,videos:[]} : {images,videos};}
module.exports = { images, videos, labels, plan, style, required };
