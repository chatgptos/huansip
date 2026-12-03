// One local encoding pass, preserving native dimensions. No chroma-key pass,
// artificial upscaling or payment/provider calls.
const fs = require("node:fs"),
  path = require("node:path"),
  { probe, command } = require("./lib/media.cjs"),
  args = process.argv.slice(2),
  kind = args.shift(),
  value = (k) => {
    const a = args.find((a) => a.startsWith(k + "=")),
      i = args.indexOf(k);
    return a ? a.slice(k.length + 1) : i >= 0 ? args[i + 1] : undefined;
  },
  input = path.resolve(value("--input")),
  output = path.resolve(value("--out"));
if (!["image", "video"].includes(kind))
  throw Error("Use image/video --input MASTER --out NEW_FILE [--music OWNED_AUDIO]");
if (fs.existsSync(output)) throw Error("输出已存在，不能覆盖母片或旧版本");
const original = probe(input, kind);
fs.mkdirSync(path.dirname(output), { recursive: true });
// command() retries through WSL only when the native binary does not exist, so
// provide native paths first; its fallback performs the conversion itself.
const common = ["-v", "error", "-threads", "1", "-i", input];
if (kind === "image")
  command("ffmpeg", [...common, "-c:v", "libwebp", "-quality", "94", "-frames:v", "1", output]);
else {
  const music = value("--music"),
    inputs = music ? ["-i", path.resolve(music)] : [],
    map = music ? ["-map", "0:v:0", "-map", "1:a:0"] : ["-map", "0:v:0", "-map", "0:a?"];
  command("ffmpeg", [
    ...common,
    ...inputs,
    ...map,
    "-t",
    String(original.duration),
    "-c:v",
    "libx264",
    "-threads",
    "1",
    "-crf",
    "20",
    "-preset",
    "medium",
    "-profile:v",
    "baseline",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "64k",
    "-movflags",
    "+faststart",
    output,
  ]);
}
const result = probe(output, kind);
if (result.width !== original.width || result.height !== original.height)
  throw Error("Unexpected resolution change");
console.log(
  JSON.stringify(
    {
      input: { width: original.width, height: original.height, bytes: original.bytes },
      output: result,
      upscaled: false,
      generationCreditsCharged: 0,
    },
    null,
    2,
  ),
);
