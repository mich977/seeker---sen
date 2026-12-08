#!/usr/bin/env python3
"""Generador del Buscador SEN (aplicación web estática portable + pirámide de mosaicos)."""

import argparse
from concurrent.futures import ProcessPoolExecutor, as_completed
from datetime import datetime
import json
import math
import os
from pathlib import Path
import re
import shutil
import sys
import time

import fitz  # PyMuPDF

CATEGORIES = [
    {"id": "se", "label": "Subestaciones"},
    {"id": "cen", "label": "Centrales"},
    {"id": "lin", "label": "Líneas"},
    {"id": "eq", "label": "Equipos / Barras"},
    {"id": "id", "label": "IDs"},
]
CAT_INDEX = {c["id"]: i for i, c in enumerate(CATEGORIES)}

ZOOM_LEVELS = [0.625, 1.25, 2.5, 5.0, 10.0]

BOILERPLATE_EXACT = {
    "REVISADO",
    "APROBADO",
    "VERSIÓN",
    "VERSION",
    "FECHA",
    "MODIFICACIONES REALIZADAS :",
    "MODIFICACIONES REALIZADAS:",
}

CENTRAL_PREFIXES = (
    "CENTRAL ",
    "CENTRAL\n",
    "PFV ",
    "PE ",
    "HP ",
    "TER ",
    "BESS ",
    "PMGD ",
    "PARQUE ",
)

ID_PREFIXES = ("TR3D_ID_", "TR2D_ID_", "ID_S", "ID_C", "ID_")

REGION_MAP = [
    ("ARICA Y PARINACOTA", "Arica y Parinacota"),
    ("TARAPAC", "Tarapacá"),
    ("ANTOFAGASTA", "Antofagasta"),
    ("ATACAMA", "Atacama"),
    ("COQUIMBO", "Coquimbo"),
    ("VALPARA", "Valparaíso"),
    ("METROPOLITANA", "Metropolitana"),
    ("O'HIGGINS", "O'Higgins"),
    ("OHIGGINS", "O'Higgins"),
    ("MAULE", "Maule"),
    ("ÑUBLE", "Ñuble"),
    ("NUBLE", "Ñuble"),
    ("BIOB", "Biobío"),
    ("ARAUCAN", "La Araucanía"),
    ("LOS R", "Los Ríos"),
    ("LOS LAGOS", "Los Lagos"),
]

# Variables globales por proceso worker (Windows spawn-safe)
_WORKER_DOC = None
_WORKER_DL = None
_WORKER_PAGE_W = 0.0
_WORKER_PAGE_H = 0.0


def _init_worker(pdf_path: str) -> None:
    """Inicializa el documento y su DisplayList una sola vez por proceso worker."""
    global _WORKER_DOC, _WORKER_DL, _WORKER_PAGE_W, _WORKER_PAGE_H
    _WORKER_DOC = fitz.open(pdf_path)
    page = _WORKER_DOC[0]
    _WORKER_PAGE_W = float(page.rect.width)
    _WORKER_PAGE_H = float(page.rect.height)
    _WORKER_DL = page.get_displaylist()


def _render_tile(task):
    """Renderiza un mosaico PNG si no es completamente blanco."""
    z_idx, scale, tx, ty, tile_size, out_path = task
    x0 = tx * tile_size / scale
    y0 = ty * tile_size / scale
    x1 = min(_WORKER_PAGE_W, (tx + 1) * tile_size / scale)
    y1 = min(_WORKER_PAGE_H, (ty + 1) * tile_size / scale)
    if x1 <= x0 or y1 <= y0:
        return (z_idx, tx, ty, False, 0)

    clip = fitz.Rect(x0, y0, x1, y1)
    pix = _WORKER_DL.get_pixmap(matrix=fitz.Matrix(scale, scale), clip=clip, alpha=False)

    # Descartar mosaicos 100% blancos para ahorrar espacio y evitar archivos inútiles
    samples = pix.samples
    if samples.count(255) == len(samples):
        return (z_idx, tx, ty, False, 0)

    pix.save(out_path)
    return (z_idx, tx, ty, True, os.path.getsize(out_path))


def normalize_region_name(raw_text: str) -> str:
    """Convierte el texto de encabezado regional del plano a un nombre limpio."""
    upper = raw_text.upper()
    for needle, clean in REGION_MAP:
        if needle in upper:
            return clean
    return raw_text.strip().title()


