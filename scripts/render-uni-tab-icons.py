"""Render native tabBar PNGs from installed uni-ui; requires Python + Pillow.

Writes a staging directory only. Review the PNGs before atomically moving them
into frontend/packages/mobile/src/static/tabbar with PowerShell Move-Item.
"""
import argparse
import json
from io import BytesIO
from pathlib import Path
import tarfile
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
TABS = {
    "market": ("shop", "shop-filled"),
    "reservation": ("calendar", "calendar-filled"),
    "publish": ("plusempty", "plusempty"),
    "community": ("images", "images-filled"),
    "message": ("chatbubble", "chatbubble-filled"),
    "mine": ("person", "person-filled"),
}
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument("--archive", type=Path, help="Optional official uni-ui npm archive")
parser.add_argument("--only", choices=TABS, nargs="+", help="Render only the selected tab names")
args = parser.parse_args()
package = ROOT / "frontend/packages/mobile/node_modules/@dcloudio/uni-ui"
if args.archive:
    with tarfile.open(args.archive) as archive:
        font_bytes = archive.extractfile("package/lib/uni-icons/uniicons.ttf").read()
        mapping = archive.extractfile("package/lib/uni-icons/uniicons_file_vue.js").read().decode()
        license_text = archive.extractfile("package/LICENSE").read().decode()
else:
    font_bytes = (package / "lib/uni-icons/uniicons.ttf").read_bytes()
    mapping = (package / "lib/uni-icons/uniicons_file_vue.js").read_text(encoding="utf-8")
    license_text = (package / "LICENSE").read_text(encoding="utf-8")
data = json.loads(mapping[mapping.index("["):mapping.rindex("]") + 1])
glyphs = {item["font_class"]: item["unicode"] for item in data}
args.output.mkdir(parents=True, exist_ok=True)
size, scale = 81, 3
font = ImageFont.truetype(BytesIO(font_bytes), size * scale)
for name, variants in TABS.items():
    if args.only and name not in args.only:
        continue
    for active, glyph in enumerate(variants):
        image = Image.new("RGBA", (size * scale, size * scale))
        draw = ImageDraw.Draw(image)
        color = "#616161"
        if active or name == "publish":
            background, color = "#fff1f3", "#bf001b"
            if name == "publish":
                background, color = "#e20020", "#ffffff"
            draw.rounded_rectangle((3*scale, 3*scale, 78*scale, 78*scale), radius=23*scale, fill=background)
        glyph_image = Image.new("RGBA", (size * scale * 2, size * scale * 2))
        glyph_draw = ImageDraw.Draw(glyph_image)
        glyph_draw.text((size * scale, size * scale), glyphs[glyph], font=font, fill=color, anchor="mm")
        bbox = glyph_image.getbbox()
        if bbox is None:
            raise ValueError(f"Empty glyph: {glyph}")
        glyph_image = glyph_image.crop(bbox)
        extent = (44 if name == "publish" else 61) * scale
        ratio = extent / max(glyph_image.size)
        glyph_image = glyph_image.resize(tuple(round(v * ratio) for v in glyph_image.size), Image.Resampling.LANCZOS)
        image.alpha_composite(glyph_image, ((image.width-glyph_image.width)//2, (image.height-glyph_image.height)//2))
        image = image.resize((size, size), Image.Resampling.LANCZOS)
        path = args.output / f"{name}{'-active' if active else ''}.png"
        image.save(path, optimize=True)
        with Image.open(path) as checked:
            assert checked.size == (81, 81) and checked.mode == "RGBA" and checked.getbbox()
        with Image.open(path) as checked:
            checked.verify()
        assert path.stat().st_size < 40960
(args.output / "LICENSE-uni-ui.txt").write_text(license_text, encoding="utf-8")
print("Rendered and validated selected 81x81 tabBar icons from uni-ui.")
