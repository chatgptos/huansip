"""Read-only, bounded ZIP codec for the workshop. No user supplied paths are extracted."""
import base64
import hashlib
import io
import json
import re
import stat
import sys
from zipfile import ZipFile, ZipInfo, ZIP_STORED

LIMIT = 31 * 1024 * 1024
HEADER = 16384
NAMES = re.compile(r'images/[a-z][a-z0-9-]{0,22}\.(?:webp|png)')


def check(ok):
    if not ok:
        raise ValueError()


def unique(items):
    result = {}
    for key, value in items:
        check(key not in result)
        result[key] = value
    return result


def digest(data):
    return hashlib.sha256(data).hexdigest()


def emit(data):
    return base64.b64encode(data).decode("ascii")


def write(z, name, data):
    entry = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
    entry.create_system = 3
    entry.external_attr = (stat.S_IFREG | 0o600) << 16
    z.writestr(entry, data, compress_type=ZIP_STORED)


def encode(body):
    buf = io.BytesIO()
    meta = body["manifest"]
    header = json.dumps(meta, ensure_ascii=False, sort_keys=True, indent=2).encode("utf8")
    check(len(header) <= HEADER)
    with ZipFile(buf, "w", allowZip64=False) as z:
        write(z, "skin.json", header)
        for asset in meta["files"]:
            check(NAMES.fullmatch(asset["path"]))
            pic = base64.b64decode(body["pictures"][asset["slot"]], validate=True)
            check(len(pic) == asset["bytes"] and digest(pic) == asset["sha256"])
            write(z, asset["path"], pic)
    data = buf.getvalue()
    check(len(data) <= LIMIT)
    return dict(archive=emit(data), digest=digest(data), bytes=len(data))


def decode(body):
    data = base64.b64decode(body["archive"], validate=True)
    check(100 < len(data) <= LIMIT and data[:4] == b"PK\x03\x04")
    # This transfer format has a tiny exact directory, no comments, no ZIP64 or compression.
    check(data[-22:-18] == b"PK\x05\x06" and data[-2:] == b"\0\0")
    size = int.from_bytes(data[-10:-6], "little")
    start = int.from_bytes(data[-6:-2], "little")
    check(size <= HEADER and start + size == len(data) - 22)
    check(data[-18:-14] == b"\0" * 4 and data[-14:-12] == data[-12:-10])
    check(int.from_bytes(data[-12:-10], "little") in (6, 7, 11))
    with ZipFile(io.BytesIO(data), "r", allowZip64=False) as z:
        items = z.infolist()
        check(len(items) in (6, 7, 11) and len({e.filename for e in items}) == len(items))
        for entry in items:
            check(entry.orig_filename == entry.filename and not entry.flag_bits and
                  entry.compress_type == ZIP_STORED and entry.file_size == entry.compress_size and
                  0 < entry.file_size <= 6 * 1024 * 1024 and not entry.extra and not entry.comment and
                  stat.S_ISREG(entry.external_attr >> 16))
        check(sum(x.file_size for x in items) <= len(data))
        check(items[0].filename == "skin.json" and items[0].file_size <= HEADER)
        meta = json.loads(z.read(items[0]).decode("utf8"), object_pairs_hook=unique)
        check(isinstance(meta["files"], list) and len(meta["files"]) == len(items) - 1)
        pictures = []
        for entry, record in zip(items[1:], meta["files"]):
            check(NAMES.fullmatch(entry.filename) and record["path"] == entry.filename)
            raw = z.read(entry)
            check(len(raw) == record["bytes"] and digest(raw) == record["sha256"])
            pictures.append(emit(raw))
    return dict(manifest=meta, pictures=pictures, digest=digest(data))


try:
    request = json.loads(sys.stdin.buffer.read().decode("utf8"))
    print(json.dumps(encode(request) if request["action"] == "encode" else decode(request)))
except Exception:
    print(json.dumps({"error": "皮肤包损坏、摘要不符或包含额外内容，请重新导出原始 ZIP"}))
