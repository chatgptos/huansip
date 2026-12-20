"""Read a single local Class project without unpacking archives or modifying sources."""
import base64
import hashlib
import io
import json
import re
import sys
import zipfile
from contextlib import ExitStack
from pathlib import Path

LIMIT = 512 * 1024
SETS = ("base", "academy")


def check(ok, message):
    if not ok:
        raise ValueError(message)


def local_file(root, name):
    path = root / name
    check(path.is_file() and path.resolve() == path and path.is_relative_to(root),
          f"{name} 缺失或路径不安全")
    return path


def limited(source, name, limit):
    if isinstance(source, Path):
        file = local_file(source, name)
        check(file.stat().st_size <= limit, f"{name} 超过 {limit // 1024} KiB")
        stream = file.open("rb")
    else:
        matches = [info for info in source.infolist() if info.filename == name]
        check(len(matches) == 1, f"{name} 缺失或重名")
        info = matches[0]
        check(not info.flag_bits & 1 and info.compress_type in (0, 8)
              and info.file_size <= limit and info.compress_size <= limit + 65536,
              f"{name} 超限、加密或压缩格式不支持")
        stream = source.open(info)
    with stream:
        data = stream.read(limit + 1)
    check(len(data) <= limit, f"{name} 过大")
    return data


def folders(archive):
    result = set()
    for n in archive.namelist():
        match = re.fullmatch(r"([^/\\]+)/(?:(?:base/1\.(?:webp|png))|project\.json)", n)
        if match and match[1] not in (".", "..", "__MACOSX"):
            result.add(match[1] + "/")
    return sorted(result)


def catalog(root):
    # Only inspect names in the outer directory/ZIP. Decode images on selection.
    def entry(file, inner="", label=None):
        return dict(path=str(file), inner=inner, label=label or Path(inner or file).stem)

    def directory(file):
        if (file / "project.json").is_file() or (file / "base").is_dir():
            if (file / "assets").is_dir() and (file / "project.json").is_file():
                try:
                    obj = json.loads(limited(file, "project.json", 2**21).decode("utf-8-sig"))
                    if obj.get("target") != "classroom":
                        return
                    yield entry(file, label=obj["name"])
                except (OSError, ValueError, KeyError):
                    return
            else:
                label = file.name
                if re.fullmatch("[0-9a-f]{64}", file.name) and (file / "project.json").is_file():
                    try:
                        label = json.loads(limited(file, "project.json", 2**21))["name"]
                    except (OSError, ValueError, KeyError, TypeError):
                        pass
                yield entry(file, label=label)

    if root.is_dir() and ((root / "project.json").is_file() or (root / "base").is_dir()):
        yield from directory(root)
        return
    for file in sorted(root.iterdir()) if root.is_dir() else [root]:
        if file.is_symlink() or file.resolve() != file:
            continue
        if file.is_dir():
            yield from directory(file)
        elif file.suffix.lower() == ".zip" and file.stat().st_size <= 256 * 2**20:
            try:
                with zipfile.ZipFile(file) as z:
                    if "project.json" in z.namelist() or "base/1.webp" in z.namelist() or "base/1.png" in z.namelist():
                        yield entry(file)
                    else:
                        for prefix in folders(z):
                            yield entry(file, prefix, label=prefix[:-1])
                        for name in z.namelist():
                            if name.lower().endswith(".zip") and not name.startswith("__MACOSX/"):
                                yield entry(file, name)
            except (OSError, zipfile.BadZipFile):
                continue


