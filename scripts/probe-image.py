"""Pillow image-only probe when ffprobe is unavailable; real decode, not extension trust."""
import json,sys
from PIL import Image
with Image.open(sys.argv[1]) as image:
 if image.format not in ('PNG','WEBP') or getattr(image,'n_frames',1)!=1:raise ValueError('Static PNG/WebP required')
 if not 64<=image.width<=8192 or not 64<=image.height<=8192:raise ValueError('Image dimensions out of range')
 image.load()
 if '--classroom' in sys.argv:
  if not 128<=min(image.size) or max(image.size)>1024:raise ValueError('Classroom dimensions out of range')
  if image.width!=image.height:raise ValueError('Classroom image must be square')
  if __import__('os').path.getsize(sys.argv[1])>524288:raise ValueError('Classroom image exceeds 512KiB')
  if 'A' not in image.getbands() and 'transparency' not in image.info:raise ValueError('Real alpha channel required')
  rgba=image.convert('RGBA');w,h=rgba.size
  if any(rgba.getpixel(pt)[3]!=0 for pt in [(0,0),(w-1,0),(0,h-1),(w-1,h-1)]):raise ValueError('Transparent corners required')
 print(json.dumps({'streams':[{'width':image.width,'height':image.height,'codec_name':image.format.lower(),'pix_fmt':'rgba' if 'A' in image.getbands() or 'transparency' in image.info else 'rgb24'}]}))