def detect_regions(text_dict: dict, page_width: float) -> list:
    """Detecta las regiones Norte -> Sur y calcula sus fronteras horizontales exactas."""
    banners = []
    for block in text_dict.get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            spans = line.get("spans", [])
            if not spans:
                continue
            txt = " ".join("".join(s["text"] for s in spans).split()).strip()
            if not txt:
                continue
            max_sz = max(s["size"] for s in spans)
            x0, y0, x1, _ = line["bbox"]
            if max_sz >= 7.0 and y0 < 100 and "REGI" in txt.upper() and "ARGENTINA" not in txt.upper():
                cx = (x0 + x1) / 2.0
                banners.append((cx, normalize_region_name(txt)))

    banners.sort(key=lambda item: item[0])

    # Consolidar banners consecutivos de la misma región (ej. Antofagasta tiene 2 encabezados)
    merged = []
    for cx, name in banners:
        if merged and merged[-1]["name"] == name:
            merged[-1]["cxs"].append(cx)
        else:
            merged.append({"name": name, "cxs": [cx]})

    if not merged:
        return [{"id": 0, "name": "Sistema Eléctrico Nacional", "x0": 0.0, "x1": round(page_width, 1)}]

    regions = []
    prev_x0 = 0.0
    for idx, entry in enumerate(merged):
        if idx < len(merged) - 1:
            curr_right_cx = entry["cxs"][-1]
            next_left_cx = merged[idx + 1]["cxs"][0]
            x1 = (curr_right_cx + next_left_cx) / 2.0
        else:
            x1 = page_width
        regions.append(
            {
                "id": idx,
                "name": entry["name"],
                "x0": round(prev_x0, 1),
                "x1": round(x1, 1),
            }
        )
        prev_x0 = x1
    return regions


def classify_line(txt: str, sz: float, col: str) -> str:
    """Clasifica una línea de texto según su color, tamaño y prefijo."""
    if col == "#b85c73":
        return "id"
    if col == "#00bfff":
        return "lin"
    if sz == 1.8 and col == "#808080":
        return "cen"
    if sz == 1.8 and col == "#000000":
        upper = txt.upper()
        if upper == "CENTRAL" or upper.startswith(CENTRAL_PREFIXES):
            return "cen"
        return "se"
    if col in ("#000000", "#dd6e00", "#ffbf00") and sz < 5.0:
        return "eq"
    return "eq"


def is_standalone_id(txt: str) -> bool:
    """Determina si el texto ya corresponde a un código ID independiente."""
    upper = txt.upper().strip()
    return upper.startswith(ID_PREFIXES)


def can_merge_lines(a: dict, b: dict) -> bool:
    """Evalúa si la línea `b` es continuación vertical inmediata de `a`."""
    if a["lines"] >= 3:
        return False
    combined_len = len(a["text"]) + 1 + len(b["text"])
    if combined_len > 90:
        return False

    h_a = max(0.5, a["y1"] - a["y0"])
    v_gap = b["y0"] - a["y1"]
    if v_gap < -0.15 * h_a or v_gap > max(1.2, h_a * 0.55):
        return False

    overlap_x = min(a["x1"], b["x1"]) - max(a["x0"], b["x0"])
    cx_a = (a["x0"] + a["x1"]) / 2.0
    cx_b = (b["x0"] + b["x1"]) / 2.0
    max_w = max(a["x1"] - a["x0"], b["x1"] - b["x0"])
    if not (overlap_x > 0 or abs(cx_a - cx_b) <= max_w * 0.45):
        return False

    if is_standalone_id(a["text"]) and is_standalone_id(b["text"]):
        return False

    return True


def merge_group_lines(lines: list) -> list:
    """Agrupa líneas consecutivas pertenecientes a un mismo rótulo multilínea."""
    ordered = sorted(lines, key=lambda item: (round(item["y0"], 2), round(item["x0"], 2)))
    merged = []
    for line in ordered:
        # Buscar el candidato más cercano hacia atrás que pueda unirse con esta línea
        target = None
        for cand in reversed(merged):
            if line["y0"] - cand["y1"] > 3.0:
                break
            if can_merge_lines(cand, line):
                target = cand
                break
        if target is not None:
            target["text"] = f"{target['text']} {line['text']}".strip()
            target["x0"] = min(target["x0"], line["x0"])
            target["y0"] = min(target["y0"], line["y0"])
            target["x1"] = max(target["x1"], line["x1"])
            target["y1"] = max(target["y1"], line["y1"])
            target["lines"] += 1
        else:
            merged.append(dict(line))
    return merged


def assign_region(cx: float, regions: list) -> int:
    """Retorna el índice de región correspondiente a la coordenada horizontal `cx`."""
    for reg in regions:
        if reg["x0"] <= cx <= reg["x1"]:
            return reg["id"]
    if cx < regions[0]["x0"]:
        return regions[0]["id"]
    return regions[-1]["id"]


