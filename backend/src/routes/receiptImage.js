import { Router } from "express";
import multer from "multer";
import { prisma } from "../lib/prisma.js";
import { detectReceiptText } from "../lib/paddleOcr.js";
import { isAiTextParsingConfigured, parseReceiptPhotoWithAI } from "../lib/aiTextParser.js";
import { parseReceiptText } from "../lib/receiptParser.js";

export const receiptImageRouter = Router({ mergeParams: true });

const MAX_IMAGES = 5; // e.g. a long receipt split across a couple of photos

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB per file
});

const handleUpload = (req, res, next) => {
  upload.array("images", MAX_IMAGES)(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: `Upload failed: ${err.message}` });
    }
    if (err) return next(err);
    next();
  });
};

// The AI reads messy OCR text far better than the regex parser, but it's a free external
// service that can be throttled or down - so the regex parser stays as the fallback and
// a photo upload never fails because of the AI.
async function extractItems(text, nameText) {
  if (text && isAiTextParsingConfigured()) {
    try {
      const parsed = await parseReceiptPhotoWithAI({ text, nameText });
      if (parsed.items.length > 0) return parsed;
    } catch (err) {
      console.warn(`AI receipt parsing failed, using the regex parser: ${err.message}`);
    }
  }
  return parseReceiptText(text);
}

// POST /api/receipts/:receiptId/image - read the items off one or more receipt photos.
// The photos are only held in memory for OCR and never stored: nothing in the app shows
// them again, and serverless hosts like Vercel have no writable disk to keep them on.
// OCR text from all photos is concatenated before parsing, so items split across
// multiple shots of the same receipt are extracted together.
receiptImageRouter.post("/", handleUpload, async (req, res) => {
  const files = req.files || [];
  if (files.length === 0) {
    return res.status(400).json({ error: "at least one image file is required (field name: images)" });
  }

  const receipt = await prisma.receipt.findFirst({ where: { id: req.params.receiptId, userId: req.userId } });
  if (!receipt) {
    return res.status(404).json({ error: "Receipt not found" });
  }

  // Text from every photo is concatenated before parsing, so a receipt split across
  // multiple shots still produces one merged item list.
  // Falls back to manual entry (empty extracted_items) if it errors, per spec:
  // "Fallback: Manual entry if OCR fails".
  let extractedItems = [];
  let extractedTaxAmount = 0;
  let ocrError = null;
  try {
    const readings = [];
    for (const file of files) readings.push(await detectReceiptText(file.buffer));
    const joinReadings = (key) => readings.map((r) => r[key]).filter(Boolean).join("\n");
    const parsed = await extractItems(joinReadings("text"), joinReadings("nameText"));
    extractedItems = parsed.items;
    extractedTaxAmount = parsed.taxAmount;
    if (extractedTaxAmount > 0) {
      await prisma.receipt.update({
        where: { id: req.params.receiptId },
        data: { taxAmount: extractedTaxAmount },
      });
    }
  } catch (err) {
    ocrError = err.message;
  }

  res.status(201).json({
    ocr_error: ocrError,
    extracted_items: extractedItems,
    extracted_tax_amount: extractedTaxAmount,
  });
});
