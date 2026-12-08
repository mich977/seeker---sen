#!/usr/bin/env python3
"""Servidor local Wi-Fi y generador de código QR para abrir/instalar Buscador SEN en celular."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import socket
import sys

import fitz  # PyMuPDF

# Tabla Nivel ECC-M para versiones 1..10:
# (totalDataCw, g1Blocks, g1DataCw, g2Blocks, g2DataCw, ecCwPerBlock)
VERSION_M = [
    None,
    (16, 1, 16, 0, 0, 10),
    (28, 1, 28, 0, 0, 16),
    (44, 1, 44, 0, 0, 26),
    (64, 2, 32, 0, 0, 18),
    (86, 2, 43, 0, 0, 24),
    (108, 4, 27, 0, 0, 16),
    (124, 4, 31, 0, 0, 18),
    (154, 2, 38, 2, 39, 22),
    (182, 3, 36, 2, 37, 22),
    (216, 4, 43, 1, 44, 26),
]

ALIGN_CENTERS = [
    None,
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50],
]

GF_EXP = [0] * 512
GF_LOG = [0] * 256
_x = 1
for _i in range(255):
    GF_EXP[_i] = _x
    GF_LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _j in range(255, 512):
    GF_EXP[_j] = GF_EXP[_j - 255]


def _gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return GF_EXP[GF_LOG[a] + GF_LOG[b]]


def _rs_generator(degree: int) -> list:
    poly = [1]
    for i in range(degree):
        nxt = [0] * (len(poly) + 1)
        root = GF_EXP[i]
        for j, coeff in enumerate(poly):
            nxt[j] ^= coeff
            nxt[j + 1] ^= _gf_mul(coeff, root)
        poly = nxt
    return poly


def _rs_remainder(data: list, ec_len: int) -> list:
    gen = _rs_generator(ec_len)
    res = [0] * ec_len
    for byte in data:
        factor = byte ^ res[0]
        res = res[1:] + [0]
        if factor != 0:
            for k in range(ec_len):
                res[k] ^= _gf_mul(gen[k + 1], factor)
    return res


def _format_bits_m(mask: int) -> int:
    data = mask & 7
    rem = data << 10
    for i in range(4, -1, -1):
        if (rem >> (i + 10)) & 1:
            rem ^= 0x537 << i
    return ((data << 10) | rem) ^ 0x5412


def _version_bits(ver: int) -> int:
    rem = ver << 12
    for i in range(5, -1, -1):
        if (rem >> (i + 12)) & 1:
            rem ^= 0x1F25 << i
    return (ver << 12) | rem


def _mask_cond(mask: int, r: int, c: int) -> bool:
    if mask == 0:
        return (r + c) % 2 == 0
    if mask == 1:
        return r % 2 == 0
    if mask == 2:
        return c % 3 == 0
    if mask == 3:
        return (r + c) % 3 == 0
    if mask == 4:
        return (((r >> 1) + (c // 3)) & 1) == 0
    if mask == 5:
        return ((r * c) % 2 + (r * c) % 3) == 0
    if mask == 6:
        return (((r * c) % 2 + (r * c) % 3) & 1) == 0
    return (((r + c) % 2 + (r * c) % 3) & 1) == 0


def _penalty_score(grid: list, size: int) -> int:
    score = 0
    for r in range(size):
        run_c, run_len = grid[r][0], 1
        for c in range(1, size):
            if grid[r][c] == run_c:
                run_len += 1
            else:
                if run_len >= 5:
                    score += 3 + (run_len - 5)
                run_c, run_len = grid[r][c], 1
        if run_len >= 5:
            score += 3 + (run_len - 5)

    for c in range(size):
        run_c, run_len = grid[0][c], 1
        for r in range(1, size):
            if grid[r][c] == run_c:
                run_len += 1
            else:
                if run_len >= 5:
                    score += 3 + (run_len - 5)
                run_c, run_len = grid[r][c], 1
        if run_len >= 5:
            score += 3 + (run_len - 5)

    for r in range(size - 1):
        for c in range(size - 1):
            v = grid[r][c]
            if v == grid[r][c + 1] == grid[r + 1][c] == grid[r + 1][c + 1]:
                score += 3

    p1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0]
    p2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1]
    for r in range(size):
        row = grid[r]
        for c in range(size - 10):
            seg = row[c : c + 11]
            if seg == p1 or seg == p2:
                score += 40
    for c in range(size):
        for r in range(size - 10):
            seg = [grid[r + k][c] for k in range(11)]
            if seg == p1 or seg == p2:
                score += 40

    dark = sum(sum(row) for row in grid)
    pct = (dark * 100.0) / (size * size)
    score += int(abs(pct - 50.0) // 5) * 10
    return score


def encode_qr(text: str) -> list:
    """Codifica un texto UTF-8 en una matriz booleana QR (ISO/IEC 18004, ECC-M)."""
    raw = text.encode("utf-8")
    ver = 0
    for v in range(1, len(VERSION_M)):
        cap_bits = VERSION_M[v][0] * 8
        header_bits = 4 + (8 if v <= 9 else 16)
        if header_bits + len(raw) * 8 <= cap_bits:
            ver = v
            break
    if ver == 0:
        raise ValueError("URL demasiado larga para QR (máx. ~213 bytes).")

    total_data_cw, g1_blocks, g1_cw, g2_blocks, g2_cw, ec_cw = VERSION_M[ver]

    bits = []

    def push_bits(val: int, length: int) -> None:
        for b in range(length - 1, -1, -1):
            bits.append((val >> b) & 1)

    push_bits(4, 4)
    push_bits(len(raw), 8 if ver <= 9 else 16)
    for byte in raw:
        push_bits(byte, 8)

    max_bits = total_data_cw * 8
    push_bits(0, min(4, max_bits - len(bits)))
    while len(bits) % 8 != 0:
        bits.append(0)

    data_cw = []
    for p in range(0, len(bits), 8):
        val = 0
        for k in range(8):
            val = (val << 1) | bits[p + k]
        data_cw.append(val)

    pad_idx = 0
    while len(data_cw) < total_data_cw:
        data_cw.append(0xEC if pad_idx % 2 == 0 else 0x11)
        pad_idx += 1

    blocks = []
    ec_blocks = []
    off = 0
    for _ in range(g1_blocks):
        blk = data_cw[off : off + g1_cw]
        off += g1_cw
        blocks.append(blk)
        ec_blocks.append(_rs_remainder(blk, ec_cw))
    for _ in range(g2_blocks):
        blk = data_cw[off : off + g2_cw]
        off += g2_cw
        blocks.append(blk)
        ec_blocks.append(_rs_remainder(blk, ec_cw))

    all_cw = []
    for d_idx in range(max(g1_cw, g2_cw)):
        for blk in blocks:
            if d_idx < len(blk):
                all_cw.append(blk[d_idx])
    for e_idx in range(ec_cw):
        for eb in ec_blocks:
            all_cw.append(eb[e_idx])

    size = ver * 4 + 17
    base = [[0] * size for _ in range(size)]
    is_func = [[0] * size for _ in range(size)]

    def set_func(r: int, c: int, dark: bool) -> None:
        base[r][c] = 1 if dark else 0
        is_func[r][c] = 1

    def draw_finder(tr: int, lc: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                rr, cc = tr + dr, lc + dc
                if 0 <= rr < size and 0 <= cc < size:
                    inside = (
                        0 <= dr <= 6
                        and 0 <= dc <= 6
                        and (dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4))
                    )
                    set_func(rr, cc, inside)

    draw_finder(0, 0)
    draw_finder(0, size - 7)
    draw_finder(size - 7, 0)

    centers = ALIGN_CENTERS[ver]
    for cr in centers:
        for cc in centers:
            if (cr <= 8 and cc <= 8) or (cr <= 8 and cc >= size - 9) or (cr >= size - 9 and cc <= 8):
                continue
            for ar in range(-2, 3):
                for ac in range(-2, 3):
                    set_func(cr + ar, cc + ac, max(abs(ar), abs(ac)) != 1)

    for t in range(8, size - 8):
        set_func(6, t, t % 2 == 0)
        set_func(t, 6, t % 2 == 0)

    set_func(size - 8, 8, True)

    for f in range(9):
        if f != 6:
            is_func[8][f] = 1
            is_func[f][8] = 1
    for f2 in range(8):
        is_func[8][size - 1 - f2] = 1
        if f2 < 7:
            is_func[size - 1 - f2][8] = 1

    if ver >= 7:
        v_bits = _version_bits(ver)
        for vi in range(18):
            bit = ((v_bits >> vi) & 1) == 1
            a = vi // 3
            b = size - 11 + (vi % 3)
            set_func(b, a, bit)
            set_func(a, b, bit)

    total_bits = len(all_cw) * 8
    bit_pos = 0
    up = True
    col = size - 1
    while col >= 1:
        if col == 6:
            col -= 1
        for step in range(size):
            row = (size - 1 - step) if up else step
            for dx in range(2):
                c = col - dx
                if not is_func[row][c]:
                    val = 0
                    if bit_pos < total_bits:
                        cw = all_cw[bit_pos >> 3]
                        val = (cw >> (7 - (bit_pos & 7))) & 1
                        bit_pos += 1
                    base[row][c] = val
        up = not up
        col -= 2

    best_grid = None
    best_score = 10**9
    for m in range(8):
        grid = [row[:] for row in base]
        for r in range(size):
            for c in range(size):
                if not is_func[r][c] and _mask_cond(m, r, c):
                    grid[r][c] ^= 1

        fmt = _format_bits_m(m)
        for fb in range(15):
            f_bit = (fmt >> fb) & 1
            if fb < 6:
                grid[fb][8] = f_bit
            elif fb == 6:
                grid[7][8] = f_bit
            elif fb == 7:
                grid[8][8] = f_bit
            elif fb == 8:
                grid[8][7] = f_bit
            else:
                grid[8][14 - fb] = f_bit

            if fb < 8:
                grid[8][size - 1 - fb] = f_bit
            else:
                grid[size - 15 + fb][8] = f_bit

        sc = _penalty_score(grid, size)
        if sc < best_score:
            best_score = sc
            best_grid = grid

    return best_grid


def save_qr_png(url: str, out_path: Path) -> None:
    """Genera un PNG nítido de 480x540 px con el QR, enlace y versión."""
    modules = encode_qr(url)
    n = len(modules)
    quiet = 4
    total_mod = n + quiet * 2

    width = 480
    height = 545
    doc = fitz.open()
    page = doc.new_page(width=width, height=height)
    shape = page.new_shape()

    shape.draw_rect(fitz.Rect(0, 0, width, height))
    shape.finish(color=None, fill=(1, 1, 1))

    qr_box = 420.0
    offset_x = (width - qr_box) / 2.0
    offset_y = 24.0
    cell = qr_box / total_mod

    for r in range(n):
        for c in range(n):
            if modules[r][c]:
                x0 = offset_x + (c + quiet) * cell
                y0 = offset_y + (r + quiet) * cell
                shape.draw_rect(fitz.Rect(x0, y0, x0 + cell + 0.05, y0 + cell + 0.05))
    shape.finish(color=None, fill=(0, 0, 0))
    shape.commit()

    arial_reg = Path("C:/Windows/Fonts/arial.ttf")
    arial_bold = Path("C:/Windows/Fonts/arialbd.ttf")
    use_ttf = arial_reg.exists() and arial_bold.exists()

    def draw_centered(txt: str, y: float, size: float, bold: bool, col: tuple) -> None:
        if use_ttf:
            ff = str(arial_bold if bold else arial_reg)
            f = fitz.Font(fontfile=ff)
            tw = f.text_length(txt, fontsize=size)
            page.insert_text(
                fitz.Point(max(12.0, (width - tw) / 2.0), y),
                txt,
                fontsize=size,
                fontname="custom_b" if bold else "custom_r",
                fontfile=ff,
                color=col,
            )
        else:
            fn = "hebo" if bold else "helv"
            tw = fitz.get_text_length(txt, fontname=fn, fontsize=size)
            page.insert_text(fitz.Point(max(12.0, (width - tw) / 2.0), y), txt, fontsize=size, fontname=fn, color=col)

    draw_centered("Buscador SEN v 1.00 - Escanea para instalar", 476, 15, True, (15/255, 23/255, 42/255))
    draw_centered(url, 502, 12, False, (37/255, 99/255, 235/255))
    draw_centered("By Michael - NB \u03b3", 526, 10.5, False, (100/255, 116/255, 139/255))

    pix = page.get_pixmap(matrix=fitz.Matrix(1, 1), alpha=False)
    pix.save(str(out_path))
    doc.close()


def print_terminal_qr(url: str) -> None:
    """Imprime el código QR compacto usando bloques Unicode en la consola."""
    modules = encode_qr(url)
    quiet = 2
    n = len(modules) + quiet * 2

    def at(r: int, c: int) -> int:
        rr, cc = r - quiet, c - quiet
        if 0 <= rr < len(modules) and 0 <= cc < len(modules):
            return modules[rr][cc]
        return 0

    for r in range(0, n, 2):
        line = []
        for c in range(n):
            top = at(r, c)
            bot = at(r + 1, c) if (r + 1) < n else 0
            # Invertido para consola oscura: fondo blanco (█) y módulos negros (espacio)
            if top == 0 and bot == 0:
                line.append("█")
            elif top == 1 and bot == 0:
                line.append("▄")
            elif top == 0 and bot == 1:
                line.append("▀")
            else:
                line.append(" ")
        print("  " + "".join(line))


def get_lan_ip() -> str:
    """Detecta la IPv4 local (Wi-Fi/LAN) del equipo."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        if ip and not ip.startswith("127."):
            return ip
    except OSError:
        pass
    finally:
        s.close()

    try:
        ip = socket.gethostbyname(socket.gethostname())
        if ip and not ip.startswith("127."):
            return ip
    except OSError:
        pass
    return "127.0.0.1"


