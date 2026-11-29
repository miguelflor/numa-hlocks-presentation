#!/usr/bin/env python3
"""Locate phrases in a PDF page and print their highlight rectangles.

Each phrase is matched against the PDF text layer ignoring case, spaces and
punctuation (so OCR noise such as "e n g a g e d" or "#" for "≠" is harmless).
A phrase that wraps over several lines yields one rectangle per line.

Rectangles are percentages of the page size, ready for the `Paper` component:

    python3 scripts/pdf-highlights.py paper.pdf "first phrase" "second phrase"
    python3 scripts/pdf-highlights.py --page 3 paper.pdf "a phrase on page 3"

Render the page image with the same page number:

    pdftoppm -r 220 -png -singlefile -f 1 -l 1 paper.pdf public/papers/name

Requires `pdftotext` (poppler-utils). Standard library only.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from dataclasses import dataclass

XHTML = "{http://www.w3.org/1999/xhtml}"

# Extra room around the text so the marker covers ascenders and descenders.
PAD_X_PT = 1.5
PAD_Y_PT = 1.0


@dataclass(frozen=True)
class Word:
    text: str
    line: int
    x_min: float
    y_min: float
    x_max: float
    y_max: float


def normalize(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def read_words(pdf: str, page: int) -> tuple[list[Word], float, float]:
    """Return the words of one page plus the page width and height in points."""
    result = subprocess.run(
        ["pdftotext", "-bbox-layout", "-f", str(page), "-l", str(page), pdf, "-"],
        capture_output=True,
        text=True,
        check=True,
    )
    page_node = ET.fromstring(result.stdout).find(f".//{XHTML}page")
    if page_node is None:
        raise SystemExit(f"Page {page} not found in {pdf}")

    words: list[Word] = []
    for line_id, line in enumerate(page_node.iter(f"{XHTML}line")):
        for node in line.iter(f"{XHTML}word"):
            words.append(
                Word(
                    text=node.text or "",
                    line=line_id,
                    x_min=float(node.get("xMin")),
                    y_min=float(node.get("yMin")),
                    x_max=float(node.get("xMax")),
                    y_max=float(node.get("yMax")),
                )
            )
    return words, float(page_node.get("width")), float(page_node.get("height"))


def find_span(words: list[Word], phrase: str) -> list[Word]:
    """Return the consecutive words that spell `phrase`."""
    needle = normalize(phrase)
    if not needle:
        raise SystemExit(f"Phrase {phrase!r} has no letters or digits")

    haystack = ""
    owners: list[int] = []  # owners[i] is the word index of haystack[i]
    for index, word in enumerate(words):
        chunk = normalize(word.text)
        haystack += chunk
        owners.extend([index] * len(chunk))

    start = haystack.find(needle)
    if start < 0:
        raise SystemExit(f"Phrase not found: {phrase!r}")
    if haystack.count(needle) > 1:
        print(f"warning: {phrase!r} matches several times, using the first", file=sys.stderr)

    return words[owners[start] : owners[start + len(needle) - 1] + 1]


def line_rects(span: list[Word], width: float, height: float) -> list[dict[str, float]]:
    """Union the span's words per text line into percentage rectangles."""
    rects: list[dict[str, float]] = []
    for line_id in dict.fromkeys(word.line for word in span):
        row = [word for word in span if word.line == line_id]
        x0 = min(w.x_min for w in row) - PAD_X_PT
        y0 = min(w.y_min for w in row) - PAD_Y_PT
        x1 = max(w.x_max for w in row) + PAD_X_PT
        y1 = max(w.y_max for w in row) + PAD_Y_PT
        rects.append(
            {
                "x": round(x0 / width * 100, 2),
                "y": round(y0 / height * 100, 2),
                "w": round((x1 - x0) / width * 100, 2),
                "h": round((y1 - y0) / height * 100, 2),
            }
        )
    return rects


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("pdf")
    parser.add_argument("phrases", nargs="+")
    parser.add_argument("--page", type=int, default=1, help="1-based page number")
    args = parser.parse_args()

    words, width, height = read_words(args.pdf, args.page)
    output = [
        {
            "phrase": phrase,
            "rects": line_rects(find_span(words, phrase), width, height),
        }
        for phrase in args.phrases
    ]
    json.dump({"aspect": round(width / height, 4), "highlights": output}, sys.stdout, indent=2)
    print()


if __name__ == "__main__":
    main()
