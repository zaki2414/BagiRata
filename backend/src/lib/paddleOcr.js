import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { PaddleOcrService } from "ppu-paddle-ocr";

// Runs fully on our own server (ONNX Runtime) - no API key, the photo never leaves it.
// The PP-OCRv6 models (Apache 2.0, ~36 MB) are committed in backend/models rather than
// downloaded by the library on first use: it caches them in the home directory, which is
// read-only on Vercel. One shared instance of each is reused across requests since
// loading is the slow part.
//
// Two models because, measured on real receipts, they fail differently: tiny keeps
// prices and layout right but garbles names ("Ye/law", "Bue"), small reads names well
// ("Yellaw", "Blue") but drops or scrambles prices on small photos.
//
// Each path is spelled out in full so Vercel's file tracing can see it and ship the file.
const MODELS = {
  tiny: {
    detection: new URL("../../models/PP-OCRv6_tiny_det.ort", import.meta.url),
    recognition: new URL("../../models/PP-OCRv6_tiny_rec.ort", import.meta.url),
    charactersDictionary: new URL("../../models/ppocrv6_tiny_dict.txt", import.meta.url),
  },
  small: {
    detection: new URL("../../models/PP-OCRv6_small_det.ort", import.meta.url),
    recognition: new URL("../../models/PP-OCRv6_small_rec.ort", import.meta.url),
    charactersDictionary: new URL("../../models/ppocrv6_dict.txt", import.meta.url),
  },
};
const services = {};

async function loadModel(tier) {
  const entries = Object.entries(MODELS[tier]).map(async ([part, url]) => {
    const file = await readFile(url);
    return [part, file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)];
  });
  return Object.fromEntries(await Promise.all(entries));
}

function getService(tier) {
  if (!services[tier]) {
    services[tier] = (async () => {
      const service = new PaddleOcrService({
        model: await loadModel(tier),
        // By default ONNX Runtime starts a thread per core it sees, which on a host that
        // only grants us one (Vercel, small containers) leaves them fighting over it:
        // measured 24s per photo, against under 2s with a single thread.
        session: { intraOpNumThreads: 1 },
      });
      await service.initialize();
      return service;
    })();
    // A failed load must not poison every later request - let the next one retry.
    services[tier].catch(() => {
      delete services[tier];
    });
  }
  return services[tier];
}

// Measured on real receipts: enlarging small photos to this size recovered prices that
// were cut off at native size ("Rp 10.00" -> "Rp10.000"); going to 2000 added nothing.
const MIN_LONG_EDGE = 1600;

async function preprocessForOcr(imageBuffer) {
  // Apply EXIF orientation first, so the dimensions below are the upright ones.
  const { data, info } = await sharp(imageBuffer).rotate().png().toBuffer({ resolveWithObject: true });
  const longEdge = Math.max(info.width, info.height);
  if (longEdge >= MIN_LONG_EDGE) return data;

  return sharp(data)
    .resize({
      width: Math.round((info.width * MIN_LONG_EDGE) / longEdge),
      kernel: sharp.kernel.lanczos3,
    })
    .png()
    .toBuffer();
}

async function recognize(tier, image) {
  const service = await getService(tier);
  const { text } = await service.recognize(
    image.buffer.slice(image.byteOffset, image.byteOffset + image.byteLength)
  );
  return text.trim();
}

// Returns { text, nameText }: text is the reading to trust for prices, nameText a second
// reading of the same photo that's better at letters ("" if that one failed).
export async function detectReceiptText(imageBuffer) {
  const image = await preprocessForOcr(imageBuffer);
  const text = await recognize("tiny", image);
  const nameText = await recognize("small", image).catch((err) => {
    console.warn(`Second OCR reading failed, continuing with one: ${err.message}`);
    return "";
  });
  return { text, nameText };
}
