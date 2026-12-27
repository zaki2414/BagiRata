// Vercel rejects request bodies over 4.5 MB, which a single phone photo can exceed. OCR
// doesn't use more than about 2000px anyway, so shrinking first loses nothing and makes
// the upload much faster on mobile data.
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
const MAX_LONG_EDGE = 2000;
const QUALITIES = [0.9, 0.8, 0.65, 0.5];

function toJpeg(canvas, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

async function shrinkImage(file, maxBytes) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file); // applies the photo's EXIF rotation
  } catch {
    return file; // a format this browser can't decode - let the server try
  }

  const scale = Math.min(1, MAX_LONG_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= maxBytes) {
    bitmap.close();
    return file;
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  let blob = null;
  for (const quality of QUALITIES) {
    blob = await toJpeg(canvas, quality);
    if (blob && blob.size <= maxBytes) break;
  }
  return blob ? new File([blob], file.name, { type: "image/jpeg" }) : file;
}

// All photos of a receipt go up in one request, so they share the size budget.
export async function shrinkForUpload(files) {
  const maxBytes = Math.floor(MAX_TOTAL_BYTES / files.length);
  const shrunk = [];
  for (const file of files) shrunk.push(await shrinkImage(file, maxBytes)); // one at a time: decoded photos are memory-heavy on phones
  return shrunk;
}
