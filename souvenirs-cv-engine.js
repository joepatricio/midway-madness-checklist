/* Midway Souvenir CV Engine — 100% client-side, zero-dependency */
(function (root) {
  "use strict";

  var BG_R = 25, BG_G = 30, BG_B = 33;
  var COLS = 12;
  var FULL_ROWS = 15;
  var TOTAL_ROWS = 16;
  var LAST_ROW_COLS = 4;
  var TOTAL_SLOTS = FULL_ROWS * COLS + LAST_ROW_COLS; // 184

  function isModalBg(r, g, b) {
    return (
      Math.abs(r - BG_R) <= 22 &&
      Math.abs(g - BG_G) <= 22 &&
      Math.abs(b - BG_B) <= 22 &&
      b >= r - 6
    );
  }

  function bgDist(r, g, b) {
    return Math.abs(r - BG_R) + Math.abs(g - BG_G) + Math.abs(b - BG_B);
  }

  function decodeBase64(b64) {
    if (typeof atob === "function") {
      var bin = atob(b64);
      var out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, "base64"));
  }

  function buildMaskCoords(size, radius) {
    var coords = [];
    var half = size / 2;
    for (var y = 0; y < size; y++) {
      var ny = (y + 0.5 - half) / half;
      for (var x = 0; x < size; x++) {
        var nx = (x + 0.5 - half) / half;
        if (nx * nx + ny * ny <= radius * radius) {
          coords.push([x, y]);
        }
      }
    }
    return coords;
  }

  function loadReferenceBank(cvDb) {
    var size = cvDb.size;
    var radius = cvDb.radius;
    var coords = buildMaskCoords(size, radius);
    var n = coords.length;
    var refs = new Array(cvDb.items.length);
    for (var i = 0; i < cvDb.items.length; i++) {
      var bytes = decodeBase64(cvDb.items[i].d);
      var vec = new Float32Array(n);
      var sum = 0;
      for (var k = 0; k < n; k++) {
        var v = (bytes[k] / 255) * 6 - 3;
        vec[k] = v;
        sum += v;
      }
      var mean = sum / n;
      var normSq = 0;
      for (var k = 0; k < n; k++) {
        vec[k] -= mean;
        normSq += vec[k] * vec[k];
      }
      var invNorm = normSq > 1e-8 ? 1 / Math.sqrt(normSq) : 0;
      for (var k = 0; k < n; k++) vec[k] *= invNorm;
      refs[i] = { slug: cvDb.items[i].slug, vec: vec };
    }
    return { size: size, radius: radius, coords: coords, refs: refs };
  }

  // Find longest contiguous run of indices where arr[i] >= thresh
  function findRuns(arr, thresh, minLen) {
    var runs = [];
    var start = -1;
    for (var i = 0; i <= arr.length; i++) {
      var ok = i < arr.length && arr[i] >= thresh;
      if (ok && start === -1) {
        start = i;
      } else if (!ok && start !== -1) {
        if (i - start >= minLen) runs.push([start, i - 1]);
        start = -1;
      }
    }
    return runs;
  }

  // Locate the dark slate modal panel in a full-screen or cropped image
  function locatePanel(data, w, h) {
    // Check if already a cropped panel (corners or edges are modal bg)
    var step = Math.max(1, Math.floor(Math.min(w, h) / 250));
    var colCounts = new Float32Array(w);
    var rowCounts = new Float32Array(h);
    var totalSamples = 0;
    var bgSamples = 0;

    for (var y = 0; y < h; y += step) {
      for (var x = 0; x < w; x += step) {
        var idx = (y * w + x) * 4;
        totalSamples++;
        if (isModalBg(data[idx], data[idx + 1], data[idx + 2])) {
          colCounts[x]++;
          rowCounts[y]++;
          bgSamples++;
        }
      }
    }

    // If aspect ratio is tall (< 1.0) and a large fraction is modal bg, treat whole image as panel
    if (w / h < 1.0 && bgSamples / totalSamples > 0.25) {
      return { x0: 0, y0: 0, x1: w - 1, y1: h - 1 };
    }

    // Otherwise find the horizontal span of the modal panel
    var colSamplesPerCol = Math.ceil(h / step);
    var colFrac = new Float32Array(w);
    // Fill stepped columns by nearest sampled value
    for (var x = 0; x < w; x++) {
      var sx = Math.floor(x / step) * step;
      colFrac[x] = colCounts[sx] / colSamplesPerCol;
    }

    var minPanelW = Math.floor(w * 0.2);
    var xRuns = findRuns(colFrac, 0.22, minPanelW);
    if (!xRuns.length) return null;

    // Pick the widest horizontal run
    var bestX = xRuns[0];
    for (var i = 1; i < xRuns.length; i++) {
      if (xRuns[i][1] - xRuns[i][0] > bestX[1] - bestX[0]) bestX = xRuns[i];
    }
    var x0 = bestX[0];
    var x1 = bestX[1];

    // Now find the vertical span within [x0, x1]
    var rowFrac = new Float32Array(h);
    var panelColsSampled = Math.max(1, Math.ceil((x1 - x0 + 1) / step));
    for (var y = 0; y < h; y++) {
      var cnt = 0;
      for (var x = x0; x <= x1; x += step) {
        var idx = (y * w + x) * 4;
        if (isModalBg(data[idx], data[idx + 1], data[idx + 2])) cnt++;
      }
      rowFrac[y] = cnt / panelColsSampled;
    }

    var minPanelH = Math.floor(h * 0.4);
    var yRuns = findRuns(rowFrac, 0.22, minPanelH);
    if (!yRuns.length) return null;

    var bestY = yRuns[0];
    for (var i = 1; i < yRuns.length; i++) {
      if (yRuns[i][1] - yRuns[i][0] > bestY[1] - bestY[0]) bestY = yRuns[i];
    }

    return { x0: x0, y0: bestY[0], x1: x1, y1: bestY[1] };
  }

  // Merge runs separated by tiny gaps (<= maxGap px)
  function mergeRuns(runs, maxGap) {
    if (!runs.length) return [];
    var out = [runs[0].slice()];
    for (var i = 1; i < runs.length; i++) {
      var prev = out[out.length - 1];
      if (runs[i][0] - prev[1] <= maxGap) {
        prev[1] = runs[i][1];
      } else {
        out.push(runs[i].slice());
      }
    }
    return out;
  }

  // Locate the 12x16 grid (184 circular slots) inside the panel
  function detectGrid(data, w, h, panel) {
    var pw = panel.x1 - panel.x0 + 1;
    var ph = panel.y1 - panel.y0 + 1;

    // 1. Horizontal profile of non-background pixels across the lower 82% of panel
    //    (skipping the top header text "Collect every souvenir / Progress X / 184")
    var scanY0 = panel.y0 + Math.floor(ph * 0.1);
    var scanY1 = panel.y1 - Math.floor(ph * 0.02);
    var scanH = Math.max(1, scanY1 - scanY0 + 1);

    var colEnergy = new Float32Array(pw);
    for (var dx = 0; dx < pw; dx++) {
      var x = panel.x0 + dx;
      var nonBg = 0;
      for (var y = scanY0; y <= scanY1; y++) {
        var idx = (y * w + x) * 4;
        if (bgDist(data[idx], data[idx + 1], data[idx + 2]) > 35) nonBg++;
      }
      colEnergy[dx] = nonBg / scanH;
    }

    // Try thresholds to cleanly isolate 12 column bands
    var colBands = null;
    var minColW = Math.max(8, Math.floor(pw / 35));
    var thresholds = [0.20, 0.16, 0.25, 0.12, 0.30, 0.08];
    for (var t = 0; t < thresholds.length; t++) {
      var runs = findRuns(colEnergy, thresholds[t], minColW);
      runs = mergeRuns(runs, Math.max(1, Math.floor(pw / 300)));
      if (runs.length === COLS) {
        colBands = runs;
        break;
      }
    }
    if (!colBands) return null;

    // Validate uniform column widths & spacing
    var colWidths = colBands.map(function (b) { return b[1] - b[0] + 1; });
    var avgColW = colWidths.reduce(function (a, b) { return a + b; }, 0) / COLS;
    for (var i = 0; i < COLS; i++) {
      if (Math.abs(colWidths[i] - avgColW) / avgColW > 0.22) return null;
    }

    // 2. Vertical profile across columns 0..3 (which have all 16 rows!)
    var xLeft = panel.x0 + colBands[0][0];
    var xRight4 = panel.x0 + colBands[LAST_ROW_COLS - 1][1];
    var span4W = Math.max(1, xRight4 - xLeft + 1);

    var rowEnergy = new Float32Array(ph);
    for (var dy = 0; dy < ph; dy++) {
      var y = panel.y0 + dy;
      var nonBg = 0;
      for (var x = xLeft; x <= xRight4; x++) {
        var idx = (y * w + x) * 4;
        if (bgDist(data[idx], data[idx + 1], data[idx + 2]) > 35) nonBg++;
      }
      rowEnergy[dy] = nonBg / span4W;
    }

    // Find 16 icon row bands (filter out thin header text rows whose height < 0.55 * avgColW)
    var rowBands = null;
    var minRowH = Math.max(8, Math.floor(avgColW * 0.55));
    for (var t = 0; t < thresholds.length; t++) {
      var runs = findRuns(rowEnergy, thresholds[t], minRowH);
      runs = mergeRuns(runs, Math.max(1, Math.floor(ph / 400)));
      // Keep runs whose height is close to avgColW (excludes header/footer artifacts)
      var iconRuns = runs.filter(function (r) {
        var rh = r[1] - r[0] + 1;
        return rh >= avgColW * 0.65 && rh <= avgColW * 1.45;
      });
      if (iconRuns.length === TOTAL_ROWS) {
        rowBands = iconRuns;
        break;
      }
    }
    if (!rowBands) return null;

    var rowHeights = rowBands.map(function (b) { return b[1] - b[0] + 1; });
    var avgRowH = rowHeights.reduce(function (a, b) { return a + b; }, 0) / TOTAL_ROWS;
    if (avgColW / avgRowH < 0.8 || avgColW / avgRowH > 1.25) return null;

    // Verify row 16 columns 4..11 are empty modal background
    var lastRow = rowBands[TOTAL_ROWS - 1];
    var emptyCheckTotal = 0;
    var emptyCheckBg = 0;
    var xEmpty0 = panel.x0 + colBands[LAST_ROW_COLS][0];
    var xEmpty1 = panel.x0 + colBands[COLS - 1][1];
    for (var y = panel.y0 + lastRow[0]; y <= panel.y0 + lastRow[1]; y += 2) {
      for (var x = xEmpty0; x <= xEmpty1; x += 2) {
        var idx = (y * w + x) * 4;
        emptyCheckTotal++;
        if (bgDist(data[idx], data[idx + 1], data[idx + 2]) <= 35) emptyCheckBg++;
      }
    }
    if (emptyCheckTotal > 0 && emptyCheckBg / emptyCheckTotal < 0.85) {
      return null;
    }

    // Build 184 slot circles (cx, cy, radius)
    var slots = [];
    for (var r = 0; r < TOTAL_ROWS; r++) {
      var colsInRow = r < FULL_ROWS ? COLS : LAST_ROW_COLS;
      var cy = panel.y0 + (rowBands[r][0] + rowBands[r][1]) / 2;
      var rh = rowBands[r][1] - rowBands[r][0] + 1;
      for (var c = 0; c < colsInRow; c++) {
        var cx = panel.x0 + (colBands[c][0] + colBands[c][1]) / 2;
        var cw = colBands[c][1] - colBands[c][0] + 1;
        slots.push({
          index: slots.length,
          row: r,
          col: c,
          cx: cx,
          cy: cy,
          radius: Math.min(cw, rh) / 2
        });
      }
    }

    return {
      panel: panel,
      slots: slots,
      avgCellSize: (avgColW + avgRowH) / 2
    };
  }

  // Bilinear sample RGB at floating-point (fx, fy)
  function sampleRGB(data, w, h, fx, fy) {
    var x0 = Math.floor(fx);
    var y0 = Math.floor(fy);
    var x1 = Math.min(w - 1, Math.max(0, x0 + 1));
    var y1 = Math.min(h - 1, Math.max(0, y0 + 1));
    x0 = Math.min(w - 1, Math.max(0, x0));
    y0 = Math.min(h - 1, Math.max(0, y0));
    var dx = fx - x0;
    var dy = fy - y0;

    var i00 = (y0 * w + x0) * 4;
    var i10 = (y0 * w + x1) * 4;
    var i01 = (y1 * w + x0) * 4;
    var i11 = (y1 * w + x1) * 4;

    var w00 = (1 - dx) * (1 - dy);
    var w10 = dx * (1 - dy);
    var w01 = (1 - dx) * dy;
    var w11 = dx * dy;

    return [
      data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11,
      data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11,
      data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11
    ];
  }

  // Extract normalized grayscale descriptor + color/border scores for one circular slot
  function analyzeSlot(data, w, h, slot, bank) {
    var size = bank.size;
    var coords = bank.coords;
    var n = coords.length;
    var half = size / 2;
    var r = slot.radius;

    var vals = new Float32Array(n);
    var sum = 0;
    var interiorChromaSum = 0;
    var interiorHighChroma = 0;

    for (var k = 0; k < n; k++) {
      var nx = (coords[k][0] + 0.5 - half) / half;
      var ny = (coords[k][1] + 0.5 - half) / half;
      // Map normalized [-1, 1] onto the inner icon circle (scale 0.88 excludes outer metallic frame)
      var fx = slot.cx + nx * r * 0.88;
      var fy = slot.cy + ny * r * 0.88;
      var rgb = sampleRGB(data, w, h, fx, fy);
      var lum = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
      vals[k] = lum;
      sum += lum;

      var cmax = Math.max(rgb[0], rgb[1], rgb[2]);
      var cmin = Math.min(rgb[0], rgb[1], rgb[2]);
      var chroma = cmax - cmin;
      interiorChromaSum += chroma;
      if (chroma > 24) interiorHighChroma++;
    }

    var mean = sum / n;
    var normSq = 0;
    for (var k = 0; k < n; k++) {
      vals[k] -= mean;
      normSq += vals[k] * vals[k];
    }
    var invNorm = normSq > 1e-8 ? 1 / Math.sqrt(normSq) : 0;
    for (var k = 0; k < n; k++) vals[k] *= invNorm;

    // Sample the circular border ring (0.85..0.98 * r) for golden/bronze warmth vs cool gray
    var ringSamples = 36;
    var ringWarmSum = 0;
    var ringChromaSum = 0;
    for (var a = 0; a < ringSamples; a++) {
      var ang = (a / ringSamples) * Math.PI * 2;
      var cosA = Math.cos(ang);
      var sinA = Math.sin(ang);
      for (var rf = 0.86; rf <= 0.96; rf += 0.05) {
        var rgb = sampleRGB(data, w, h, slot.cx + cosA * r * rf, slot.cy + sinA * r * rf);
        var cmax = Math.max(rgb[0], rgb[1], rgb[2]);
        var cmin = Math.min(rgb[0], rgb[1], rgb[2]);
        ringChromaSum += cmax - cmin;
        ringWarmSum += Math.max(0, rgb[0] - rgb[2]);
      }
    }
    var ringCount = ringSamples * 3;
    var meanInteriorChroma = interiorChromaSum / n;
    var fracHighChroma = interiorHighChroma / n;
    var meanRingWarm = ringWarmSum / ringCount;
    var meanRingChroma = ringChromaSum / ringCount;

    // Combined color score: uncollected icons have near-zero interior chroma AND cool gray rim
    var colorScore = meanInteriorChroma + meanRingWarm * 1.5 + fracHighChroma * 40;

    return {
      vec: vals,
      meanInteriorChroma: meanInteriorChroma,
      fracHighChroma: fracHighChroma,
      meanRingWarm: meanRingWarm,
      meanRingChroma: meanRingChroma,
      colorScore: colorScore
    };
  }

  // Find optimal contiguous prefix split K in [0..184] where 0..K-1 are collected and K..183 are uncollected
  function findCollectedSplit(slotAnalyses) {
    var N = slotAnalyses.length;
    // Threshold separating colored (collected) from grayscale (uncollected)
    // Grayscale slots typically have colorScore < 12; colored slots typically > 35
    var THRESH = 18.0;

    var bestK = 0;
    var bestCost = Infinity;

    // Prefix sums of cost if slot i is labeled collected vs uncollected
    var costAsCollected = new Float64Array(N);
    var costAsUncollected = new Float64Array(N);
    for (var i = 0; i < N; i++) {
      var s = slotAnalyses[i].colorScore;
      costAsCollected[i] = s < THRESH ? (THRESH - s) : 0;
      costAsUncollected[i] = s >= THRESH ? (s - THRESH) : 0;
    }

    var totalUncollected = 0;
    for (var i = 0; i < N; i++) totalUncollected += costAsUncollected[i];

    var prefixCollected = 0;
    var suffixUncollected = totalUncollected;

    for (var k = 0; k <= N; k++) {
      var cost = prefixCollected + suffixUncollected;
      if (cost < bestCost) {
        bestCost = cost;
        bestK = k;
      }
      if (k < N) {
        prefixCollected += costAsCollected[k];
        suffixUncollected -= costAsUncollected[k];
      }
    }

    return {
      collectedCount: bestK,
      threshold: THRESH
    };
  }

  // Hungarian algorithm (Jonker-Volgenant / Kuhn-Munkres) for maximum-weight 1-to-1 assignment
  // Maximize sum of sim[i][j] for i in 0..N-1, j in 0..N-1
  function solveAssignment(sim, N) {
    // Convert maximization to minimization: cost[i][j] = 2.0 - sim[i][j] (since sim in [-1, 1])
    var u = new Float64Array(N + 1);
    var v = new Float64Array(N + 1);
    var p = new Int32Array(N + 1);
    var way = new Int32Array(N + 1);

    for (var i = 1; i <= N; i++) {
      p[0] = i;
      var j0 = 0;
      var minv = new Float64Array(N + 1);
      var used = new Uint8Array(N + 1);
      for (var j = 0; j <= N; j++) minv[j] = Infinity;

      do {
        used[j0] = 1;
        var i0 = p[j0];
        var delta = Infinity;
        var j1 = 0;
        var rowOffset = (i0 - 1) * N;

        for (var j = 1; j <= N; j++) {
          if (!used[j]) {
            var cur = (2.0 - sim[rowOffset + (j - 1)]) - u[i0] - v[j];
            if (cur < minv[j]) {
              minv[j] = cur;
              way[j] = j0;
            }
            if (minv[j] < delta) {
              delta = minv[j];
              j1 = j;
            }
          }
        }
        for (var j = 0; j <= N; j++) {
          if (used[j]) {
            u[p[j]] += delta;
            v[j] -= delta;
          } else {
            minv[j] -= delta;
          }
        }
        j0 = j1;
      } while (p[j0] !== 0);

      do {
        var j1 = way[j0];
        p[j0] = p[j1];
        j0 = j1;
      } while (j0 !== 0);
    }

    // assignment[row] = col (0-indexed)
    var assignment = new Int32Array(N);
    for (var j = 1; j <= N; j++) {
      assignment[p[j] - 1] = j - 1;
    }
    return assignment;
  }

  function analyzeImageData(imageData, cvDb) {
    if (!cvDb || !Array.isArray(cvDb.items) || cvDb.items.length !== TOTAL_SLOTS) {
      return { ok: false, error: "CV reference database (souvenirs-cv.js) is missing or invalid." };
    }

    var w = imageData.width;
    var h = imageData.height;
    var data = imageData.data;

    var panel = locatePanel(data, w, h);
    if (!panel) {
      return {
        ok: false,
        error: "Could not locate the souvenir tracker panel. Please upload a clean, unclipped screenshot of the 184-souvenir tracker."
      };
    }

    var grid = detectGrid(data, w, h, panel);
    if (!grid || grid.slots.length !== TOTAL_SLOTS) {
      return {
        ok: false,
        error: "Could not detect all 184 souvenir slots (12×15 + 4). Please ensure the entire tracker grid is visible and not scrolled or clipped."
      };
    }

    var bank = loadReferenceBank(cvDb);
    var N = TOTAL_SLOTS;
    var analyses = new Array(N);
    for (var i = 0; i < N; i++) {
      analyses[i] = analyzeSlot(data, w, h, grid.slots[i], bank);
    }

    var split = findCollectedSplit(analyses);
    var K = split.collectedCount;

    // Compute 184x184 cosine similarity matrix
    var sim = new Float32Array(N * N);
    var vecLen = bank.coords.length;
    for (var i = 0; i < N; i++) {
      var sv = analyses[i].vec;
      var rowOff = i * N;
      for (var j = 0; j < N; j++) {
        var rv = bank.refs[j].vec;
        var dot = 0;
        for (var k = 0; k < vecLen; k++) dot += sv[k] * rv[k];
        sim[rowOff + j] = dot;
      }
    }

    var assignment = solveAssignment(sim, N);

    var collected = [];
    var lowConfidenceCount = 0;

    for (var i = 0; i < K; i++) {
      var refIdx = assignment[i];
      var rowOff = i * N;
      var score = sim[rowOff + refIdx];

      // Find best alternative score for margin calculation
      var secondBest = -2;
      for (var j = 0; j < N; j++) {
        if (j !== refIdx && sim[rowOff + j] > secondBest) {
          secondBest = sim[rowOff + j];
        }
      }
      var margin = score - secondBest;
      var nearBoundary = i >= K - 2 && analyses[i].colorScore < 26;
      var lowConf = score < 0.65 || margin < 0.04 || nearBoundary;
      if (lowConf) lowConfidenceCount++;

      collected.push({
        slotIndex: i,
        slug: bank.refs[refIdx].slug,
        score: score,
        margin: margin,
        colorScore: analyses[i].colorScore,
        lowConfidence: lowConf
      });
    }

    return {
      ok: true,
      collectedCount: K,
      totalSlots: N,
      lowConfidenceCount: lowConfidenceCount,
      collected: collected,
      grid: grid
    };
  }

  var api = {
    analyzeImageData: analyzeImageData,
    locatePanel: locatePanel,
    detectGrid: detectGrid
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.MidwayCV = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
