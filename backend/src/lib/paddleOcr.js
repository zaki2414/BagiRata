import sharp from "sharp";
import { PaddleOcrService, V6_SMALL_MODEL, V6_TINY_MODEL } from "ppu-paddle-ocr";

// Runs fully locally (ONNX Runtime) - no API key, the photo never leaves the server.
// The models (~36 MB) are downloaded once to ~/.cache/ppu-paddle-ocr on first use, and
// one shared instance of each is reused across requests since loading is the slow part.
//
// Two models because, measured on real receipts, they fail differently: tiny keeps
// prices and layout right but garbles names ("Ye/law", "Bue"), small reads names well
// ("Yellaw", "Blue") but drops or scrambles prices on small photos.
const MODELS = { tiny: V6_TINY_MODEL, small: V6_SMALL_MODEL };
const services = {};

function getService(tier) {
  if (!services[tier]) {
    services[tier] = (async () => {
      const service = new PaddleOcrService({ model: MODELS[tier] });
      await service.initialize();
      return service;
    })();
    // A failed first download must not poison every later request - let the next one retry.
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