def merge_lid_entries(entries: list) -> list:
    """Empareja rótulos 'L_ID:' con su número adyacente y descarta etiquetas huérfanas."""
    num_rx = re.compile(r"^\d+[A-Za-z0-9_-]*$")
    inv_rx = re.compile(r"^(\d+[A-Za-z0-9_-]*)\s+L_ID:$", re.IGNORECASE)

    # Normalizar casos ya unidos en orden inverso (ej. "1386 L_ID:")
    for e in entries:
        if e["col"] == "#00bfff":
            m = inv_rx.match(e["text"])
            if m:
                e["text"] = f"L_ID: {m.group(1)}"

    # Índices candidatos de números de línea (#00bfff)
    num_indices = [
        idx for idx, e in enumerate(entries)
        if e["col"] == "#00bfff" and num_rx.match(e["text"])
    ]
    consumed = set()

    for idx, e in enumerate(entries):
        if e["col"] != "#00bfff" or e["text"].upper() != "L_ID:":
            continue

        is_vert = (e["y1"] - e["y0"]) > (e["x1"] - e["x0"])
        cx_e = (e["x0"] + e["x1"]) / 2.0
        cy_e = (e["y0"] + e["y1"]) / 2.0

        best_idx = None
        best_dist = 999.0
        for c_idx in num_indices:
            if c_idx in consumed:
                continue
            cand = entries[c_idx]
            cx_c = (cand["x0"] + cand["x1"]) / 2.0
            cy_c = (cand["y0"] + cand["y1"]) / 2.0
            if is_vert:
                if abs(cx_c - cx_e) <= 1.2:
                    dist = e["y0"] - cand["y1"]
                    if -0.5 <= dist <= 4.5 and dist < best_dist:
                        best_dist = dist
                        best_idx = c_idx
            else:
                if abs(cy_c - cy_e) <= 1.5:
                    dist = cand["x0"] - e["x1"]
                    if -0.5 <= dist <= 5.5 and dist < best_dist:
                        best_dist = dist
                        best_idx = c_idx

        if best_idx is not None:
            cand = entries[best_idx]
            e["text"] = f"L_ID: {cand['text']}"
            e["x0"] = min(e["x0"], cand["x0"])
            e["y0"] = min(e["y0"], cand["y0"])
            e["x1"] = max(e["x1"], cand["x1"])
            e["y1"] = max(e["y1"], cand["y1"])
            consumed.add(best_idx)

    return [
        e for idx, e in enumerate(entries)
        if idx not in consumed and e["text"].upper() != "L_ID:"
    ]


def extract_index(pdf_path: Path) -> tuple:
    """Extrae regiones y elementos buscables desde el PDF vectorial."""
    doc = fitz.open(str(pdf_path))
    page = doc[0]
    page_w = float(page.rect.width)
    page_h = float(page.rect.height)
    text_dict = page.get_text("dict")
    doc.close()

    regions = detect_regions(text_dict, page_w)

    groups = {}
    for block in text_dict.get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            spans = line.get("spans", [])
            if not spans:
                continue
            raw_txt = "".join(s["text"] for s in spans)
            txt = " ".join(raw_txt.split()).strip()
            if not txt:
                continue

            sz = round(max(s["size"] for s in spans), 1)
            col = f"#{spans[0]['color']:06x}"
            x0, y0, x1, y1 = line["bbox"]

            # Filtrar encabezados decorativos, cajetín/simbología derecha y caracteres sueltos
            if sz >= 5.0:
                continue
            if x0 > page_w - 78.0:
                continue
            if txt.upper() in BOILERPLATE_EXACT:
                continue
            if len(txt) == 1 and not re.match(r"[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ]", txt):
                continue

            key = (sz, col)
            groups.setdefault(key, []).append(
                {
                    "text": txt,
                    "sz": sz,
                    "col": col,
                    "x0": x0,
                    "y0": y0,
                    "x1": x1,
                    "y1": y1,
                    "lines": 1,
                }
            )

    merged_all = []
    for key, grp_lines in groups.items():
        merged_all.extend(merge_group_lines(grp_lines))

    merged_all = merge_lid_entries(merged_all)

    items = []
    seen = set()
    for entry in merged_all:
        cat = classify_line(entry["text"], entry["sz"], entry["col"])
        cat_idx = CAT_INDEX[cat]
        dedup_key = (entry["text"], cat_idx, round(entry["x0"]), round(entry["y0"]))
        if dedup_key in seen:
            continue
        seen.add(dedup_key)

        cx = (entry["x0"] + entry["x1"]) / 2.0
        reg_idx = assign_region(cx, regions)
        items.append(
            [
                entry["text"],
                cat_idx,
                reg_idx,
                round(entry["x0"], 1),
                round(entry["y0"], 1),
                round(entry["x1"], 1),
                round(entry["y1"], 1),
            ]
        )

    # Ordenar por categoría (priorizando SE y Centrales) y luego alfabéticamente
    items.sort(key=lambda it: (it[1], it[0].upper(), it[3]))
    return page_w, page_h, regions, items