class SENRequestHandler(SimpleHTTPRequestHandler):
    """Manejador HTTP estático con tipos MIME correctos para PWA."""

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".webmanifest": "application/manifest+json",
        ".js": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".svg": "image/svg+xml",
        ".png": "image/png",
    }

    def log_message(self, format, *args):
        # Registro limpio y silencioso para no ensuciar el QR en consola
        pass


def pick_server(directory: Path, preferred_port: int):
    handler = partial(SENRequestHandler, directory=str(directory))
    for port in range(preferred_port, preferred_port + 20):
        try:
            srv = ThreadingHTTPServer(("0.0.0.0", port), handler)
            return srv, port
        except OSError:
            continue
    raise RuntimeError(f"No se encontró un puerto libre desde {preferred_port}.")


def main() -> int:
    script_dir = Path(__file__).resolve().parent
    web_dir = script_dir / "Buscador_SEN"
    qr_png = script_dir / "QR_Buscador_SEN.png"

    parser = argparse.ArgumentParser(description="Comparte el Buscador SEN en la red local con código QR.")
    parser.add_argument("--port", type=int, default=8080, help="Puerto inicial (por defecto 8080).")
    parser.add_argument("--qr-only", type=str, default=None, help="Solo genera QR_Buscador_SEN.png para la URL indicada.")
    args = parser.parse_args()

    if args.qr_only:
        qr_url = args.qr_only
        if "instalar=" not in qr_url:
            sep = "&" if "?" in qr_url else "?"
            qr_url = f"{qr_url}{sep}instalar=1"
        save_qr_png(qr_url, qr_png)
        print(f"QR generado en: {qr_png} -> {qr_url}")
        return 0

    if not (web_dir / "index.html").exists():
        print(f"ERROR: No existe {web_dir / 'index.html'}", file=sys.stderr)
        return 1

    srv, port = pick_server(web_dir, args.port)
    lan_ip = get_lan_ip()
    url = f"http://{lan_ip}:{port}/?instalar=1"
    save_qr_png(url, qr_png)

    print("=" * 62)
    print("  BUSCADOR SEN v 1.00 — MODO MÓVIL Y QR")
    print("=" * 62)
    print(f"  Enlace en red local : {url}")
    print(f"  Imagen QR guardada  : {qr_png.name}")
    print()
    print_terminal_qr(url)
    print()
    print("  1. Conecta tu celular al mismo Wi-Fi de este PC.")
    print("  2. Escanea el QR con la cámara (o abre la URL arriba).")
    print("  3. Para instalar como app:")
    print("     - Android (Chrome): menú ⋮ -> 'Instalar aplicación'")
    print("     - iPhone (Safari) : Compartir ↑ -> 'Agregar a inicio'")
    print()
    print("  Deja esta ventana abierta mientras uses el celular.")
    print("  Presiona Ctrl+C para detener el servidor.")
    print("=" * 62)

    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor detenido.")
    finally:
        srv.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
