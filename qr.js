(function () {
  "use strict";

  // Tabla Nivel ECC-M para versiones 1..10:
  // [totalDataCw, g1Blocks, g1DataCw, g2Blocks, g2DataCw, ecCwPerBlock]
  var VERSION_M = [
    null,
    [16, 1, 16, 0, 0, 10],
    [28, 1, 28, 0, 0, 16],
    [44, 1, 44, 0, 0, 26],
    [64, 2, 32, 0, 0, 18],
    [86, 2, 43, 0, 0, 24],
    [108, 4, 27, 0, 0, 16],
    [124, 4, 31, 0, 0, 18],
    [154, 2, 38, 2, 39, 22],
    [182, 3, 36, 2, 37, 22],
    [216, 4, 43, 1, 44, 26]
  ];

  var ALIGN_CENTERS = [
    null,
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50]
  ];

  var GF_EXP = new Uint8Array(512);
  var GF_LOG = new Uint8Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) {
      GF_EXP[j] = GF_EXP[j - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    var poly = [1];
    for (var i = 0; i < degree; i++) {
      var next = new Array(poly.length + 1).fill(0);
      var root = GF_EXP[i];
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeRemainder(data, ecLen) {
    var gen = rsGeneratorPoly(ecLen);
    var res = new Uint8Array(ecLen);
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ res[0];
      for (var j = 0; j < ecLen - 1; j++) {
        res[j] = res[j + 1];
      }
      res[ecLen - 1] = 0;
      if (factor !== 0) {
        for (var k = 0; k < ecLen; k++) {
          res[k] ^= gfMul(gen[k + 1], factor);
        }
      }
    }
    return res;
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") {
      return Array.from(new TextEncoder().encode(str));
    }
    var enc = unescape(encodeURIComponent(str));
    var out = new Array(enc.length);
    for (var i = 0; i < enc.length; i++) out[i] = enc.charCodeAt(i);
    return out;
  }

  function formatBitsM(mask) {
    // ECC Level M = 00
    var data = mask & 7;
    var rem = data << 10;
    for (var i = 4; i >= 0; i--) {
      if ((rem >>> (i + 10)) & 1) {
        rem ^= 0x537 << i;
      }
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function versionBits(ver) {
    var rem = ver << 12;
    for (var i = 5; i >= 0; i--) {
      if ((rem >>> (i + 12)) & 1) {
        rem ^= 0x1f25 << i;
      }
    }
    return (ver << 12) | rem;
  }

  function maskCondition(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (((r >> 1) + Math.floor(c / 3)) & 1) === 0;
      case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
      case 6: return (((r * c) % 2 + (r * c) % 3) & 1) === 0;
      default: return (((r + c) % 2 + (r * c) % 3) & 1) === 0;
    }
  }

  function penaltyScore(grid, size) {
    var score = 0;
    var r, c, runColor, runLen;

    // Regla 1: 5+ módulos consecutivos del mismo color por fila/columna
    for (r = 0; r < size; r++) {
      runColor = grid[r][0];
      runLen = 1;
      for (c = 1; c < size; c++) {
        if (grid[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runColor = grid[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
    }

    for (c = 0; c < size; c++) {
      runColor = grid[0][c];
      runLen = 1;
      for (r = 1; r < size; r++) {
        if (grid[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runColor = grid[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
    }

    // Regla 2: bloques 2x2 del mismo color
    for (r = 0; r < size - 1; r++) {
      for (c = 0; c < size - 1; c++) {
        var v = grid[r][c];
        if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
          score += 3;
        }
      }
    }

    // Regla 3: patrón tipo finder 1:1:3:1:1 con 4 claros adyacentes
    for (r = 0; r < size; r++) {
      for (c = 0; c <= size - 11; c++) {
        if (
          (grid[r][c] && !grid[r][c + 1] && grid[r][c + 2] && grid[r][c + 3] && grid[r][c + 4] && !grid[r][c + 5] && grid[r][c + 6] && !grid[r][c + 7] && !grid[r][c + 8] && !grid[r][c + 9] && !grid[r][c + 10]) ||
          (!grid[r][c] && !grid[r][c + 1] && !grid[r][c + 2] && !grid[r][c + 3] && grid[r][c + 4] && !grid[r][c + 5] && grid[r][c + 6] && grid[r][c + 7] && grid[r][c + 8] && !grid[r][c + 9] && grid[r][c + 10])
        ) {
          score += 40;
        }
      }
    }
    for (c = 0; c < size; c++) {
      for (r = 0; r <= size - 11; r++) {
        if (
          (grid[r][c] && !grid[r + 1][c] && grid[r + 2][c] && grid[r + 3][c] && grid[r + 4][c] && !grid[r + 5][c] && grid[r + 6][c] && !grid[r + 7][c] && !grid[r + 8][c] && !grid[r + 9][c] && !grid[r + 10][c]) ||
          (!grid[r][c] && !grid[r + 1][c] && !grid[r + 2][c] && !grid[r + 3][c] && grid[r + 4][c] && !grid[r + 5][c] && grid[r + 6][c] && grid[r + 7][c] && grid[r + 8][c] && !grid[r + 9][c] && grid[r + 10][c])
        ) {
          score += 40;
        }
      }
    }

    // Regla 4: proporción de módulos oscuros
    var dark = 0;
    for (r = 0; r < size; r++) {
      for (c = 0; c < size; c++) {
        if (grid[r][c]) dark++;
      }
    }
    var pct = (dark * 100) / (size * size);
    var prev5 = Math.floor(Math.abs(pct - 50) / 5);
    score += prev5 * 10;
    return score;
  }

  function encode(text) {
    var bytes = utf8Bytes(text || "");
    var ver = 0;
    for (var v = 1; v < VERSION_M.length; v++) {
      var capBits = VERSION_M[v][0] * 8;
      var headerBits = 4 + (v <= 9 ? 8 : 16);
      if (headerBits + bytes.length * 8 <= capBits) {
        ver = v;
        break;
      }
    }
    if (ver === 0) {
      throw new Error("El enlace es demasiado largo para el QR (máximo ~213 bytes).");
    }

    var spec = VERSION_M[ver];
    var totalDataCw = spec[0];
    var g1Blocks = spec[1];
    var g1DataCw = spec[2];
    var g2Blocks = spec[3];
    var g2DataCw = spec[4];
    var ecPerBlock = spec[5];

    // Construir flujo de bits de datos (Modo Byte = 0100)
    var bits = [];
    function pushBits(val, len) {
      for (var b = len - 1; b >= 0; b--) {
        bits.push((val >>> b) & 1);
      }
    }
    pushBits(4, 4);
    pushBits(bytes.length, ver <= 9 ? 8 : 16);
    for (var bi = 0; bi < bytes.length; bi++) {
      pushBits(bytes[bi], 8);
    }

    var maxBits = totalDataCw * 8;
    var termLen = Math.min(4, maxBits - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);

    var dataCw = [];
    for (var p = 0; p < bits.length; p += 8) {
      var byteVal = 0;
      for (var k = 0; k < 8; k++) byteVal = (byteVal << 1) | bits[p + k];
      dataCw.push(byteVal);
    }
    var padIdx = 0;
    while (dataCw.length < totalDataCw) {
      dataCw.push(padIdx % 2 === 0 ? 0xec : 0x11);
      padIdx++;
    }

    // Dividir en bloques e intercalar datos + ECC
    var blocks = [];
    var ecBlocks = [];
    var offset = 0;
    for (var b1 = 0; b1 < g1Blocks; b1++) {
      var blk1 = dataCw.slice(offset, offset + g1DataCw);
      offset += g1DataCw;
      blocks.push(blk1);
      ecBlocks.push(rsComputeRemainder(blk1, ecPerBlock));
    }
    for (var b2 = 0; b2 < g2Blocks; b2++) {
      var blk2 = dataCw.slice(offset, offset + g2DataCw);
      offset += g2DataCw;
      blocks.push(blk2);
      ecBlocks.push(rsComputeRemainder(blk2, ecPerBlock));
    }

    var allCw = [];
    var maxDataLen = Math.max(g1DataCw, g2DataCw);
    for (var dIdx = 0; dIdx < maxDataLen; dIdx++) {
      for (var bl = 0; bl < blocks.length; bl++) {
        if (dIdx < blocks[bl].length) allCw.push(blocks[bl][dIdx]);
      }
    }
    for (var eIdx = 0; eIdx < ecPerBlock; eIdx++) {
      for (var eb = 0; eb < ecBlocks.length; eb++) {
        allCw.push(ecBlocks[eb][eIdx]);
      }
    }

    var size = ver * 4 + 17;
    var base = new Array(size);
    var isFunc = new Array(size);
    for (var r = 0; r < size; r++) {
      base[r] = new Uint8Array(size);
      isFunc[r] = new Uint8Array(size);
    }

    function setFunc(row, col, dark) {
      base[row][col] = dark ? 1 : 0;
      isFunc[row][col] = 1;
    }

    function drawFinder(topR, leftC) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc = -1; dc <= 7; dc++) {
          var rr = topR + dr;
          var cc = leftC + dc;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          var inside =
            dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
             (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setFunc(rr, cc, inside);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Patrones de alineamiento
    var centers = ALIGN_CENTERS[ver];
    for (var i1 = 0; i1 < centers.length; i1++) {
      for (var i2 = 0; i2 < centers.length; i2++) {
        var cr = centers[i1];
        var cc = centers[i2];
        if ((cr <= 8 && cc <= 8) || (cr <= 8 && cc >= size - 9) || (cr >= size - 9 && cc <= 8)) {
          continue;
        }
        for (var ar = -2; ar <= 2; ar++) {
          for (var ac = -2; ac <= 2; ac++) {
            var dark = Math.max(Math.abs(ar), Math.abs(ac)) !== 1;
            setFunc(cr + ar, cc + ac, dark);
          }
        }
      }
    }

    // Timing patterns
    for (var t = 8; t < size - 8; t++) {
      setFunc(6, t, t % 2 === 0);
      setFunc(t, 6, t % 2 === 0);
    }

    // Módulo oscuro fijo
    setFunc(size - 8, 8, true);

    // Reservar áreas de formato
    for (var f = 0; f <= 8; f++) {
      if (f !== 6) {
        isFunc[8][f] = 1;
        isFunc[f][8] = 1;
      }
    }
    for (var f2 = 0; f2 < 8; f2++) {
      isFunc[8][size - 1 - f2] = 1;
      if (f2 < 7) isFunc[size - 1 - f2][8] = 1;
    }

    // Información de versión (V7..V10)
    if (ver >= 7) {
      var vBits = versionBits(ver);
      for (var vi = 0; vi < 18; vi++) {
        var bit = (vBits >>> vi) & 1;
        var a = Math.floor(vi / 3);
        var b = size - 11 + (vi % 3);
        setFunc(b, a, bit === 1);
        setFunc(a, b, bit === 1);
      }
    }

    // Colocar bits de datos en zigzag
    var totalBits = allCw.length * 8;
    var bitPos = 0;
    var up = true;
    for (var col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (var step = 0; step < size; step++) {
        var row = up ? size - 1 - step : step;
        for (var dx = 0; dx < 2; dx++) {
          var c = col - dx;
          if (!isFunc[row][c]) {
            var val = 0;
            if (bitPos < totalBits) {
              var cw = allCw[bitPos >> 3];
              val = (cw >>> (7 - (bitPos & 7))) & 1;
              bitPos++;
            }
            base[row][c] = val;
          }
        }
      }
      up = !up;
    }

    // Probar las 8 máscaras y elegir la de menor penalización
    var bestGrid = null;
    var bestScore = Infinity;

    for (var m = 0; m < 8; m++) {
      var grid = new Array(size);
      for (var gr = 0; gr < size; gr++) {
        grid[gr] = new Uint8Array(base[gr]);
        for (var gc = 0; gc < size; gc++) {
          if (!isFunc[gr][gc] && maskCondition(m, gr, gc)) {
            grid[gr][gc] ^= 1;
          }
        }
      }

      // Escribir bits de formato para máscara m
      var fmt = formatBitsM(m);
      for (var fb = 0; fb < 15; fb++) {
        var fBit = (fmt >>> fb) & 1;
        // Copia 1 (LSB=0 en (0,8) hasta MSB=14 en (8,0))
        if (fb < 6) grid[fb][8] = fBit;
        else if (fb === 6) grid[7][8] = fBit;
        else if (fb === 7) grid[8][8] = fBit;
        else if (fb === 8) grid[8][7] = fBit;
        else grid[8][14 - fb] = fBit;

        // Copia 2
        if (fb < 8) grid[8][size - 1 - fb] = fBit;
        else grid[size - 15 + fb][8] = fBit;
      }

      var sc = penaltyScore(grid, size);
      if (sc < bestScore) {
        bestScore = sc;
        bestGrid = grid;
      }
    }

    return { version: ver, size: size, modules: bestGrid };
  }

  function toSvg(text, quietZone) {
    var q = typeof quietZone === "number" ? quietZone : 4;
    var qr = encode(text);
    var total = qr.size + q * 2;
    var d = [];
    for (var r = 0; r < qr.size; r++) {
      for (var c = 0; c < qr.size; c++) {
        if (qr.modules[r][c]) {
          d.push("M" + (c + q) + "," + (r + q) + "h1v1h-1z");
        }
      }
    }
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      total +
      " " +
      total +
      '" shape-rendering="crispEdges">' +
      '<rect width="100%" height="100%" fill="#ffffff"/>' +
      '<path fill="#000000" d="' +
      d.join("") +
      '"/></svg>'
    );
  }

  function drawCanvas(canvas, text, pixelSize, quietZone) {
    var q = typeof quietZone === "number" ? quietZone : 4;
    var qr = encode(text);
    var total = qr.size + q * 2;
    var target = pixelSize || 320;
    var cell = Math.max(2, Math.floor(target / total));
    var dim = cell * total;
    canvas.width = dim;
    canvas.height = dim;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, dim, dim);
    ctx.fillStyle = "#000000";
    for (var r = 0; r < qr.size; r++) {
      for (var c = 0; c < qr.size; c++) {
        if (qr.modules[r][c]) {
          ctx.fillRect((c + q) * cell, (r + q) * cell, cell, cell);
        }
      }
    }
    return qr;
  }

  window.SEN_QR = {
    encode: encode,
    toSvg: toSvg,
    drawCanvas: drawCanvas
  };
})();
