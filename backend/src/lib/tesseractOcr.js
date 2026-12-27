import sharp from "sharp";
import { createWorker, PSM } from "tesseract.js";

// Runs fully locally (WASM) - no API key, no billing account, no external service.
// The worker is expensive to spin up (loads language data), so one shared instance is
// reused across requests instead of creating a new one per upload.
let workerPromise = null;

function getWorker() {
  if (!workerPromise) {
    workerPromise = createWorker(["ind", "eng"]).then(async (worker) => {
      // Tried forcing PSM SINGLE_BLOCK on the assumption receipts are one column -
      // measured against a real two-column receipt (name+qty on the left, line total
      // offset to the right) and it was worse: it merges the two columns into
      // interleaved garbage. PSM AUTO instead reads each column as its own coherent,
      // correctly-ordered block, which the parser can work with - but it has to be
      // set explicitly: leaving tessedit_pageseg_mode unset does NOT fall back to
      // AUTO in practice (measured), it produces the same garbled merging as
      // SINGLE_BLOCK did. preserve_interword_spaces keeps the gap between an item
      // name and its price intact, which the line parser relies on to tell them apart.
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.AUTO,
        preserve_interword_spaces: "1",
      });
      return worker;
    });
  }
  return workerPromise;
}

const TARGET_LONG_EDGE = 2000;

// Cheap, broadly-safe preprocessing before OCR - no model training involved, just
// classic image cleanup that measurably helps Tesseract's LSTM engine: correct EXIF
// orientation, grayscale (color adds noise, not signal, for character shapes), mild
// sharpening, and upscaling photos too small for thermal-printer-sized fonts to
// resolve clearly. (sharp's .normalize() was tried too, but on already-good-contrast
// receipts it posterized the image badly enough to make OCR *worse* - measured, not
// assumed - so it's deliberately left out.)
async function preprocessForOcr(imageBuffer) {
  const oriented = sharp(imageBuffer).rotate();
  const { width = 0, height = 0 } = await oriented.metadata();
  const longEdge = Math.max(width, height);
  const scale = longEdge > 0 && longEdge < TARGET_LONG_EDGE ? TARGET_LONG_EDGE / longEdge : 1;

  let pipeline = oriented.grayscale().sharpen();
  if (scale > 1) {
    pipeline = pipeline.resize({ width: Math.round(width * scale), kernel: sharp.kernel.lanczos3 });
  }
  return pipeline.toBuffer();
}

export function isOcrConfigured() {
  return true;
}

export async function detectReceiptText(imageBuffer) {
  const worker = await getWorker();
  const preprocessed = await preprocessForOcr(imageBuffer);
  const {
    data: { text },
  } = await worker.recognize(preprocessed);
  return text;
}
