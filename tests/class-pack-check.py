"""In-memory contract checks. Use an existing Class example, never edit the source."""
import io
import json
import runpy
import sys
import zipfile
from pathlib import Path

api = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/class-pack.py"))
root = Path(sys.argv[1]).resolve()
meta = json.loads((root / "project.json").read_text("utf-8-sig"))
raw = {name: (root / name).read_bytes()
       for group in (meta["images"], meta["outfits"]["academy"]) for name in group.values()}
read = api["read_pack"]
assert len(read(root, "demo")["rows"]) == 20


def pack(files, config=None):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, data in files.items():
            z.writestr(name, data)
        if config:
            z.writestr("project.json", json.dumps(config))
    with zipfile.ZipFile(buf) as z:
        return read(z, "demo")


assert len(pack(raw)["rows"]) == 20
first, second = list(raw)[:2]
checks = [
    ({k: b for k, b in raw.items() if k != first}, None, "缺图"),
    ({**raw, first: raw[second]}, None, "重复"),
    ({**raw, first: b"bad"}, None, "解码"),
    ({**raw, first: b"x" * 524289}, None, "超限"),
    (raw, {**meta, "target": "academy"}, "学院项目"),
    (raw, {**meta, "images": {**meta["images"], "1": "../image.png"}}, "不一致"),
]
for files, config, word in checks:
    try:
        pack(files, config)
        raise AssertionError("unexpected validation success")
    except ValueError as error:
        assert word in str(error), str(error)
print("PASS: local v1, ZIP without metadata and 6 invalid contracts")
