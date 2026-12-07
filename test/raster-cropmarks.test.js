// Raster crop-mark detection: flattened PDFs and JPG/PNG images with crop marks baked into pixels.
const test = require('node:test');
const assert = require('node:assert/strict');
const PDFLib = require('pdf-lib');
const { addBleed, findRasterCropMarks } = require('../src/bleed.js');
const fx = require('./fixtures.js');
const { checkOutput } = require('./invariants.js');

const MM = fx.MM;
const opts = {
  bleedMm: 3, mode: 'mirror', sliverMm: 0.5, marks: false, markOffsetMm: 3, markLenMm: 5,
  markWeightPt: 0.25,
};

/** Create a white RGBA canvas of (pxW x pxH) with simple drawing helpers in PDF page coordinates. */
function makeCanvas(wMm, hMm, dpi = 240) {
  const W = wMm * MM, H = hMm * MM;
  const pxW = Math.round((W / 72) * dpi), pxH = Math.round((H / 72) * dpi);
  const data = new Uint8ClampedArray(pxW * pxH * 4).fill(255);
  const media = { x0: 0, y0: 0, x1: W, y1: H };
  const toPxX = (xPt) => (xPt / W) * pxW;
  const toPxY = (yPt) => ((H - yPt) / H) * pxH;

  function fillRect(x0, y0, x1, y1, [r, g, b, a = 255]) {
    const px0 = Math.max(0, Math.floor(toPxX(x0))), px1 = Math.min(pxW, Math.ceil(toPxX(x1)));
    const py0 = Math.max(0, Math.floor(toPxY(y1))), py1 = Math.min(pxH, Math.ceil(toPxY(y0)));
    for (let y = py0; y < py1; y++) {
      for (let x = px0; x < px1; x++) {
        const i = (y * pxW + x) * 4;
        data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a;
      }
    }
  }

  // Anti-aliased axis-aligned stroke in page points.
  function strokeLine(vert, pPt, aPt, bPt, wPt = 0.5, shade = 0) {
    const ptPerPx = 72 / dpi;
    const half = wPt / 2;
    const loP = vert ? toPxX(pPt - half) : toPxY(pPt + half);
    const hiP = vert ? toPxX(pPt + half) : toPxY(pPt - half);
    const loU = Math.max(0, Math.floor(vert ? toPxY(bPt) : toPxX(aPt)));
    const hiU = Math.min(vert ? pxH : pxW, Math.ceil(vert ? toPxY(aPt) : toPxX(bPt)));
    const pStart = Math.max(0, Math.floor(loP));
    const pEnd = Math.min(vert ? pxW : pxH, Math.ceil(hiP));
    for (let p = pStart; p < pEnd; p++) {
      const cov = Math.max(0, Math.min(p + 1, hiP) - Math.max(p, loP));
      if (cov <= 0) continue;
      for (let u = loU; u < hiU; u++) {
        const x = vert ? p : u, y = vert ? u : p;
        const i = (y * pxW + x) * 4;
        const v = Math.round(data[i] * (1 - cov) + shade * cov);
        data[i] = v; data[i + 1] = v; data[i + 2] = v; data[i + 3] = 255;
      }
    }
  }

  function drawCropMarks(trim, { offset = 3 * MM, len = 3 * MM, width = 0.5, omit = [] } = {}) {
    const list = [
      [true, trim.x0, trim.y0 - offset - len, trim.y0 - offset],
      [true, trim.x0, trim.y1 + offset, trim.y1 + offset + len],
      [true, trim.x1, trim.y0 - offset - len, trim.y0 - offset],
      [true, trim.x1, trim.y1 + offset, trim.y1 + offset + len],
      [false, trim.y0, trim.x0 - offset - len, trim.x0 - offset],
      [false, trim.y0, trim.x1 + offset, trim.x1 + offset + len],
      [false, trim.y1, trim.x0 - offset - len, trim.x0 - offset],
      [false, trim.y1, trim.x1 + offset, trim.x1 + offset + len],
    ];
    list.forEach((m, i) => { if (!omit.includes(i)) strokeLine(...m, width); });
  }

  return { data, pxW, pxH, media, fillRect, strokeLine, drawCropMarks };
}

test('findRasterCropMarks: 8 crisp corner marks on a 112 x 152 mm badge page -> 100 x 140 mm', () => {
  const c = makeCanvas(112, 152, 300);
  const trim = { x0: 6 * MM, y0: 6 * MM, x1: 106 * MM, y1: 146 * MM };
  c.drawCropMarks(trim, { offset: 3 * MM, len: 3 * MM, width: 1.0 });
  const diag = {};
  const found = findRasterCropMarks(c.data, c.pxW, c.pxH, c.media, diag);
  assert.ok(found, `expected match, got diag=${JSON.stringify(diag)}`);
  assert.equal(found.score, 8);
  assert.ok(Math.abs((found.x1 - found.x0) / MM - 100) < 0.2);
  assert.ok(Math.abs((found.y1 - found.y0) / MM - 140) < 0.2);
});

test('findRasterCropMarks: thin 0.25 pt anti-aliased marks at 200 dpi are detected', () => {
  const c = makeCanvas(120, 160, 200);
  const trim = { x0: 10 * MM, y0: 10 * MM, x1: 110 * MM, y1: 150 * MM };
  c.drawCropMarks(trim, { offset: 3 * MM, len: 5 * MM, width: 0.25 });
  const found = findRasterCropMarks(c.data, c.pxW, c.pxH, c.media);
  assert.ok(found);
  assert.equal(found.score, 8);
  assert.ok(Math.abs((found.x1 - found.x0) / MM - 100) < 0.25);
  assert.ok(Math.abs((found.y1 - found.y0) / MM - 140) < 0.25);
});

