"""Read explicitly labelled fields and keep unmatched lines available for human review."""

from __future__ import annotations
from pathlib import Path
import json
import re
import os
import sys
import subprocess
from threading import BoundedSemaphore
from io import BytesIO
from PIL import Image, ImageOps, ImageEnhance
import pytesseract

SCHEMA = json.loads(
    Path(__file__).with_name("mcp_schema.json").read_text(encoding="utf-8")
)
FIELDS = {f["key"]: f for f in SCHEMA["fields"]}
LANGUAGES = {k: tuple(v) for k, v in SCHEMA["languages"].items()}
DATA = Path(__file__).resolve().parents[2] / "frontend/public/ocr/data"
slots = BoundedSemaphore(2)
DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")


def norm(s):
    return re.sub(r"[.\s’'()/–_-]+", " ", s.lower()).strip()


def build_labels(child):
    names = {norm(a): k for k, f in FIELDS.items() for a in f["aliases"]}
    if child:
        names.update(
            {
                n: "child_date_of_birth"
                for n in ["dob", "date of birth", "जन्म तिथि", "जन्म दिनांक"]
            }
        )
    pattern = "|".join(
        re.escape(a).replace(r"\ ", r"[.\s’'()/–_-]+")
        for a in sorted(names, key=len, reverse=True)
    )
    return names, re.compile(r"(?:^|[\s|,;])(" + pattern + r")(?=[\s.:#|=–-]|$)", re.I)


LABELS = [build_labels(False), build_labels(True)]


def parse(text, record_type="maternal"):
    child = record_type == "child"
    names, pattern = LABELS[int(child)]
    values = {}
    extra = []
    conflicts = {}
    for line in text.splitlines():
        line = line.strip().replace("：", ":")
        if not line:
            continue
        line = re.sub(r"^mother\s*:", "Mother name:", line, flags=re.I)
        if not child:
            line = re.sub(r"^age\s*:", "Mother age:", line, flags=re.I)
        matches = [
            m
            for m in pattern.finditer(line)
            if norm(m.group(1)) != "ward"
            or re.match(r"^\s*[:#=–\d०-९-]", line[m.end() :])
        ]
        if not matches:
            extra.append(line)
            continue
        for i, m in enumerate(matches):
            key = names.get(norm(m.group(1)))
            if not key or child and FIELDS[key]["maternalOnly"]:
                extra.append(line)
                continue
            end = matches[i + 1].start() if i + 1 < len(matches) else len(line)
            value = line[m.end() : end].strip(" \t|;,")
            value = re.sub(r"^[.:#=–-]+\s*", "", value)
            if not value or re.fullmatch(r"[_ .…-]+", value):
                continue
            if (
                key
                not in (
                    "mother_name",
                    "child_name",
                    "father_name",
                    "asha_name",
                    "anm_name",
                )
                and not FIELDS[key]["multiline"]
            ):
                value = value.translate(DIGITS)
            if len(value) > 2000 or key == "card_number" and len(value) > 80:
                extra.append(line)
                continue
            if key in (
                "lmp",
                "edd",
                "mother_date_of_birth",
                "child_date_of_birth",
                "registration_date",
            ) and not re.fullmatch(r"\d{1,4}[./-]\d{1,2}[./-]\d{1,4}", value):
                extra.append(line)
                continue
            if key in (
                "blood_pressure",
                "haemoglobin",
                "birth_weight",
                "mother_age",
                "gravida",
                "para",
                "mother_weight",
                "mother_height",
            ) and not re.search(r"\d", value):
                extra.append(line)
                continue
            if key == "blood_group" and not re.fullmatch(
                r"(?:AB|A|B|O)\s*(?:[+-]|positive|negative|[+-]ve)?", value, re.I
            ):
                extra.append(line)
                continue
            if key == "card_number" and not re.search(r"\d", value):
                extra.append(line)
                continue
            if key in conflicts:
                if value not in conflicts[key]:
                    conflicts[key].append(value)
                continue
            if key in values and values[key] != value:
                if FIELDS[key]["multiline"] and len(values[key]) + len(value) < 2000:
                    values[key] += "\n" + value
                else:
                    conflicts[key] = [values.pop(key), value]
                    extra.append(line)
            else:
                values[key] = value
    return {
        "suggestions": values,
        "conflicts": conflicts,
        "unmatched_lines": list(dict.fromkeys(extra)),
        "missing_fields": [
            k
            for k, f in FIELDS.items()
            if k not in values and not (child and f["maternalOnly"])
        ],
    }


def read_image(raw, languages, timeout, max_side):
    if not slots.acquire(blocking=False):
        raise BlockingIOError
    try:
        with Image.open(BytesIO(raw)) as photo:
            if (
                photo.format not in ("JPEG", "WEBP", "PNG", "TIFF")
                or max(photo.size) > 8000
                or photo.width * photo.height > 30000000
            ):
                raise ValueError
            photo.verify()
        with Image.open(BytesIO(raw)) as photo:
            image = ImageOps.exif_transpose(photo)
            image.thumbnail((max_side, max_side))
            if image.mode in ("RGBA", "LA") or "transparency" in image.info:
                rgb = Image.new("RGB", image.size, "white")
                rgba = image.convert("RGBA")
                rgb.paste(rgba, mask=rgba.getchannel("A"))
                image = rgb
            image = ImageOps.autocontrast(image.convert("L"), cutoff=1)
        try:
            installed = set(pytesseract.get_languages(config=""))
        except Exception:
            installed = set()
        lang = "+".join(languages)
        if set(languages) <= installed:
            try:
                return pytesseract.image_to_string(
                    image, lang=lang, config="--psm 6", timeout=timeout
                )
            except RuntimeError as exc:
                if "timeout" in str(exc).lower():
                    raise TimeoutError from exc
            except OSError:
                pass
        # Linux wheels include libtesseract. Isolate native code per scan for memory and time limits.
        buffer = BytesIO()
        image.save(buffer, format="PNG")
        try:
            result = subprocess.run(
                [sys.executable, str(Path(__file__).with_name("mcp_native.py")), lang],
                input=buffer.getvalue(),
                capture_output=True,
                timeout=timeout,
                check=True,
                env={**os.environ, "OMP_THREAD_LIMIT": "1"},
            )
            return result.stdout.decode("utf-8")
        except subprocess.TimeoutExpired as exc:
            raise TimeoutError from exc
        except (subprocess.CalledProcessError, OSError) as exc:
            raise RuntimeError from exc
    finally:
        slots.release()