def generate_tiles(
    pdf_path: Path,
    out_dir: Path,
    page_w: float,
    page_h: float,
    tile_size: int,
    workers: int,
) -> tuple:
    """Genera en paralelo la pirámide de mosaicos PNG y su manifiesto compacto."""
    tiles_root = out_dir / "tiles"
    if tiles_root.exists():
        shutil.rmtree(tiles_root)
    tiles_root.mkdir(parents=True, exist_ok=True)

    tasks = []
    levels_meta = []
    for z_idx, scale in enumerate(ZOOM_LEVELS):
        level_w = int(page_w * scale)
        level_h = int(page_h * scale)
        cols = math.ceil(level_w / tile_size)
        rows = math.ceil(level_h / tile_size)
        z_dir = tiles_root / f"z{z_idx}"
        z_dir.mkdir(parents=True, exist_ok=True)
        levels_meta.append(
            {
                "z": z_idx,
                "scale": scale,
                "width": level_w,
                "height": level_h,
                "cols": cols,
                "rows": rows,
                "present_bits": [0] * rows,
            }
        )
        for ty in range(rows):
            for tx in range(cols):
                out_path = str(z_dir / f"{tx}_{ty}.png")
                tasks.append((z_idx, scale, tx, ty, tile_size, out_path))

    total_tasks = len(tasks)
    saved_per_level = [0] * len(ZOOM_LEVELS)
    skipped_per_level = [0] * len(ZOOM_LEVELS)
    bytes_per_level = [0] * len(ZOOM_LEVELS)

    print(f"Renderizando {total_tasks} mosaicos posibles en {len(ZOOM_LEVELS)} niveles con {workers} procesos...")
    t0 = time.time()
    done = 0
    with ProcessPoolExecutor(
        max_workers=workers,
        initializer=_init_worker,
        initargs=(str(pdf_path),),
    ) as executor:
        futures = [executor.submit(_render_tile, task) for task in tasks]
        for fut in as_completed(futures):
            z_idx, tx, ty, saved, size_b = fut.result()
            done += 1
            if saved:
                levels_meta[z_idx]["present_bits"][ty] |= 1 << tx
                saved_per_level[z_idx] += 1
                bytes_per_level[z_idx] += size_b
            else:
                skipped_per_level[z_idx] += 1

            if done % 250 == 0 or done == total_tasks:
                elapsed = time.time() - t0
                print(f"  Progreso: {done}/{total_tasks} ({elapsed:.1f}s)")

    levels_manifest = []
    for z_idx, lm in enumerate(levels_meta):
        mb = bytes_per_level[z_idx] / (1024 * 1024)
        print(
            f"  Nivel z{z_idx} (escala {lm['scale']}x, {lm['width']}x{lm['height']} px): "
            f"{saved_per_level[z_idx]} guardados, {skipped_per_level[z_idx]} blancos omitidos ({mb:.1f} MB)"
        )
        levels_manifest.append(
            {
                "scale": lm["scale"],
                "width": lm["width"],
                "height": lm["height"],
                "cols": lm["cols"],
                "rows": lm["rows"],
                "present": [format(row_mask, "x") for row_mask in lm["present_bits"]],
            }
        )

    total_saved = sum(saved_per_level)
    total_skipped = sum(skipped_per_level)
    total_bytes = sum(bytes_per_level)
    return levels_manifest, total_saved, total_skipped, total_bytes


def build_existing_manifest(out_dir: Path, page_w: float, page_h: float, tile_size: int) -> list:
    """Reconstruye el manifiesto leyendo los mosaicos ya existentes en disco."""
    tiles_root = out_dir / "tiles"
    levels_manifest = []
    for z_idx, scale in enumerate(ZOOM_LEVELS):
        level_w = int(page_w * scale)
        level_h = int(page_h * scale)
        cols = math.ceil(level_w / tile_size)
        rows = math.ceil(level_h / tile_size)
        z_dir = tiles_root / f"z{z_idx}"
        bits = [0] * rows
        if z_dir.exists():
            for ty in range(rows):
                for tx in range(cols):
                    if (z_dir / f"{tx}_{ty}.png").exists():
                        bits[ty] |= 1 << tx
        levels_manifest.append(
            {
                "scale": scale,
                "width": level_w,
                "height": level_h,
                "cols": cols,
                "rows": rows,
                "present": [format(b, "x") for b in bits],
            }
        )
    return levels_manifest