test('findRasterCropMarks: 7 of 8 marks detected; 6 of 8 rejected', () => {
  const trim = { x0: 10 * MM, y0: 10 * MM, x1: 110 * MM, y1: 150 * MM };
  const c7 = makeCanvas(120, 160, 240);
  c7.drawCropMarks(trim, { omit: [2] });
  const f7 = findRasterCropMarks(c7.data, c7.pxW, c7.pxH, c7.media);
  assert.ok(f7);
  assert.equal(f7.score, 7);

  const c6 = makeCanvas(120, 160, 240);
  c6.drawCropMarks(trim, { omit: [2, 5] });
  assert.equal(findRasterCropMarks(c6.data, c6.pxW, c6.pxH, c6.media), null);
});

test('findRasterCropMarks: filled artwork touching trim still passes; drawn dieline border is rejected', () => {
  const trim = { x0: 6 * MM, y0: 6 * MM, x1: 106 * MM, y1: 146 * MM };
  const cFill = makeCanvas(112, 152, 240);
  cFill.fillRect(trim.x0, trim.y0, trim.x1, trim.y0 + 20 * MM, [0, 160, 140]);
  cFill.drawCropMarks(trim, { offset: 3 * MM, len: 3 * MM, width: 0.75 });
  const fFill = findRasterCropMarks(cFill.data, cFill.pxW, cFill.pxH, cFill.media);
  assert.ok(fFill, 'filled artwork touching the trim must not trigger the drawn-edge rejection');

  const cDieline = makeCanvas(112, 152, 240);
  cDieline.drawCropMarks(trim, { offset: 3 * MM, len: 3 * MM, width: 0.75 });
  cDieline.strokeLine(false, trim.y0, trim.x0, trim.x1, 0.5);
  cDieline.strokeLine(false, trim.y1, trim.x0, trim.x1, 0.5);
  cDieline.strokeLine(true, trim.x0, trim.y0, trim.y1, 0.5);
  cDieline.strokeLine(true, trim.x1, trim.y0, trim.y1, 0.5);
  assert.equal(findRasterCropMarks(cDieline.data, cDieline.pxW, cDieline.pxH, cDieline.media), null);
});

test('findRasterCropMarks: 3 pt thick "marks" are rejected', () => {
  const c = makeCanvas(120, 160, 240);
  const trim = { x0: 10 * MM, y0: 10 * MM, x1: 110 * MM, y1: 150 * MM };
  c.drawCropMarks(trim, { offset: 3 * MM, len: 5 * MM, width: 3.0 });
  assert.equal(findRasterCropMarks(c.data, c.pxW, c.pxH, c.media), null);
});

test('findRasterCropMarks: two non-concentric mark sets return null with ambiguous reason', () => {
  const c = makeCanvas(140, 180, 240);
  c.drawCropMarks({ x0: 15 * MM, y0: 15 * MM, x1: 115 * MM, y1: 155 * MM }, { offset: 3 * MM, len: 5 * MM });
  c.drawCropMarks({ x0: 25 * MM, y0: 25 * MM, x1: 125 * MM, y1: 165 * MM }, { offset: 3 * MM, len: 5 * MM });
  const diag = {};
  assert.equal(findRasterCropMarks(c.data, c.pxW, c.pxH, c.media, diag), null);
  assert.equal(diag.reason, 'ambiguous');
});

test('addBleed uses rasterCropMarks fallback for flattened PDF and skips it when TrimBox exists', async () => {
  const media = [112 * MM, 152 * MM];
  const srcNoTrim = await fx.page({ media, content: '' });
  let calls = 0;
  const r = await addBleed(PDFLib, srcNoTrim, 'pdf', {
    ...opts,
    rasterCropMarks: async (idx, m) => {
      calls++;
      assert.equal(idx, 0);
      return { x0: 6 * MM, y0: 6 * MM, x1: 106 * MM, y1: 146 * MM, score: 8 };
    },
  });
  assert.equal(calls, 1);
  await checkOutput(r.bytes, { trimMm: [100, 140], bleedMm: 3, source: srcNoTrim });
  assert.equal(r.pages[0].from, 'rasterised crop marks');
  assert.ok(r.warnings.some((w) => /rasterised crop marks/.test(w)), r.warnings.join(' | '));

  // When TrimBox is already set, rasterCropMarks must never be called.
  const srcWithTrim = await fx.page({ media, trim: fx.mmRect(6, 6, 100, 140), content: '' });
  let skippedCalls = 0;
  await addBleed(PDFLib, srcWithTrim, 'pdf', {
    ...opts,
    rasterCropMarks: async () => { skippedCalls++; return null; },
  });
  assert.equal(skippedCalls, 0);
});

test('addBleed uses rasterCropMarks for PNG images in Auto mode', async () => {
  const png = fx.png({ width: 400, height: 500, dpi: 300 });
  const W = (400 / 300) * 72, H = (500 / 300) * 72;
  const r = await addBleed(PDFLib, png, 'png', {
    ...opts,
    rasterCropMarks: async (idx, m) => {
      assert.equal(idx, 0);
      assert.ok(Math.abs(m.x1 - W) < 0.01 && Math.abs(m.y1 - H) < 0.01);
      return { x0: 10, y0: 12, x1: W - 10, y1: H - 12, score: 8 };
    },
  });
  assert.equal(r.pages[0].from, 'rasterised crop marks');
  assert.ok(Math.abs(r.pages[0].wMm - (W - 20) / MM) < 0.1);
  assert.ok(Math.abs(r.pages[0].hMm - (H - 24) / MM) < 0.1);
  assert.ok(r.warnings.some((w) => /rasterised crop marks in the image/.test(w)), r.warnings.join(' | '));
});
