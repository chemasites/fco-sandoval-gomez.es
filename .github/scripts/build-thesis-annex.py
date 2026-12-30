# /// script
# requires-python = ">=3.11"
# dependencies = ["pymupdf>=1.26,<2", "pillow>=12,<13"]
# ///
"""Turn the thesis annex PDF into page images and an index for /anexo-tesis/.

Usage: uv run .github/scripts/build-thesis-annex.py <annex.pdf>
"""
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import json
import re
import shutil
import sys

import pymupdf
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[2]
# robots.txt keeps every crawler out of this folder, so all the files must stay inside it.
FOLDER = "anexo-tesis/archivos"
ASSETS = ROOT / "static" / FOLDER
DATA = ROOT / "data" / "anexo-tesis.json"
TOWNS = ("Cehegín", "Caravaca", "Moratalla")
# The form is the same on every sheet, so its headings and labels are known.
GROUPS = {"ALERO": "Alero", "MURO": "Muro", "ZÓCALO": "Zócalo"}
HEADINGS = (
    "MORFOLOGÍA", "MATERIALIDAD", "ESTADO DE CONSERVACIÓN", "DATOS DIMENSIONALES", "ESPACIOS",
    "FACHADA PRINCIPAL", "FACHADA SECUNDARIA", "FORJADOS Y PARTICIONES", *GROUPS,
)
LABELS = (
    "Bodega", "Cambio de cámara", "Patio", "Galería", "Balcones", "Alineación de huecos", "% de huecos", "Ventanuco",
    "Cubierta", "Cerramiento de falsa", "Material (2º)", "Material", "Cobertura", "Pintado", "Canalón", "Saledizo",
    "Tipo de fábrica", "Variante", "Terminaciones", "Color", "Molduras en vanos", "Molduras en paños", "Portada",
    "Elementos singulares", "No hay zócalo", "Altura (2º)", "Altura", "Segundo zócalo", "Forjado", "Particiones",
    "Alero", "Muro", "Zócalo", "Lesiones estructurales",
)
ABSENT = {"no", "no hay", "ninguna", "n/d", "indeterminado", "indeterminada"}
# Reading size, and a larger one loaded only when the reader zooms in.
TIERS = {"": (150, 72), "zoom": (250, 60)}
# Where the form shows the facade photo, in points and without its border, and its size in the index.
PHOTO_FRAME = (375.5, 59, 548.5, 281)
FACADE_SIZE = (300, 375)


def field(text, name, following):
    match = re.search(rf"^{name} *\n(.*?)\n{following}", text, re.S | re.M)
    return " ".join(match[1].split()) if match else ""


def ticked(text):
    return [" ".join(option.split()) for option in re.findall(r"☒([^☐☒]*)", text)]


def facts_of(left, right):
    """What the author ticked on a sheet, in words a reader would search for."""
    facts = ticked(left.split("Uso actual")[1].split("Fecha de")[0])
    facts += [f"Modelo {model}" for model in ticked(left.split("Modelo")[1].split("Nº de")[0])]
    if built := field(left, "Fecha de *\nconstrucción", "Modelo").strip("-—"):
        facts.append(f"Construcción: {built}")
    if floors := field(left, "Nº de plantas", "Sup. de parcela"):
        facts.append(f"Plantas: {floors}")

    # Loose units end the first page, and the second repeats the sheet title.
    form = left[left.index("MORFOLOGÍA"):].split("\n m²")[0] + right[right.index("ESTADO DE CONSERVACIÓN"):]
    form = " ".join(form.split())
    names = "|".join(re.escape(name) for name in (*HEADINGS, *LABELS))
    chapter = group = side = ""
    for name, options in re.findall(rf"(?<!\w)({names})(?!\w)((?:(?!(?<!\w)(?:{names})(?!\w)).)*)", form):
        if name in HEADINGS:
            if name in ("MORFOLOGÍA", "MATERIALIDAD", "ESTADO DE CONSERVACIÓN"):
                chapter, group, side = name, "", ""
            elif name == "FACHADA SECUNDARIA":
                side = " (fachada secundaria)"
            else:
                group = GROUPS.get(name, "")
            continue
        label = f"{group}, {name.lower()}" if group and name.lower() not in ("no hay zócalo", "segundo zócalo") else name
        if chapter == "ESTADO DE CONSERVACIÓN" and name != "Lesiones estructurales":
            label = f"Estado, {name.lower()}"
        for option in ticked(options):
            if option in ABSENT:
                continue
            facts.append(f"{label}{side}" if option == "sí" else f"{label}: {option}{side}")
    return list(dict.fromkeys(facts))


def picture(page, dpi, clip=None):
    pixmap = page.get_pixmap(dpi=dpi, clip=clip)
    return Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples)