def find_latest_pdf(search_dir: Path) -> Path:
    """Encuentra el PDF más recientemente modificado en la carpeta indicada."""
    pdfs = list(search_dir.glob("*.pdf"))
    if not pdfs:
        raise FileNotFoundError(f"No se encontró ningún archivo .pdf en {search_dir}")
    pdfs.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    return pdfs[0]


def dir_size_bytes(path: Path) -> int:
    """Calcula el tamaño total en disco de una carpeta."""
    total = 0
    for root, _, files in os.walk(path):
        for fname in files:
            total += os.path.getsize(os.path.join(root, fname))
    return total


def main() -> int:
    script_dir = Path(__file__).resolve().parent
    default_workers = min(8, max(2, (os.cpu_count() or 4) - 2))

    parser = argparse.ArgumentParser(description="Construye el Buscador SEN estático desde un PDF vectorial.")
    parser.add_argument("--pdf", type=str, default=None, help="Ruta al PDF fuente (por defecto, el PDF más reciente).")
    parser.add_argument("--out", type=str, default=str(script_dir / "Buscador_SEN"), help="Carpeta de salida.")
    parser.add_argument("--workers", type=int, default=default_workers, help="Cantidad de procesos paralelos.")
    parser.add_argument("--skip-tiles", action="store_true", help="Omite la generación de mosaicos y solo actualiza data/index.js.")
    parser.add_argument("--tile-size", type=int, default=1024, help="Tamaño de cada mosaico en píxeles (por defecto 1024).")
    args = parser.parse_args()

    t_start = time.time()
    pdf_path = Path(args.pdf).resolve() if args.pdf else find_latest_pdf(script_dir)
    if not pdf_path.exists():
        print(f"ERROR: No existe el archivo PDF: {pdf_path}", file=sys.stderr)
        return 1

    out_dir = Path(args.out).resolve()
    data_dir = out_dir / "data"
    data_dir.mkdir(parents=True, exist_ok=True)

    print(f"PDF fuente : {pdf_path.name}")
    print(f"Destino    : {out_dir}")

    t_idx0 = time.time()
    page_w, page_h, regions, items = extract_index(pdf_path)
    print(f"Índice extraído en {time.time() - t_idx0:.2f}s: {len(items)} elementos en {len(regions)} regiones.")

    cat_counts = [0] * len(CATEGORIES)
    for it in items:
        cat_counts[it[1]] += 1
    for idx, cat in enumerate(CATEGORIES):
        print(f"  - {cat['label']}: {cat_counts[idx]}")

    if args.skip_tiles:
        print("Modo --skip-tiles: reutilizando manifiesto de mosaicos existente.")
        levels_manifest = build_existing_manifest(out_dir, page_w, page_h, args.tile_size)
        saved_tiles = sum(sum(bin(int(m, 16)).count("1") for m in lv["present"]) for lv in levels_manifest)
        skipped_tiles = 0
    else:
        levels_manifest, saved_tiles, skipped_tiles, _ = generate_tiles(
            pdf_path=pdf_path,
            out_dir=out_dir,
            page_w=page_w,
            page_h=page_h,
            tile_size=args.tile_size,
            workers=max(1, args.workers),
        )

    payload = {
        "meta": {
            "pdfName": pdf_path.name,
            "buildDate": datetime.now().strftime("%Y-%m-%d %H:%M"),
            "pageWidth": round(page_w, 1),
            "pageHeight": round(page_h, 1),
            "tileSize": args.tile_size,
            "totalItems": len(items),
        },
        "categories": CATEGORIES,
        "regions": regions,
        "levels": levels_manifest,
        "items": items,
    }

    index_js_path = data_dir / "index.js"
    json_str = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    index_js_path.write_text(f"window.SEN_DATA = {json_str};\n", encoding="utf-8")

    total_mb = dir_size_bytes(out_dir) / (1024 * 1024)
    idx_mb = index_js_path.stat().st_size / (1024 * 1024)
    print("-" * 60)
    print(f"data/index.js : {idx_mb:.2f} MB")
    print(f"Mosaicos      : {saved_tiles} generados ({skipped_tiles} blancos omitidos)")
    print(f"Peso total    : {total_mb:.1f} MB en {out_dir}")
    print(f"Tiempo total  : {time.time() - t_start:.1f}s")
    print("Listo. Abre Buscador_SEN/index.html en Chrome o Edge.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
