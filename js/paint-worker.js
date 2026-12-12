/* Mini Golf, paint-worker.js: paints hole pictures off the main thread. */
'use strict';
importScripts('physics.js', 'holes.js', 'art.js');
self.onmessage = e => {
  const { id, def, pack, index, theme, maxPix } = e.data;
  try {
    const L = self.MG.holeFromDef(def, { id: pack }, index);
    const fr = self.MG.art.frameFor(L, maxPix);
    const c = new OffscreenCanvas(fr.W, fr.H);
    const info = self.MG.art.paintHole(L, theme, c, fr);
    const rc = new OffscreenCanvas(Math.ceil(fr.W / 2), Math.ceil(fr.H / 2));
    self.MG.art.readLayer(rc, info.contours, fr);
    const img = c.transferToImageBitmap(), read = rc.transferToImageBitmap();
    self.postMessage({ id, img, read, frame: fr }, [img, read]);
  } catch (err) {
    self.postMessage({ id, error: String(err && err.stack || err) });
  }
};
