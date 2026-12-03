// Original short bell phrase. No samples or third-party music are bundled.
const fs = require("node:fs"),
  path = require("node:path"),
  args = process.argv.slice(2),
  output = path.resolve(args[0] || "owned-bell.wav"),
  seconds = Number(args[1] || 8),
  rate = 22050;
if (seconds < 2 || seconds > 30 || !Number.isFinite(seconds))
  throw Error("Duration must be 2–30 seconds");
if (fs.existsSync(output)) throw Error("Preserve the existing audio");
const notes = [523.25, 659.25, 783.99, 880, 783.99, 659.25, 587.33, 659.25, 523.25],
  data = Buffer.alloc(Math.round(rate * seconds) * 2);
for (let i = 0; i < data.length / 2; i++) {
  const t = i / rate;
  let sample = 0;
  for (let n = 0; n < notes.length; n++) {
    const dt = t - n * 0.48;
    if (dt >= 0 && dt < 1.3)
      sample +=
        0.105 *
        Math.min(1, dt / 0.012) *
        Math.exp(-3.8 * dt) *
        (Math.sin(2 * Math.PI * notes[n] * dt) + 0.24 * Math.sin(4 * Math.PI * notes[n] * dt));
  }
  sample *= Math.min(1, t / 0.08, Math.max(0, (seconds - t) / 0.35));
  data.writeInt16LE(Math.round(Math.max(-0.26, Math.min(0.26, sample)) * 32767), i * 2);
}
const h = Buffer.alloc(44);
h.write("RIFF");
h.writeUInt32LE(data.length + 36, 4);
h.write("WAVEfmt ", 8);
h.writeUInt32LE(16, 16);
h.writeUInt16LE(1, 20);
h.writeUInt16LE(1, 22);
h.writeUInt32LE(rate, 24);
h.writeUInt32LE(rate * 2, 28);
h.writeUInt16LE(2, 32);
h.writeUInt16LE(16, 34);
h.write("data", 36);
h.writeUInt32LE(data.length, 40);
fs.writeFileSync(output, Buffer.concat([h, data]), { flag: "wx" });
console.log(
  JSON.stringify({
    file: output,
    seconds,
    source: "original-synthesized-bell-phrase",
    generationCreditsCharged: 0,
  }),
);