def facade(page):
    # The left image of a sheet is the location plan and the right one the photo.
    _, photo = sorted((pymupdf.Rect(image["bbox"]) for image in page.get_image_info()), key=lambda box: box.x0)
    return ImageOps.fit(picture(page, 300, photo & pymupdf.Rect(PHOTO_FRAME)), FACADE_SIZE)


def render(job):
    source, numbers, sheets = job
    document = pymupdf.open(source)
    for number in numbers:
        for folder, (dpi, quality) in TIERS.items():
            picture(document[number - 1], dpi).save(ASSETS / folder / f"{number:03}.webp", quality=quality, method=5)
        if number in sheets:
            facade(document[number - 1]).save(ASSETS / "fachadas" / f"{sheets[number]}.webp", quality=70, method=5)


def main():
    source = Path(sys.argv[1]).resolve()
    document = pymupdf.open(source)

    pages, reports = [], []
    towns = {town: [] for town in TOWNS}
    search = {}
    code = None
    for number, page in enumerate(document, 1):
        text = page.get_text()
        entry = {"number": number, "file": f"{number:03}.webp", "label": "", "id": ""}
        if heading := re.search(r"FICHA DE CATALOGACIÓN\s+·\s+(\d+)", text):
            entry["label"] = f"Ficha {heading[1]}"
            if heading[1] != code:
                code = heading[1]
                entry["id"] = f"ficha-{code}"
                search[entry["id"]] = facts_of(text, document[number].get_text())
                town = re.search(rf"☒ ({'|'.join(TOWNS)})", text)[1]
                towns[town].append({
                    "code": code,
                    "name": field(text, "Nombre", "Población").strip("“” "),
                    "street": f"{field(text, 'Calle', 'Número')}, {field(text, 'Número', 'Uso actual')}",
                })
        elif case := re.search(r"Caso (\S+) · (.+?)\s+·\s+Página (\d+)", text):
            entry["label"] = f"Caso {case[1]} · {case[2]}"
            if case[3] == "1":
                entry["id"] = f"informe-{len(reports)}"
                reports.append({"id": entry["id"], "title": entry["label"]})
        elif title := re.search(r"ANEXO (I+):?\s*\n(.+)", text):
            entry["label"] = f"Anexo {title[1]}"
        elif not text.strip() and not page.get_images():
            entry["blank"] = True
        elif "Leyenda común" in text:
            entry["label"] = "Leyenda de los informes"
            entry["id"] = "leyenda"
            reports.append({"id": "leyenda", "title": entry["label"]})
        elif pages[-1]["id"] == "leyenda":
            entry["label"] = pages[-1]["label"]
        pages.append(entry)

    codes = [int(item["code"]) for items in towns.values() for item in items]
    assert codes == list(range(1, len(codes) + 1)), "Missing, repeated or unsorted sheet"
    assert all(p["number"] % 2 == 0 for p in pages if p["id"].startswith("ficha-")), "A sheet no longer starts on a left page"

    shutil.rmtree(ASSETS, ignore_errors=True)
    for folder in (*TIERS, "fachadas"):
        (ASSETS / folder).mkdir(parents=True, exist_ok=True)
    (ASSETS / "search.json").write_text(json.dumps(search, ensure_ascii=False, separators=(",", ":")))
    numbers = range(1, len(pages) + 1)
    sheets = {page["number"]: page["id"].removeprefix("ficha-") for page in pages if page["id"].startswith("ficha-")}
    workers = 8
    with ProcessPoolExecutor(workers) as pool:
        list(pool.map(render, [(source, numbers[i::workers], sheets) for i in range(workers)]))
    shutil.copyfile(source, ASSETS / "anexos-tesis.pdf")

    with Image.open(ASSETS / "001.webp") as image:
        width, height = image.size
    DATA.parent.mkdir(exist_ok=True)
    DATA.write_text(json.dumps({
        "folder": FOLDER,
        "width": width,
        "height": height,
        "megabytes": round(source.stat().st_size / 1_000_000),
        # The first page stands alone, like a cover. The rest are left and right pages.
        "spreads": [pages[:1]] + [pages[i:i + 2] for i in range(1, len(pages), 2)],
        "towns": [{"name": name, "sheets": items} for name, items in towns.items()],
        "reports": reports,
    }, ensure_ascii=False, indent=1) + "\n")
    for folder in (*TIERS, "fachadas"):
        size = sum(f.stat().st_size for f in (ASSETS / folder).glob("*.webp")) / 1e6
        print(f"{folder or 'page'}: {size:.1f} MB")
    print(f"{len(pages)} pages, {len(codes)} sheets, {len(reports)} reports")


if __name__ == "__main__":
    main()
