#!/usr/bin/env python3
"""
Convert Rimon Chowdhury's Vocabulary Trainer PDFs into structured Markdown files
(`docs/lessons-md/VT-XXX.md`) using PyMuPDF for layout + exact English spans
and Tesseract OCR (`ben`) for clean Bengali Unicode text.

Usage:
  python3 scripts/convert_pdfs.py --force
  python3 scripts/convert_pdfs.py --only 1 3 11 211 335 366 388 --force
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import re
import unicodedata

os.environ.setdefault("OMP_THREAD_LIMIT", "1")
import shutil
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
PYDEPS_DIR = PROJECT_ROOT / ".pydeps"
if PYDEPS_DIR.exists() and str(PYDEPS_DIR) not in sys.path:
    sys.path.insert(0, str(PYDEPS_DIR))

import pymupdf  # noqa: E402
from PIL import Image, ImageDraw, ImageOps  # noqa: E402
import pytesseract  # noqa: E402
from pytesseract import Output  # noqa: E402

DEFAULT_PDF_ROOT = Path(
    "/home/primex/Downloads/Vocabulary Trainer _ PDF-20261204T160908Z-1-001/Vocabulary Trainer _ PDF"
)
DEFAULT_MD_DIR = PROJECT_ROOT / "docs" / "lessons-md"
DEFAULT_REPORT_PATH = PROJECT_ROOT / "docs" / "conversion-report.json"

FOOTER_PATTERNS = [
    re.compile(r"By\s+Rimon", re.I),
    re.compile(r"Chowdhury", re.I),
    re.compile(r"Bkash", re.I),
    re.compile(r"01980\d+", re.I),
    re.compile(r"FACEBOOK\s+PAGE", re.I),
    re.compile(r"VOCABULARY\s+TRAINER", re.I),
    re.compile(r"^\s*VT\s*[-–—]\s*\d+\s*$", re.I),
]


@dataclass
class VocabEntry:
    word: str
    pronunciation: str = "—"
    meaning: str = ""


@dataclass
class StorySection:
    story: str
    vocab: list[VocabEntry] = field(default_factory=list)


def check_tesseract() -> None:
    if not shutil.which("tesseract"):
        raise SystemExit(
            "Error: `tesseract` binary not found.\n"
            "Install it with:\n"
            "  sudo apt update && sudo apt install -y tesseract-ocr tesseract-ocr-ben tesseract-ocr-eng"
        )
    langs = subprocess.check_output(["tesseract", "--list-langs"], text=True)
    if "ben" not in langs.splitlines():
        raise SystemExit(
            "Error: missing Tesseract `ben` language pack.\n"
            "Install it with:\n"
            "  sudo apt update && sudo apt install -y tesseract-ocr-ben"
        )


def is_red(color_int: int) -> bool:
    r = (color_int >> 16) & 255
    g = (color_int >> 8) & 255
    b = color_int & 255
    return r >= 150 and g <= 110 and b <= 110


def is_grey_watermark(color_int: int) -> bool:
    r = (color_int >> 16) & 255
    g = (color_int >> 8) & 255
    b = color_int & 255
    return r >= 150 and g >= 150 and b >= 150


def is_footer_text(text: str) -> bool:
    t = text.strip()
    return any(p.search(t) for p in FOOTER_PATTERNS)


def extract_lesson_number(filename: str) -> tuple[int, bool]:
    stem = Path(filename).stem
    is_rev = bool(re.search(r"\(\s*\d+\s*\)", stem))
    m = re.search(r"(\d+)", re.sub(r"\(\s*\d+\s*\)", "", stem))
    if not m:
        raise ValueError(f"Cannot extract lesson number from filename: {filename}")
    return int(m.group(1)), is_rev


def discover_pdfs(pdf_root: Path) -> tuple[dict[int, Path], list[dict]]:
    candidates: dict[int, list[tuple[bool, Path]]] = {}
    for p in sorted(pdf_root.rglob("*.pdf")):
        num, is_rev = extract_lesson_number(p.name)
        candidates.setdefault(num, []).append((is_rev, p))

    selected: dict[int, Path] = {}
    duplicates: list[dict] = []
    for num, items in sorted(candidates.items()):
        items_sorted = sorted(items, key=lambda x: (not x[0], x[1].name))
        chosen = items_sorted[0][1]
        selected[num] = chosen
        if len(items) > 1:
            duplicates.append(
                {
                    "lesson": num,
                    "chosen": str(chosen.relative_to(pdf_root)),
                    "all": [str(x[1].relative_to(pdf_root)) for x in items],
                }
            )
    return selected, duplicates


def darken_for_ocr(rgb_img: Image.Image) -> Image.Image:
    """
    Convert RGB crop to high-contrast smooth grayscale:
    make saturated red/dark-blue text crisp dark while preserving anti-aliasing,
    and keep light background/watermarks clean white.
    """
    # Using min(R, G, B) makes pure red (255, 0, 0) become 0 (pure black!),
    # black (0, 0, 0) stay 0, and white (255, 255, 255) stay 255!
    r, g, b = rgb_img.split()
    from PIL import ImageChops

    min_rg = ImageChops.darker(r, g)
    dark = ImageChops.darker(min_rg, b)
    # Gently lift very light watermark pixels (>215) to 255
    return dark.point(lambda p: 255 if p > 215 else p)


def render_clean_crop(
    page: pymupdf.Page,
    rect: pymupdf.Rect,
    dpi: int = 350,
    mask_rects: list[pymupdf.Rect] | None = None,
    border_lines: list[pymupdf.Rect] | None = None,
    pad: int = 24,
) -> tuple[Image.Image, float]:
    """Render a region at high DPI, erase borders & footers, and pad with white margin."""
    clipped = rect & page.rect
    scale = dpi / 72.0
    if clipped.is_empty or clipped.width < 5 or clipped.height < 5:
        return Image.new("L", (40, 40), 255), scale

    pix = page.get_pixmap(dpi=dpi, clip=clipped, alpha=False)
    rgb = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
    img = darken_for_ocr(rgb)
    draw = ImageDraw.Draw(img)

    if mask_rects:
        for mr in mask_rects:
            inter = mr & clipped
            if not inter.is_empty:
                x0 = max(0, (inter.x0 - clipped.x0) * scale - 2)
                y0 = max(0, (inter.y0 - clipped.y0) * scale - 2)
                x1 = min(img.width, (inter.x1 - clipped.x0) * scale + 2)
                y1 = min(img.height, (inter.y1 - clipped.y0) * scale + 2)
                draw.rectangle([x0, y0, x1, y1], fill=255)

    if border_lines:
        for bl in border_lines:
            inter = bl & clipped
            if not inter.is_empty:
                x0 = max(0, (inter.x0 - clipped.x0) * scale - 4)
                y0 = max(0, (inter.y0 - clipped.y0) * scale - 4)
                x1 = min(img.width, (inter.x1 - clipped.x0) * scale + 4)
                y1 = min(img.height, (inter.y1 - clipped.y0) * scale + 4)
                draw.rectangle([x0, y0, x1, y1], fill=255)

    if pad > 0:
        img = ImageOps.expand(img, border=pad, fill=255)

    return img, scale


def get_footer_rects(page: pymupdf.Page) -> tuple[list[pymupdf.Rect], float]:
    pw, ph = page.rect.width, page.rect.height
    footer_rects: list[pymupdf.Rect] = []
    # Only clamp safe_bottom when a full-width centered footer watermark (like FACEBOOK PAGE) sits below the content
    safe_bottom = ph
    d = page.get_text("dict")
    for b in d.get("blocks", []):
        for l in b.get("lines", []):
            for s in l.get("spans", []):
                t = s.get("text", "").strip()
                r = pymupdf.Rect(s["bbox"])
                if not t:
                    continue
                if is_footer_text(t) or (r.y0 > ph * 0.85 and is_grey_watermark(s.get("color", 0))):
                    footer_rects.append(r)
                    if r.y0 > ph * 0.90 and (r.x0 < pw * 0.65 and r.x1 > pw * 0.35):
                        safe_bottom = min(safe_bottom, r.y0 - 1)
    return footer_rects, safe_bottom


def get_border_lines(page: pymupdf.Page) -> list[pymupdf.Rect]:
    """Collect thin horizontal/vertical table border lines from PDF vector drawings."""
    pw, ph = page.rect.width, page.rect.height
    lines: list[pymupdf.Rect] = []
    for d in page.get_drawings():
        r = pymupdf.Rect(d["rect"])
        # Ignore full-page background rectangle
        if r.width > pw * 0.92 and r.height > ph * 0.92:
            continue
        if (r.width > 120 and r.height <= 4) or (r.height > 60 and r.width <= 4):
            lines.append(r)
    return lines


def detect_glossary_boxes(page: pymupdf.Page, safe_bottom: float) -> list[tuple[pymupdf.Rect, float | None]]:
    """
    Detect one or more boxed glossary regions from PDF drawings (either single Rects
    or groups of horizontal+vertical lines, merging split half-width border lines),
    returning (box_rect, mid_divider_x).
    """
    pw, ph = page.rect.width, page.rect.height
    raw_rects: list[pymupdf.Rect] = []
    raw_h_lines: list[pymupdf.Rect] = []
    v_lines: list[pymupdf.Rect] = []

    for d in page.get_drawings():
        r = pymupdf.Rect(d["rect"])
        if r.width > pw * 0.92 and r.height > ph * 0.92:
            continue
        if r.width > pw * 0.55 and 55 < r.height < ph * 0.65:
            raw_rects.append(r)
        elif r.width > pw * 0.25 and r.height <= 4 and r.y0 > 60:
            raw_h_lines.append(r)
        elif r.height > 55 and r.width <= 4:
            v_lines.append(r)

    # Merge collinear horizontal segments on the same Y (e.g., left-half + right-half borders in VT_03)
    raw_h_lines.sort(key=lambda r: (round(r.y0, 1), r.x0))
    h_lines: list[pymupdf.Rect] = []
    for hr in raw_h_lines:
        if h_lines and abs(hr.y0 - h_lines[-1].y0) < 2.5 and (hr.x0 - h_lines[-1].x1) < 15:
            h_lines[-1] = h_lines[-1] | hr
        else:
            h_lines.append(hr)
    h_lines = [r for r in h_lines if r.width > pw * 0.55]

    boxes: list[tuple[pymupdf.Rect, float | None]] = []

    # Pair horizontal lines that share vertical span with left/right borders
    h_lines.sort(key=lambda r: r.y0)
    used_h = set()
    for i, top in enumerate(h_lines):
        if i in used_h:
            continue
        for j in range(i + 1, len(h_lines)):
            if j in used_h:
                continue
            bot = h_lines[j]
            if abs(top.x0 - bot.x0) < 25 and abs(top.x1 - bot.x1) < 25 and 55 < (bot.y0 - top.y0) < ph * 0.65:
                box = pymupdf.Rect(min(top.x0, bot.x0), top.y0, max(top.x1, bot.x1), min(bot.y1, safe_bottom))
                # Check if an interior vertical divider line exists inside this box
                mids = [
                    v.x0
                    for v in v_lines
                    if box.x0 + 60 < v.x0 < box.x1 - 60 and v.y0 <= box.y0 + 15 and v.y1 >= box.y1 - 15
                ]
                mid_x = mids[0] if mids else None
                boxes.append((box, mid_x))
                used_h.add(i)
                used_h.add(j)
                break

    if not boxes and h_lines and len(v_lines) >= 2:
        # Handle slides where bottom horizontal border sits below page height (e.g. 224.pdf)
        top = min(h_lines, key=lambda r: r.y0)
        box_v = [v for v in v_lines if abs(v.y0 - top.y0) < 20 or v.y0 <= top.y0 + 10]
        if len(box_v) >= 2:
            left_x = min(v.x0 for v in box_v)
            right_x = max(v.x1 for v in box_v)
            if right_x - left_x > pw * 0.55:
                box = pymupdf.Rect(left_x, top.y0, right_x, safe_bottom)
                mids = [v.x0 for v in box_v if box.x0 + 60 < v.x0 < box.x1 - 60]
                boxes.append((box, mids[0] if mids else None))

    if not boxes and raw_rects:
        for r in raw_rects:
            # Skip outer half-slide layout frames like (36, 36, 756, 306) and (36, 306, 756, 576)
            is_outer_half_frame = (
                abs(r.x0 - 36) < 4
                and abs(r.x1 - (pw - 36)) < 4
                and (abs(r.y0 - 36) < 4 or abs(r.y1 - (ph - 36)) < 4)
            )
            if is_outer_half_frame:
                continue
            box = pymupdf.Rect(r.x0, r.y0, r.x1, min(r.y1, safe_bottom))
            mids = [
                v.x0
                for v in v_lines
                if box.x0 + 60 < v.x0 < box.x1 - 60 and v.y0 <= box.y0 + 15 and v.y1 >= box.y1 - 15
            ]
            boxes.append((box, mids[0] if mids else None))

    boxes.sort(key=lambda b: b[0].y0)
    return boxes


LATIN_FONTS = ("Arial", "Calibri", "Times")


def is_latin_font(font_name: str) -> bool:
    return bool(font_name) and font_name.startswith(LATIN_FONTS)


def is_latin_char(ch: str) -> bool:
    return ("A" <= ch <= "Z") or ("a" <= ch <= "z") or (
        ch.isalpha() and "LATIN" in unicodedata.name(ch, "")
    )


def extract_ascii_spans(page: pymupdf.Page, clip: pymupdf.Rect) -> list[dict]:
    """Extract English/Latin spans (including accented Latin like Façade & alphanumerics like G7), merging phrases."""
    candidates: list[dict] = []
    d = page.get_text("dict", clip=clip)
    for b in d.get("blocks", []):
        for l in b.get("lines", []):
            for s in l.get("spans", []):
                t = s.get("text", "")
                if not t.strip() or is_footer_text(t):
                    continue
                stripped = t.strip()
                fn = s.get("font", "")
                has_bn = any("\u0980" <= ch <= "\u09ff" for ch in stripped)
                if has_bn:
                    continue
                clean = re.sub(r"[\s=–—\-:,.;!?()]+$", "", stripped)
                clean = re.sub(r"^[\s=–—\-:,.;!?()]+", "", clean)
                if not clean:
                    continue
                latin_cnt = sum(1 for ch in clean if is_latin_char(ch))
                digit_cnt = sum(1 for ch in clean if ch.isdigit())
                is_word = (
                    (is_latin_font(fn) or all(ord(ch) < 128 for ch in clean))
                    and (latin_cnt >= 2 or (latin_cnt >= 1 and digit_cnt >= 1))
                )
                is_prefix_num = is_latin_font(fn) and clean.isdigit() and len(clean) <= 3
                if is_word or is_prefix_num:
                    candidates.append(
                        {
                            "text": clean,
                            "raw": stripped,
                            "bbox": pymupdf.Rect(s["bbox"]),
                            "is_red": is_red(s.get("color", 0)),
                            "is_prefix_num": is_prefix_num,
                        }
                    )

    candidates.sort(key=lambda sp: (round(sp["bbox"].y0, 1), sp["bbox"].x0))
    # Keep prefix numbers only when adjacent to a real Latin word on the same line (e.g. "3 idiots")
    raw: list[dict] = []
    for idx, sp in enumerate(candidates):
        if sp["is_prefix_num"]:
            nxt = candidates[idx + 1] if idx + 1 < len(candidates) else None
            if (
                nxt
                and not nxt["is_prefix_num"]
                and abs(nxt["bbox"].y0 - sp["bbox"].y0) < 6
                and 0 <= (nxt["bbox"].x0 - sp["bbox"].x1) <= 14
            ):
                sp["is_red"] = nxt["is_red"]
                raw.append(sp)
        else:
            raw.append(sp)

    merged: list[dict] = []
    for sp in raw:
        if (
            merged
            and sp["is_red"] == merged[-1]["is_red"]
            and abs(sp["bbox"].y0 - merged[-1]["bbox"].y0) < 6
            and 0 <= (sp["bbox"].x0 - merged[-1]["bbox"].x1) <= 14
        ):
            merged[-1]["text"] = f"{merged[-1]['text']} {sp['text']}"
            merged[-1]["raw"] = f"{merged[-1]['raw']} {sp['raw']}"
            merged[-1]["bbox"] = merged[-1]["bbox"] | sp["bbox"]
        else:
            merged.append(sp)
    return merged


def collect_pymupdf_bn_lines(page: pymupdf.Page, clip: pymupdf.Rect) -> list[pymupdf.Rect]:
    """Collect visual text line bounding boxes inside `clip` that contain non-ASCII (Bengali) spans."""
    raw_lines: list[pymupdf.Rect] = []
    d = page.get_text("dict", clip=clip)
    for b in d.get("blocks", []):
        for l in b.get("lines", []):
            spans = l.get("spans", [])
            txt = "".join(s.get("text", "") for s in spans).strip()
            if not txt or is_footer_text(txt):
                continue
            r = pymupdf.Rect(l["bbox"]) & clip
            if r.is_empty or r.height < 6 or r.width < 8:
                continue
            if any(not is_latin_font(s.get("font", "")) for s in spans if s.get("text", "").strip()):
                raw_lines.append(r)
    raw_lines.sort(key=lambda r: r.y0)
    merged: list[pymupdf.Rect] = []
    for r in raw_lines:
        if merged and abs(r.y0 - merged[-1].y0) < 8 and abs(r.y1 - merged[-1].y1) < 10:
            merged[-1] = merged[-1] | r
        else:
            merged.append(r)
    return merged


def collect_pymupdf_ascii_numbers(page: pymupdf.Page, clip: pymupdf.Rect) -> set[str]:
    """Collect genuine ASCII multi-digit strings present in vector text so OCR noise digits can be dropped."""
    nums: set[str] = set()
    d = page.get_text("dict", clip=clip)
    for b in d.get("blocks", []):
        for l in b.get("lines", []):
            for s in l.get("spans", []):
                if is_latin_font(s.get("font", "")):
                    for m in re.findall(r"[0-9][0-9,.\-]{2,}", s.get("text", "")):
                        nums.add(re.sub(r"[^0-9]", "", m))
    return nums


def ocr_story_fused(
    page: pymupdf.Page,
    clip: pymupdf.Rect,
    footer_rects: list[pymupdf.Rect],
    border_lines: list[pymupdf.Rect],
) -> str:
    """
    OCR the Bengali story at 350 DPI using lang='ben', fusing exact English spans
    from PyMuPDF, suppressing wide OCR digit hallucinations overlapping English words,
    and recovering any trailing line dropped by --psm 6 via per-line --psm 7 OCR.
    """
    pad = 24
    img, scale = render_clean_crop(
        page, clip, dpi=350, mask_rects=footer_rects, border_lines=border_lines, pad=pad
    )
    eng_spans = extract_ascii_spans(page, clip)
    valid_ascii_nums = collect_pymupdf_ascii_numbers(page, clip)
    bn_lines = collect_pymupdf_bn_lines(page, clip)

    px_spans = []
    for sp in eng_spans:
        r = sp["bbox"]
        text_fmt = f"**{sp['text']}**" if sp["is_red"] else sp["text"]
        m_punct = re.search(r"([.,;!?]+)$", sp["raw"])
        if m_punct:
            text_fmt += m_punct.group(1)
        px_spans.append(
            {
                "x0": (r.x0 - clip.x0) * scale + pad,
                "y0": (r.y0 - clip.y0) * scale + pad,
                "x1": (r.x1 - clip.x0) * scale + pad,
                "y1": (r.y1 - clip.y0) * scale + pad,
                "text": text_fmt,
                "used": False,
            }
        )

    def process_ocr_data(data: dict, off_x: int = 0, off_y: int = 0) -> list[tuple[float, float, float, str]]:
        out: list[tuple[float, float, float, str]] = []
        for i, raw_txt in enumerate(data["text"]):
            t = raw_txt.strip()
            if not t:
                continue
            x = data["left"][i] + off_x
            y = data["top"][i] + off_y
            w = data["width"][i]
            h = data["height"][i]
            cx, cy = x + w / 2.0, y + h / 2.0

            matched = None
            for sp in px_spans:
                if (sp["x0"] - 8 <= cx <= sp["x1"] + 8) and (sp["y0"] - 8 <= cy <= sp["y1"] + 8):
                    matched = sp
                    break

            if matched:
                if not matched["used"]:
                    matched["used"] = True
                    out.append((matched["y0"], matched["y1"], matched["x0"], matched["text"]))
                continue

            # Check box overlap with any English span to suppress wide hallucinated digit tokens
            # (e.g. "9856917.", "01170", "491০০") or recover fused trailing Bengali ("£৬1০টকরার")
            overlapped = None
            for sp in px_spans:
                ix = max(0.0, min(float(x + w), sp["x1"] + 6.0) - max(float(x), sp["x0"] - 6.0))
                iy = max(0.0, min(float(y + h), sp["y1"] + 6.0) - max(float(y), sp["y0"] - 6.0))
                sp_w = max(1.0, sp["x1"] - sp["x0"])
                sp_h = max(1.0, sp["y1"] - sp["y0"])
                if iy >= 0.4 * min(float(h), sp_h) and ix >= 0.35 * min(float(w), sp_w):
                    overlapped = sp
                    break

            if overlapped is not None:
                has_bn_letters = bool(re.search(r"[\u0985-\u09b9\u09dc-\u09df]", t))
                if not has_bn_letters:
                    if not overlapped["used"]:
                        overlapped["used"] = True
                        out.append((overlapped["y0"], overlapped["y1"], overlapped["x0"], overlapped["text"]))
                    continue
                if re.search(r"[0-9£$/|]|^[^\u0980-\u09ff]+", t):
                    if not overlapped["used"]:
                        overlapped["used"] = True
                        out.append((overlapped["y0"], overlapped["y1"], overlapped["x0"], overlapped["text"]))
                    # Recover any genuine Bengali word immediately right of the overlapped English span
                    if off_x == 0 and off_y == 0 and x + w > overlapped["x1"] + 16:
                        cx0 = max(0, int(overlapped["x1"] + 2))
                        cy0 = max(0, int(y - 4))
                        cx1 = min(img.width, int(x + w + 8))
                        cy1 = min(img.height, int(y + h + 4))
                        if cx1 - cx0 > 12 and cy1 - cy0 > 10:
                            tail_crop = ImageOps.expand(img.crop((cx0, cy0, cx1, cy1)), border=12, fill=255)
                            tail_data = pytesseract.image_to_data(
                                tail_crop, lang="ben", config="--psm 7 --oem 1", output_type=Output.DICT
                            )
                            for tj, t_raw in enumerate(tail_data["text"]):
                                tt = t_raw.strip()
                                if not tt or not re.search(r"[\u0985-\u09b9\u09dc-\u09df]", tt):
                                    continue
                                tx = tail_data["left"][tj] - 12 + cx0
                                ty = tail_data["top"][tj] - 12 + cy0
                                tw, th = tail_data["width"][tj], tail_data["height"][tj]
                                out.append((ty, ty + th, tx, tt))
                    continue

            # Drop pure ASCII noise hallucinated by Bengali model
            if all(ord(ch) < 128 for ch in t) and not re.fullmatch(r"[0-9.,!?—\-–]+", t):
                continue

            # Drop standalone 5+ ASCII-digit hallucinations not present in vector text (e.g. 6116159, 156191919)
            digits_only = re.sub(r"[^0-9]", "", t)
            if len(digits_only) >= 5 and digits_only not in valid_ascii_nums:
                continue

            out.append((y, y + h, x, t))
        return out

    data = pytesseract.image_to_data(
        img, lang="ben", config="--psm 6 --oem 1", output_type=Output.DICT
    )
    tokens = process_ocr_data(data)

    # Recover any Bengali line (commonly short bottom lines) skipped by --psm 6
    bn_tok_cys = [(t0 + t1) / 2.0 for t0, t1, _, txt in tokens if re.search(r"[\u0980-\u09ff]", txt)]
    for idx_lr, lr in enumerate(bn_lines):
        py0 = (lr.y0 - clip.y0) * scale + pad
        py1 = (lr.y1 - clip.y0) * scale + pad
        has_bn_tok = any(py0 - 14 <= cy <= py1 + 14 for cy in bn_tok_cys)
        if not has_bn_tok:
            top_ctx = bn_lines[max(0, idx_lr - 2)].y0 - 6
            sub_clip = pymupdf.Rect(clip.x0, max(clip.y0, top_ctx), clip.x1, min(clip.y1, lr.y1 + 6))
            for fb_dpi, fb_psm in [(200, 6), (250, 11), (300, 3)]:
                sub_pad = 40
                sub_img, sub_scale = render_clean_crop(
                    page, sub_clip, dpi=fb_dpi, mask_rects=footer_rects, border_lines=border_lines, pad=sub_pad
                )
                ldata = pytesseract.image_to_data(
                    sub_img, lang="ben", config=f"--psm {fb_psm} --oem 1", output_type=Output.DICT
                )
                ratio = scale / sub_scale
                off_x = int(round((sub_clip.x0 - clip.x0) * scale + pad - sub_pad * ratio))
                off_y = int(round((sub_clip.y0 - clip.y0) * scale + pad - sub_pad * ratio))
                scaled_data = {
                    "text": ldata["text"],
                    "left": [int(round(v * ratio)) for v in ldata["left"]],
                    "top": [int(round(v * ratio)) for v in ldata["top"]],
                    "width": [int(round(v * ratio)) for v in ldata["width"]],
                    "height": [int(round(v * ratio)) for v in ldata["height"]],
                }
                candidates = process_ocr_data(scaled_data, off_x=off_x, off_y=off_y)
                extra = [
                    tok for tok in candidates
                    if py0 - 8 <= (tok[0] + tok[1]) / 2.0 <= py1 + 10
                ]
                if any(re.search(r"[\u0980-\u09ff]", tok[3]) for tok in extra):
                    tokens.extend(extra)
                    bn_tok_cys.extend([(t[0] + t[1]) / 2.0 for t in extra if re.search(r"[\u0980-\u09ff]", t[3])])
                    break

    for sp in px_spans:
        if not sp["used"]:
            tokens.append((sp["y0"], sp["y1"], sp["x0"], sp["text"]))

    if not tokens:
        return ""

    # Assign tokens to PyMuPDF visual line bands so tall & short words never split across lines
    if bn_lines:
        band_cys = [(((lr.y0 + lr.y1) / 2.0) - clip.y0) * scale + pad for lr in bn_lines]
        band_buckets: dict[int, list[tuple[float, float, float, str]]] = {i: [] for i in range(len(band_cys))}
        unmatched: list[tuple[float, float, float, str]] = []
        min_pitch = min((band_cys[i + 1] - band_cys[i] for i in range(len(band_cys) - 1)), default=80.0)
        tol = max(36.0, min_pitch * 0.65)
        for it in tokens:
            cy = (it[0] + it[1]) / 2.0
            best_i = min(range(len(band_cys)), key=lambda idx: abs(cy - band_cys[idx]))
            if abs(cy - band_cys[best_i]) <= tol:
                band_buckets[best_i].append(it)
            else:
                unmatched.append(it)
        lines: list[dict] = [{"cy": band_cys[i], "items": band_buckets[i]} for i in range(len(band_cys)) if band_buckets[i]]
        for it in unmatched:
            cy = (it[0] + it[1]) / 2.0
            lines.append({"cy": cy, "items": [it]})
        lines.sort(key=lambda ln: ln["cy"])
    else:
        tokens.sort(key=lambda it: ((it[0] + it[1]) / 2, it[2]))
        lines = []
        for it in tokens:
            cy = (it[0] + it[1]) / 2
            if not lines or abs(cy - lines[-1]["cy"]) > 48:
                lines.append({"cy": cy, "items": [it]})
            else:
                lines[-1]["items"].append(it)

    joined_lines = []
    for ln in lines:
        ln["items"].sort(key=lambda it: it[2])
        line_str = " ".join(it[3] for it in ln["items"])
        line_str = re.sub(r"\s+([.,;!?।])", r"\1", line_str)
        joined_lines.append(line_str)

    return " ".join(joined_lines).strip()


def ocr_glossary_entry(
    page: pymupdf.Page,
    entry_rect: pymupdf.Rect,
    word_rect: pymupdf.Rect,
    word_text: str,
    footer_rects: list[pymupdf.Rect],
    border_lines: list[pymupdf.Rect],
) -> VocabEntry:
    """
    Keep the English headword unmasked in the high-contrast padded grayscale crop so
    Tesseract keeps line continuity, then filter out tokens overlapping `word_rect`.
    """
    pad = 24
    img, scale = render_clean_crop(
        page, entry_rect, dpi=350, mask_rects=footer_rects, border_lines=border_lines, pad=pad
    )

    wx0 = (word_rect.x0 - entry_rect.x0) * scale + pad
    wy0 = (word_rect.y0 - entry_rect.y0) * scale + pad
    wx1 = (word_rect.x1 - entry_rect.x0) * scale + pad
    wy1 = (word_rect.y1 - entry_rect.y0) * scale + pad

    data = pytesseract.image_to_data(
        img, lang="ben", config="--psm 6 --oem 1", output_type=Output.DICT
    )

    kept_tokens: list[tuple[float, float, float, str]] = []
    for i, raw_txt in enumerate(data["text"]):
        t = raw_txt.strip()
        if not t:
            continue
        x, y, w, h = data["left"][i], data["top"][i], data["width"][i], data["height"][i]
        cx, cy = x + w / 2.0, y + h / 2.0
        # Drop tokens belonging to the English headword itself
        if (wx0 - 8 <= cx <= wx1 + 8) and (wy0 - 6 <= cy <= wy1 + 6):
            continue
        kept_tokens.append((y, y + h, x, t))

    kept_tokens.sort(key=lambda it: ((it[0] + it[1]) / 2.0, it[2]))
    g_lines: list[dict] = []
    for it in kept_tokens:
        cy = (it[0] + it[1]) / 2.0
        if not g_lines or abs(cy - g_lines[-1]["cy"]) > 24:
            g_lines.append({"cy": cy, "items": [it]})
        else:
            g_lines[-1]["items"].append(it)
    ordered_words = []
    for gl in g_lines:
        gl["items"].sort(key=lambda it: it[2])
        ordered_words.extend(it[3] for it in gl["items"])
    joined = " ".join(ordered_words).strip()
    joined = re.sub(r"^[\s\-–—=:|]+", "", joined).strip()

    pron = "—"
    meaning = joined

    m = re.match(r"^\(([^)]+)\)\s*[-–—=:]?\s*(.*)$", joined)
    if m:
        pron = m.group(1).strip() or "—"
        meaning = m.group(2).strip()
    else:
        # Handle slight OCR drop of opening/closing paren when first token looks like pronunciation before '-'
        m2 = re.match(r"^\(?([^()\-–—=]{2,35})\)?\s*[-–—=:]+\s*(.+)$", joined)
        if m2 and ("(" in joined[:3] or ")" in m2.group(1)):
            pron = m2.group(1).replace(")", "").replace("(", "").strip() or "—"
            meaning = m2.group(2).strip()
        else:
            meaning = re.sub(r"^[-–—=:]+\s*", "", joined).strip()

    pron = re.sub(r"[|]+", "", pron).strip() or "—"
    meaning = re.sub(r"[|]+", "", meaning).strip()
    return VocabEntry(word=word_text, pronunciation=pron, meaning=meaning)


def extract_vocab_from_box(
    page: pymupdf.Page,
    gloss_rect: pymupdf.Rect,
    mid_x: float | None,
    all_red: list[dict],
    safe_bottom: float,
    footer_rects: list[pymupdf.Rect],
    border_lines: list[pymupdf.Rect],
) -> list[VocabEntry]:
    """
    OCR each glossary column once at 350 DPI with `image_to_data` (preserving full-column
    baseline/font context and running 6x faster), then assign OCR lines to each PyMuPDF
    headword by vertical position.
    """
    gloss_words = [
        sp
        for sp in all_red
        if sp["bbox"].y0 >= gloss_rect.y0 - 4 and sp["bbox"].y1 <= gloss_rect.y1 + 4
    ]
    if not gloss_words:
        return []

    split_x = mid_x if mid_x is not None else (gloss_rect.x0 + gloss_rect.x1) / 2.0
    left_all = [sp for sp in gloss_words if sp["bbox"].x0 < split_x - 6]
    right_all = [sp for sp in gloss_words if sp["bbox"].x0 >= split_x - 6]

    # Only red English spans starting near a column's left margin are glossary headwords
    # (ignores inline red words inside definitions like "একজন Immigrant)" in VT-224).
    def filter_headwords(spans):
        if not spans:
            return []
        min_x = min(sp["bbox"].x0 for sp in spans)
        return sorted(
            [sp for sp in spans if sp["bbox"].x0 <= min_x + 28],
            key=lambda sp: sp["bbox"].y0,
        )

    left_words = filter_headwords(left_all)
    right_words = filter_headwords(right_all)

    if left_words and right_words:
        cols = [
            (gloss_rect.x0 + 2, split_x - 2, left_words),
            (split_x + 2, gloss_rect.x1 - 2, right_words),
        ]
    else:
        cols = [
            (
                gloss_rect.x0 + 2,
                gloss_rect.x1 - 2,
                sorted(gloss_words, key=lambda sp: sp["bbox"].y0),
            )
        ]

    pad = 24
    vocab: list[VocabEntry] = []
    for cx0, cx1, col_words in cols:
        col_rect = pymupdf.Rect(cx0, max(0, gloss_rect.y0 - 2), cx1, min(gloss_rect.y1 + 3, safe_bottom))
        img, scale = render_clean_crop(
            page, col_rect, dpi=350, mask_rects=footer_rects, border_lines=border_lines, pad=pad
        )
        data = pytesseract.image_to_data(
            img, lang="ben", config="--psm 6 --oem 1", output_type=Output.DICT
        )

        # Build pixel bounding boxes for each English headword in this column
        word_boxes = []
        for ge in col_words:
            r = ge["bbox"]
            word_boxes.append(
                {
                    "word": ge["text"],
                    "wx0": (r.x0 - col_rect.x0) * scale + pad,
                    "wy0": (r.y0 - col_rect.y0) * scale + pad,
                    "wx1": (r.x1 - col_rect.x0) * scale + pad,
                    "wy1": (r.y1 - col_rect.y0) * scale + pad,
                    "lines": [],
                }
            )

        # Group non-headword tokens using Tesseract's native (block, par, line) segmentation
        line_groups: dict[tuple[int, int, int], list[tuple[float, float, float, str]]] = {}
        for i, raw_txt in enumerate(data["text"]):
            t = raw_txt.strip()
            if not t:
                continue
            x, y, w, h = data["left"][i], data["top"][i], data["width"][i], data["height"][i]
            cx, cy = x + w / 2.0, y + h / 2.0

            in_headword = False
            for wb in word_boxes:
                if (wb["wx0"] - 10 <= cx <= wb["wx1"] + 10) and (wb["wy0"] - 6 <= cy <= wb["wy1"] + 6):
                    in_headword = True
                    break
            if in_headword:
                continue

            if all(ord(ch) < 128 for ch in t) and not re.fullmatch(r"[\(\)\[\],.;:?!—\-–/]+", t):
                continue

            lkey = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
            line_groups.setdefault(lkey, []).append((y, y + h, x, t))

        col_lines: list[dict] = []
        for items in line_groups.values():
            # Use median vertical midpoint so tall punctuation/noise doesn't skew line center
            cys = sorted((it[0] + it[1]) / 2.0 for it in items)
            med_cy = cys[len(cys) // 2]
            col_lines.append({"cy": med_cy, "items": items})
        col_lines.sort(key=lambda ln: ln["cy"])

        # Anchor each OCR line to the closest headword baseline (<= 55px at 350 DPI) or preceding wrapped entry
        for ln in col_lines:
            ln_cy = ln["cy"]
            best_idx = 0
            best_dist = 1e9
            for idx, wb in enumerate(word_boxes):
                wb_cy = (wb["wy0"] + wb["wy1"]) / 2.0
                dist = abs(ln_cy - wb_cy)
                if dist <= 55 and dist < best_dist:
                    best_dist = dist
                    best_idx = idx
            if best_dist == 1e9:
                for idx, wb in enumerate(word_boxes):
                    wb_cy = (wb["wy0"] + wb["wy1"]) / 2.0
                    if wb_cy <= ln_cy + 40:
                        best_idx = idx
            ln["items"].sort(key=lambda it: it[2])
            word_boxes[best_idx]["lines"].append(ln)

        for idx_wb, wb in enumerate(word_boxes):
            wb["lines"].sort(key=lambda gl: gl["cy"])
            ordered_words = [it[3] for gl in wb["lines"] for it in gl["items"]]
            joined = " ".join(ordered_words).strip()
            joined = re.sub(r"^[\s\-–—=:|]+", "", joined).strip()

            def parse_pron_meaning(raw_joined: str) -> tuple[str, str]:
                cleaned = re.sub(r"^[^()\u0980-\u09ff]{1,22}\(", "(", raw_joined.strip())
                cleaned = re.sub(r"^\(\s*\)\s*[-–—=:]*\s*", "", cleaned).strip()
                p_out = "—"
                m_out = cleaned
                mm = re.match(r"^\(([^)]+)\)\s*[-–—=:,।]?\s*(.*)$", cleaned)
                if mm:
                    p_out = mm.group(1).strip() or "—"
                    m_out = mm.group(2).strip()
                else:
                    mm2 = re.match(r"^[\(\[]?\s*([^\(\)\[\]\-–—।,]{2,35})\s*[\)\]]\s*[-–—=:,।]*\s*(.+)$", cleaned)
                    if mm2:
                        p_out = mm2.group(1).strip() or "—"
                        m_out = mm2.group(2).strip()
                    else:
                        mm3 = re.match(r"^\(\s*([^\(\)।]{2,30})\s*[।.]\s*[-–—=]*\s*(.+)$", cleaned)
                        if mm3:
                            p_out = mm3.group(1).strip() or "—"
                            m_out = mm3.group(2).strip()
                        else:
                            m_out = re.sub(r"^[\(\[]?\s*[-–—=:]+\s*", "", cleaned).strip()
                p_out = re.sub(r"[|_]+", "", p_out).strip(" .:-–—()") or "—"
                m_out = re.sub(r"[|_]+", "", m_out).strip(" .:-–—")
                m_out = re.sub(r"\s+", " ", m_out).strip()
                return p_out, m_out

            pron, meaning = parse_pron_meaning(joined)

            # Fallback per-row OCR (trying 250/11, 200/6, 350/6 with whiteout on the English headword) if meaning was dropped
            if len(meaning) < 2 and idx_wb < len(col_words):
                row_y0 = max(col_rect.y0, col_words[idx_wb]["bbox"].y0 - 4)
                row_y1 = (
                    min(col_rect.y1, col_words[idx_wb + 1]["bbox"].y0 - 1)
                    if idx_wb + 1 < len(col_words)
                    else col_rect.y1
                )
                if row_y1 - row_y0 >= 10:
                    row_rect = pymupdf.Rect(cx0, row_y0, cx1, row_y1)
                    wr = col_words[idx_wb]["bbox"]
                    masks = footer_rects + [pymupdf.Rect(wr.x0 - 1, wr.y0 - 1, wr.x1 + 1, wr.y1 + 1)]
                    for fb_dpi, fb_psm in [(250, 11), (200, 6), (350, 6)]:
                        r_img, _ = render_clean_crop(
                            page, row_rect, dpi=fb_dpi, mask_rects=masks, border_lines=border_lines, pad=36
                        )
                        r_txt = pytesseract.image_to_string(r_img, lang="ben", config=f"--psm {fb_psm} --oem 1")
                        r_clean = " ".join(
                            tok for tok in r_txt.split()
                            if not (all(ord(c) < 128 for c in tok) and not re.fullmatch(r"[\(\)\[\],.;:?!—\-–/]+", tok))
                        )
                        r_clean = re.sub(r"^[\s\-–—=:|]+", "", r_clean).strip()
                        rp, rm = parse_pron_meaning(r_clean)
                        if len(rm) >= 2:
                            if pron == "—" and rp != "—":
                                pron = rp
                            meaning = rm
                            break

            vocab.append(VocabEntry(word=wb["word"], pronunciation=pron, meaning=meaning))

    return vocab


def split_story_and_glossary(page: pymupdf.Page) -> list[StorySection]:
    pw, ph = page.rect.width, page.rect.height
    footer_rects, safe_bottom = get_footer_rects(page)
    border_lines = get_border_lines(page)
    content_rect = pymupdf.Rect(0, 0, pw, safe_bottom)

    all_red = [sp for sp in extract_ascii_spans(page, content_rect) if sp["is_red"]]
    if not all_red:
        return []

    boxes = detect_glossary_boxes(page, safe_bottom)

    # Case 1a: Portrait page with 2+ boxed glossaries (e.g., VT_03.pdf)
    if ph > pw and len(boxes) >= 2:
        sections: list[StorySection] = []
        prev_y = 0.0
        for gloss_rect, mid_x in boxes:
            story_rect = pymupdf.Rect(0, prev_y, pw, gloss_rect.y0 - 1)
            story_text = ocr_story_fused(page, story_rect, footer_rects, border_lines)
            vocab = extract_vocab_from_box(
                page, gloss_rect, mid_x, all_red, safe_bottom, footer_rects, border_lines
            )
            sections.append(StorySection(story=story_text, vocab=vocab))
            prev_y = gloss_rect.y1 + 2
        return sections

    # Case 1b: Portrait early PDFs without boxes (like 01.pdf, 02.pdf) with 2 stories stacked
    if ph > pw:
        d = page.get_text("dict", clip=content_rect)
        blocks_sorted = sorted(
            [b for b in d.get("blocks", []) if b.get("type") == 0],
            key=lambda b: b["bbox"][1],
        )
        merged_paras: list[tuple[pymupdf.Rect, int]] = []
        for b in blocks_sorted:
            r = pymupdf.Rect(b["bbox"])
            txt = " ".join(s["text"] for l in b.get("lines", []) for s in l.get("spans", []))
            spans0 = [s for l in b.get("lines", []) for s in l.get("spans", [])]
            is_gloss_row = bool(
                spans0
                and is_red(spans0[0].get("color", 0))
                and re.match(r"^[A-Za-z][A-Za-z\s'\-]{1,30}\s*(\(|[=–\-]\s)", txt.strip())
            )
            if r.width > pw * 0.55:
                if merged_paras and (r.y0 - merged_paras[-1][0].y1) <= 18:
                    merged_paras[-1] = (merged_paras[-1][0] | r, merged_paras[-1][1] + len(txt))
                else:
                    merged_paras.append((r, len(txt)))
            elif (
                merged_paras
                and not is_gloss_row
                and 0 <= (r.y0 - merged_paras[-1][0].y1) <= 14
                and r.x0 <= merged_paras[-1][0].x0 + 25
            ):
                merged_paras[-1] = (merged_paras[-1][0] | r, merged_paras[-1][1] + len(txt))
        para_blocks = [r for r, tot in merged_paras if tot > 120]

        if len(para_blocks) >= 2:
            sections: list[StorySection] = []
            for idx, pb in enumerate(para_blocks):
                y_start = max(0, pb.y0 - 3)
                y_next = para_blocks[idx + 1].y0 - 6 if idx + 1 < len(para_blocks) else safe_bottom

                matching_box = next(
                    ((b, m) for b, m in boxes if b.y0 >= pb.y1 - 8 and b.y1 <= y_next + 12),
                    None,
                )
                if matching_box:
                    gloss_rect, mid_x = matching_box
                    y_story_end = gloss_rect.y0 - 1
                else:
                    y_story_end = pb.y1 + 4
                    gloss_rect = pymupdf.Rect(0, y_story_end, pw, y_next)
                    mid_x = None

                story_rect = pymupdf.Rect(0, y_start, pw, y_story_end)
                story_text = ocr_story_fused(page, story_rect, footer_rects, border_lines)

                vocab = extract_vocab_from_box(
                    page, gloss_rect, mid_x, all_red, safe_bottom, footer_rects, border_lines
                )
                sections.append(StorySection(story=story_text, vocab=vocab))
            return sections

    # Case 2: Standard 1-story slide (720x540 or 792x612)
    gloss_candidates = []
    d = page.get_text("dict", clip=content_rect)
    for b in d.get("blocks", []):
        for l in b.get("lines", []):
            spans = l.get("spans", [])
            if not spans:
                continue
            first_txt = spans[0].get("text", "").strip()
            latin_txt = " ".join(
                s.get("text", "")
                for s in spans
                if is_latin_font(s.get("font", "")) or s.get("font", "").startswith("Ebrima")
            ).strip()
            if (
                is_red(spans[0].get("color", 0))
                and is_latin_font(spans[0].get("font", ""))
                and any(c.isascii() and c.isalpha() for c in first_txt)
                and re.match(r"^[A-Za-z][A-Za-z\s'\-]{1,30}\s*(\(|[=–\-]\s)", latin_txt)
                and l["bbox"][1] > ph * 0.35
            ):
                gloss_candidates.append(l["bbox"][1])

    if boxes:
        gloss_rect, mid_x = boxes[-1]
        if mid_x is None and gloss_candidates and min(gloss_candidates) < gloss_rect.y0 - 4:
            gloss_rect = pymupdf.Rect(gloss_rect.x0, min(gloss_candidates) - 4, gloss_rect.x1, gloss_rect.y1)
        story_bottom = gloss_rect.y0 - 1
    else:
        story_bottom = (min(gloss_candidates) - 6) if gloss_candidates else ph * 0.50
        gloss_rect = pymupdf.Rect(0, story_bottom, pw, safe_bottom)
        mid_x = None

    story_rect = pymupdf.Rect(0, 0, pw, story_bottom)
    story_text = ocr_story_fused(page, story_rect, footer_rects, border_lines)
    vocab = extract_vocab_from_box(
        page, gloss_rect, mid_x, all_red, safe_bottom, footer_rects, border_lines
    )

    return [StorySection(story=story_text, vocab=vocab)]


def render_markdown(lesson_num: int, rel_source: str, sections: list[StorySection]) -> str:
    code = f"VT-{lesson_num}"
    all_words = [v.word for sec in sections for v in sec.vocab]
    title_preview = ", ".join(all_words[:4]) + ("..." if len(all_words) > 4 else "")
    lines = [
        "---",
        f"id: {lesson_num}",
        f"code: {code}",
        f"source: {rel_source}",
        f'title: "{title_preview.replace(chr(34), chr(39))}"',
        f"storyCount: {len(sections)}",
        f"wordCount: {len(all_words)}",
        "---",
        "",
        f"# {code}",
        "",
    ]

    for idx, sec in enumerate(sections, start=1):
        lines.append(f"## Story {idx}")
        lines.append("")
        lines.append(sec.story)
        lines.append("")
        lines.append("### Vocabulary")
        lines.append("")
        lines.append("| Word | Pronunciation (BN) | Meaning (BN) |")
        lines.append("| --- | --- | --- |")
        for v in sec.vocab:
            w = v.word.replace("|", "\\|")
            p = v.pronunciation.replace("|", "\\|")
            m = v.meaning.replace("|", "\\|")
            lines.append(f"| {w} | {p} | {m} |")
        lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def convert_single(args: tuple[int, str, str, str, bool]) -> dict:
    lesson_num, pdf_path_str, pdf_root_str, md_dir_str, force = args
    pdf_path = Path(pdf_path_str)
    pdf_root = Path(pdf_root_str)
    md_dir = Path(md_dir_str)
    out_path = md_dir / f"VT-{lesson_num:03d}.md"
    rel_source = str(pdf_path.relative_to(pdf_root))

    if out_path.exists() and not force:
        return {"lesson": lesson_num, "status": "skipped", "file": out_path.name}

    doc = pymupdf.open(pdf_path)
    all_sections: list[StorySection] = []
    for page in doc:
        if not page.get_text("text").strip():
            continue
        all_sections.extend(split_story_and_glossary(page))

    md_text = render_markdown(lesson_num, rel_source, all_sections)
    out_path.write_text(md_text, encoding="utf-8")

    word_count = sum(len(s.vocab) for s in all_sections)
    warnings = []
    if word_count == 0:
        warnings.append("no_vocab_entries")
    for s in all_sections:
        if not s.story:
            warnings.append("empty_story")
        for v in s.vocab:
            if not v.meaning:
                warnings.append(f"empty_meaning:{v.word}")

    return {
        "lesson": lesson_num,
        "status": "converted",
        "file": out_path.name,
        "words": word_count,
        "warnings": warnings,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert Vocabulary Trainer PDFs to Markdown")
    parser.add_argument("--pdf-root", type=Path, default=DEFAULT_PDF_ROOT)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_MD_DIR)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT_PATH)
    parser.add_argument("--workers", type=int, default=min(10, os.cpu_count() or 4))
    parser.add_argument("--only", type=int, nargs="*", help="Only convert specific lesson numbers")
    parser.add_argument("--force", action="store_true", help="Overwrite existing .md files")
    args = parser.parse_args()

    check_tesseract()
    args.out_dir.mkdir(parents=True, exist_ok=True)

    selected, duplicates = discover_pdfs(args.pdf_root)
    if args.only:
        only_set = set(args.only)
        selected = {k: v for k, v in selected.items() if k in only_set}

    tasks = [
        (num, str(path), str(args.pdf_root), str(args.out_dir), args.force)
        for num, path in sorted(selected.items())
    ]

    print(f"Converting {len(tasks)} PDFs using {args.workers} workers...")
    results = []
    with concurrent.futures.ProcessPoolExecutor(max_workers=args.workers) as ex:
        for i, res in enumerate(ex.map(convert_single, tasks), start=1):
            results.append(res)
            if i % 25 == 0 or i == len(tasks):
                print(f"  [{i}/{len(tasks)}] {res['file']} ({res['status']})")

    warnings = [r for r in results if r.get("warnings")]
    report = {
        "totalPdfsFound": len(selected) + sum(len(d["all"]) - 1 for d in duplicates),
        "uniqueLessonsProcessed": len(results),
        "duplicates": duplicates,
        "lessonsWithWarnings": warnings,
    }
    args.report.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Done! Markdown saved to {args.out_dir}")
    print(f"Report written to {args.report} (warnings: {len(warnings)})")


if __name__ == "__main__":
    main()
