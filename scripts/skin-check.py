"""Batch image decoding for the local wardrobe. Only the server supplies paths."""
import hashlib
import json
from pathlib import Path
import sys

from PIL import Image


def pixel_record(path, low, high, classroom, fishing):
    with Image.open(path, formats=["PNG", "WEBP"]) as image:
        if image.format.lower() != path.suffix[1:] or image.n_frames != 1:
            raise ValueError("仅接受单帧 PNG 或 WebP，文件扩展名须与内容一致")
        w, h = image.size
        if not low <= w == h <= high:
            raise ValueError(f"须为 {low}–{high} px 正方形原图")
        rgba = image.convert("RGBA")
        alpha = rgba.getchannel("A")
        if not alpha.getbbox():
            raise ValueError("画面完全透明")
        if fishing and any(alpha.getpixel((x, y)) > 15 for x in (0, w-1) for y in (0, h-1)):
            raise ValueError("Class 钓鱼动作需要透明背景")
        if classroom and not fishing and any(alpha.getpixel((x, y)) for x in (0, w-1) for y in (0, h-1)):
            raise ValueError("Class 图片四角须完全透明")
        return dict(width=w, height=h, pixels=hashlib.sha256(rgba.tobytes()).hexdigest())


def main():
    data = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    result = []
    for i, filename in enumerate(data["files"]):
        try:
            result.append(pixel_record(Path(filename), data["min"], data["max"], data["classroom"], data["fishing"]))
        except (ValueError, OSError, SyntaxError, Image.DecompressionBombError, EOFError) as exc:
            return dict(index=i, error=str(exc) if type(exc) is ValueError and str(exc).startswith(("须为","仅接受","画面","Class")) else "图片损坏或无法解码")
    return dict(rows=result)


if __name__ == "__main__":
    print(json.dumps(main()))
