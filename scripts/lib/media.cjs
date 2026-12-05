const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  cp = require("node:child_process");
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
function command(name, args) {
  try {
    return cp.execFileSync(name, args, {
      encoding: "utf8",
      windowsHide: true,
      timeout: 20000,
      maxBuffer: 2 * 1024 * 1024,
    });
  } catch (e) {
    if (process.platform !== "win32" || e.code !== "ENOENT") throw e;
    return cp.execFileSync(
      "wsl.exe",
      [
        "-d",
        process.env.PET_STUDIO_WSL || "Ubuntu-22.04",
        "--exec",
        name,
        ...args.map((a) =>
          /^[A-Za-z]:[\\/]/.test(a)
            ? "/mnt/" + a[0].toLowerCase() + a.slice(2).replaceAll("\\", "/")
            : a,
        ),
      ],
      { encoding: "utf8", windowsHide: true, timeout: 20000, maxBuffer: 2 * 1024 * 1024 },
    );
  }
}
function probe(file, kind) {
  const bytes = fs.statSync(file).size;
  if (bytes < 32 || bytes > 32 * 1024 * 1024) throw Error("素材须为32字节至32MB");
  const ext = path.extname(file).toLowerCase(),
    data = fs.readFileSync(file),
    png = data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    webp = data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP",
    mp4 = data.toString("ascii", 4, 8) === "ftyp";
  if (kind === "image" && !((png && ext === ".png") || (webp && ext === ".webp")))
    throw Error("形态图须为真实PNG或WebP");
  if (kind === "video" && !(mp4 && ext === ".mp4"))
    throw Error("动作须为真实MP4，不能用图片改扩展名");
  let info;
  try {info = JSON.parse(
      command("ffprobe", [
        "-v",
        "error",
        "-show_entries",
        "format=duration:stream=codec_name,codec_type,width,height,pix_fmt",
        "-of",
        "json",
        path.resolve(file),
      ]),
    );} catch(error) {
      if(kind!=="image")throw error;
      info=JSON.parse(cp.execFileSync(process.env.PET_STUDIO_PYTHON || "python",[path.join(__dirname,"../probe-image.py"),path.resolve(file)],{encoding:"utf8",windowsHide:true,timeout:20000,maxBuffer:1024*1024}));
    }
  const video = info.streams.find((s) => s.width && s.height);
  if (!video || video.width < 64 || video.height < 64 || video.width > 8192 || video.height > 8192)
    throw Error("无法读取素材尺寸");
  const duration = kind === "video" ? Number(info.format?.duration) : null;
  if (
    kind === "video" &&
    (!Number.isFinite(duration) || duration < 1 || duration > 30 || video.codec_name !== "h264")
  )
    throw Error("视频须为1–30秒H.264");
  return {
    bytes,
    sha256: sha(data),
    extension: ext,
    width: video.width,
    height: video.height,
    duration,
    videoCodec: video.codec_name,
    audio: info.streams.filter((s) => s.codec_type === "audio").map((s) => s.codec_name),
    alpha: /a|rgba/.test(video.pix_fmt || ""),
  };
}
function warnings(meta, kind, quality) {
  const out = [];
  const min = kind === "image" ? quality.minImageWidth : quality.minVideoWidth;
  if (meta.width < min || meta.height < min)
    out.push(`原生尺寸${meta.width}×${meta.height}低于本项目${min}px标准；放大不算提高原生质量`);
  if (meta.width !== meta.height) out.push("素材不是正方形");
  if (kind === "video" && !meta.audio.length) out.push("没有音轨；成品需补自有或许可音乐后再审");
  return out;
}
function validateClassroom(file){
  cp.execFileSync(process.env.PET_STUDIO_PYTHON || 'python',[path.join(__dirname,'../probe-image.py'),path.resolve(file),'--classroom'],{encoding:'utf8',windowsHide:true,timeout:20000,maxBuffer:1024*1024});
}
module.exports = { probe, warnings, sha, command, validateClassroom };