def read_pack(source, label, prefix=""):
    from PIL import Image
    names = source.namelist() if isinstance(source, zipfile.ZipFile) else None
    has = (lambda n: prefix + n in names) if names is not None else (lambda n: (source / n).is_file())
    obj = {}
    if has("project.json"):
        obj = json.loads(limited(source, prefix + "project.json", 2**21).decode("utf-8-sig"))
        check(isinstance(obj, dict) and obj.get("target", "classroom") == "classroom",
              "幻兽学院项目不能投递到 Class")
    native = obj.get("target") == "classroom"
    if native:
        check(names is None and obj.get("status") == "published", "请先完成制造台本地审核和入库")
        approved = obj["published"]["assetIds"]
        assets = {a["slot"]: a for a in obj["assets"] if a["id"] in approved and
                  a["kind"] == "image" and a["review"]["state"] == "approved"}
        check(len(approved) == len(assets) == 20, "本地已审版本必须有 20 张图")
    elif obj:
        check(obj.get("version") == 1 and set(obj.get("outfits", {})) == {"academy"},
              "仅支持 Class v1 基础图与学院装")
    rows, pixels = [], set()
    for group in SETS:
        if obj and not native:
            mapping = obj["images"] if group == "base" else obj["outfits"]["academy"]
            check(set(mapping) == {str(i) for i in range(1, 11)}, f"{group} 需要完整的 1–10 级")
        for level in range(1, 11):
            slot = f"{group}-{level}"
            if native:
                check(slot in assets, f"{slot} 未审核")
                name = assets[slot]["file"]
                check(re.fullmatch(rf"assets/image-{slot}/[a-f0-9]{{64}}\.(webp|png)", name),
                      f"{slot} 本地素材路径不匹配")
            else:
                choices = [f"{group}/{level}.{ext}" for ext in ("png", "webp")
                           if has(f"{group}/{level}.{ext}")]
                check(len(choices) == 1, f"{slot} 缺图或 PNG / WebP 重名")
                name = choices[0]
                check(not obj or mapping[str(level)] == name, f"{slot} 配置和文件不一致")
            data = limited(source, prefix + name, LIMIT)
            sha = hashlib.sha256(data).hexdigest()
            check(not native or sha == assets[slot]["sha256"], f"{slot} 已审原图发生变动")
            try:
                with Image.open(io.BytesIO(data), formats=["PNG", "WEBP"]) as im:
                    check(im.format.lower() == name.split(".")[-1] and im.n_frames == 1,
                          f"{slot} 需要静态 PNG 或 WebP")
                    w, h = im.size
                    check(128 <= min(w, h) and max(w, h) <= 1024, f"{slot} 宽高须在 128–1024 px")
                    rgba = im.convert("RGBA")
                    alpha = rgba.getchannel("A")
                    check(alpha.getbbox() and all(alpha.getpixel((x, y)) <= 15
                          for x in (0, w-1) for y in (0, h-1)), f"{slot} 图片全空或四角未透明")
                    fingerprint = hashlib.sha256(rgba.tobytes()).digest()
                    check(fingerprint not in pixels, f"{slot} 与其他等级图片重复")
                    pixels.add(fingerprint)
            except (OSError, Image.DecompressionBombError) as error:
                raise ValueError(f"{slot} 图片解码失败") from error
            rows.append(dict(slot=slot, width=w, height=h, bytes=len(data), sha256=sha,
                             format=name.split(".")[-1], base64=base64.b64encode(data).decode("ascii")))
    fields = {k: obj.get(k, "") for k in ("name", "summary", "author_name", "source_note")}
    fields["name"] = fields["name"] or label
    check(all(isinstance(v, str) for v in fields.values()), "作品信息字段应为文字")
    return dict(fields=fields, rows=rows)


def run(request):
    if request["action"] == "catalogs":
        # Read up to one chooser batch in one process. Keep path checks identical
        # to the original per-folder listing, and isolate inaccessible inputs.
        paths = request["paths"]
        check(isinstance(paths, list) and 1 <= len(paths) <= 100, "请选择至多 100 个来源")
        groups = []
        for location in paths:
            try:
                groups.append(run({"action": "list", "path": location}))
            except (ValueError, OSError, RuntimeError, zipfile.BadZipFile):
                groups.append(None)
        return groups
    if request["action"] == "choose":
        from tkinter import Tk, filedialog
        window = Tk()
        window.withdraw()
        try:
            window.attributes("-topmost", True)
            if request.get("kind") == "zip":
                choose = filedialog.askopenfilenames if request.get("multiple") else filedialog.askopenfilename
                value = choose(parent=window, title="选择 Class 投稿 ZIP", filetypes=[("Class 投稿包", "*.zip")])
            else:
                value = filedialog.askdirectory(parent=window, title="选择 Class 宠物目录或作品库", mustexist=True)
            return {"selected": value or None}
        finally:
            window.destroy()
    root = Path(request["path"])
    check(root.is_absolute() and root.exists() and root.resolve() == root, "目录不存在或是链接")
    if request["action"] == "list":
        return list(catalog(root))
    with ExitStack() as stack:
        source, prefix = root, ""
        if root.is_file():
            check(root.stat().st_size <= 256 * 2**20, "压缩包过大")
            source = stack.enter_context(zipfile.ZipFile(root))
            if request.get("inner","").endswith("/"):
                prefix = request["inner"]
                check(prefix in folders(source), "找不到原宠物目录")
            elif request.get("inner"):
                nested = limited(source, request["inner"], 16 * 2**20)
                source = stack.enter_context(zipfile.ZipFile(io.BytesIO(nested)))
                if "project.json" not in source.namelist() and len(folders(source)) == 1:
                    prefix = folders(source)[0]
        return read_pack(source, request["label"], prefix)


if __name__ == "__main__":
    try:
        result = run(json.loads(sys.stdin.buffer.read()))
    except ValueError as error:
        result = {"error": str(error)[:200]}
    except ImportError:
        result = {"error": "请检查 Python、Pillow 和 Tk 目录选择组件"}
    except (KeyError, AttributeError, TypeError, zipfile.BadZipFile, OSError, RuntimeError):
        result = {"error": "无法读取项目，请核对 project.json、素材权限或 ZIP 结构"}
    print(json.dumps(result, ensure_ascii=True, separators=(",", ":")))
