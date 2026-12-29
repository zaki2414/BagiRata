// Best-effort line-based heuristic — receipt layouts vary a lot, so this is
// intentionally a rough first pass. The UX always shows extracted items in
// the editable Items step for the user to review/correct/delete.

// Charges on top of item prices - captured and returned as taxAmount, not treated as items.
const TAX_KEYWORDS = ["pajak", "ppn", "tax", "service charge", "service", "svc"];

// Recap/payment lines - not items, not extra charges, just discarded.
const SKIP_KEYWORDS = [
  "total", "subtotal", "sub total",
  "kembali", "tunai", "cash", "bayar", "change", "diskon", "discount",
  "no.", "meja", "table", "kasir", "cashier", "receipt", "struk", "invoice",
  "npwp", "telp", "terima kasih", "thank you",
  "phone", "fax", "items:", "qris", "debit", "pembulatan",
];

const DRINK_KEYWORDS = [
  "es ", "teh", "kopi", "jus", "juice", "soda", "cola", "sprite",
  "air mineral", "milkshake", "coffee", "tea", "minuman", "susu",
];

// The "Rp" currency prefix, tolerant of how OCR actually renders it: any case
// ("Rp"/"RP"/"rp") and the "p" itself dropped entirely ("R95.000") - both were
// observed on a real receipt, and a case- or letter-exact match would otherwise
// leave the price capture starting mid-prefix, which fails since it isn't a digit.
const RP_PREFIX = "(?:[Rr][Pp]?\\.?\\s*)?";
// Allows a stray space right after the thousands separator ("75. 000") - another
// real OCR artifact seen on a receipt where the separator and the following digits
// got split by whitespace that isn't actually there on the paper.
// Bare digit runs stop at 8 digits (Rp99.999.999): anything longer is a phone or
// reference number, which used to come back as a multi-billion-rupiah "item".
const PRICE = "(\\d{1,3}(?:[.,]\\s*\\d{3})+|\\d{3,8})";

// "<name> <price>" at end of line, price optionally prefixed with Rp
const PRICE_LINE = new RegExp(`^(.+?)\\s+${RP_PREFIX}${PRICE}\\s*$`);
// A line that's just a price, nothing else - e.g. when the price column got OCR'd
// onto its own line instead of staying inline with the item name.
const PRICE_ONLY_LINE = new RegExp(`^${RP_PREFIX}${PRICE}\\s*$`);
// A line that's purely "<qty> x Rp<unit price>", nothing else - the standard second
// line under an item name on receipts that print the line total separately, off to
// the right (its own column). Checked before PRICE_LINE, which would otherwise
// wrongly read the "<qty> x" part itself as if it were the item's name.
//
// The leading quantity token is matched loosely (1-3 letters/digits, not \d+) on
// purpose: printers/photos regularly get the single quantity digit OCR'd as some
// similar-looking letter, and which letter varies by font ("1" has come back as
// "L" as easily as "I"), so there's no fixed, safe substitution table for it the
// way there is for digit runs inside a price. Whatever the token turns out to be,
// what matters most is still recognizing the line's *shape* so it gets attached to
// the right pending item name instead of being dropped or misread as the name
// itself - if the token isn't cleanly numeric, quantity just falls back to 1.
//
// PaddleOCR keeps the line total on that same line ("8 x 24.545 196.360"), so it's
// accepted as an optional third part, including the "*" some printers put after it.
const QTY_TIMES_PRICE_LINE = new RegExp(
  `^([A-Za-z\\d]{1,3})\\s*[xX]+\\s*${RP_PREFIX}${PRICE}(?:\\s+${RP_PREFIX}${PRICE}\\*?)?\\s*$`
);
// "<name> <qty> <price>" all on one line, no "x" between qty and price - some
// receipts (small retailers/toko kue) print items this way. The quantity here is
// deliberately restricted to 1-2 digits (1-99): unlike a price, which is anchored by
// its own shape (thousands separator, or 3+ bare digits), a bare small number has no
// shape of its own to tell it apart from a name - it's ONLY recognizable as a qty by
// being short and sitting directly before a price-shaped number. Checked before
// PRICE_LINE, which would otherwise swallow this quantity into the name (e.g. "KUE
// PAHADA 2 9.000" -> name "KUE PAHADA 2") since a lone "2" doesn't match PRICE on
// its own.
const NAME_QTY_PRICE_LINE = new RegExp(`^(.+?)\\s+(\\d{1,2})\\s+${RP_PREFIX}${PRICE}\\s*$`);
// "<qty>x <name>" prefix, when name and qty are written together on one line
const QTY_PREFIX = /^(\d+)\s*[xX]\s*(.+)$/;

// OCR commonly misreads printed digits as visually similar letters
// (0<->O/o, 1<->l/I, 5<->S, 8<->B, 2<->Z), which makes a genuine price like
// "10.000" come back as "1O.OOO" and silently fail the digits-only PRICE_LINE
// regex. Try the substitution only within runs that already look number-shaped,
// and only keep the result if it's good evidence of a real price:
//  - grouped-with-separator shape ("10.000") is accepted on its own - that exact
//    "1-3 digits, then .XXX repeated" structure practically never appears by
//    coincidence in ordinary words, so it's trusted even with zero real digits.
//  - a bare digit run with no separator ("500") is only accepted if at least one
//    character was already a genuine digit - otherwise short all-letter words
//    that happen to be drawn from this set (e.g. "Sos", "Bob") would get read as
//    prices too.
function fixDigitLookalikes(line) {
  return line.replace(/[\dOoIlSsBbZz.,]{3,}/g, (run) => {
    const originalDigitCount = (run.match(/\d/g) || []).length;
    const normalized = run
      .replace(/[Oo]/g, "0")
      .replace(/[Il]/g, "1")
      .replace(/[Ss]/g, "5")
      .replace(/[Bb]/g, "8")
      .replace(/[Zz]/g, "2");
    if (/^\d{1,3}(?:[.,]\d{3})+$/.test(normalized)) return normalized;
    if (/^\d{3,}$/.test(normalized) && originalDigitCount >= 1) return normalized;
    return run;
  });
}

// Receipts print names in every style ("ES TEH MANIS", "es teh manis"); show them all as
// "Es Teh Manis". Letters after a digit or apostrophe stay small: "60g", "Nando's".
export function withTitleCaseNames(items) {
  return items.map((item) => ({
    ...item,
    name: item.name.toLowerCase().replace(/(?<![\p{L}\p{N}'’])\p{L}/gu, (letter) => letter.toUpperCase()),
  }));
}

export function guessCategory(name) {
  const lower = name.toLowerCase();
  return DRINK_KEYWORDS.some((kw) => lower.includes(kw)) ? "drink" : "food";
}

function parsePrice(raw) {
  return Number(raw.replace(/[.,\s]/g, ""));
}

// Returns { items, taxAmount } - taxAmount is the sum of any tax/service/PPN
// lines found, to be split proportionally by consumption at settlement time.
export function parseReceiptText(text) {
  if (!text) return { items: [], taxAmount: 0 };

  const lines = text
    .split("\n")
    .map((l) => fixDigitLookalikes(l.trim().replace(/×/g, "x"))) // PaddleOCR reads "x" as a real multiplication sign
    .filter(Boolean);

  const items = [];
  let taxAmount = 0;

  // totalPrice is always the directly-stated or directly-computed exact total;
  // unitPrice is only ever a rounded-for-display value, so rounding it never
  // introduces drift into totalPrice.
  const addItem = (rawName, quantity, unitPrice, totalPrice) => {
    if (!Number.isFinite(totalPrice) || totalPrice < 500) return; // ignore junk/too-small "prices"

    const name = rawName.trim();
    if (name.length < 2 || name.length > 60) return; // too short to be a real name / OCR noise

    items.push({
      name,
      category: guessCategory(name),
      itemType: "INDIVIDUAL",
      totalPrice,
      quantity,
      unitPrice: Math.round(unitPrice),
    });
  };

  // A name-only line waiting to see if the next line turns out to be its "<qty> x
  // Rp<price>" line or its bare total (receipts commonly print the price column
  // far enough right that OCR reading order splits it onto its own line).
  let pendingName = null;

  for (const line of lines) {
    const lower = line.toLowerCase();

    if (TAX_KEYWORDS.some((kw) => lower.includes(kw))) {
      pendingName = null;
      const inlineTax = line.replace("%", "% ").match(PRICE_LINE); // OCR drops the gap in "PPN10%5.100"
      const bareTax = line.match(PRICE_ONLY_LINE);
      if (inlineTax) taxAmount += parsePrice(inlineTax[2]);
      else if (bareTax) taxAmount += parsePrice(bareTax[1]);
      continue;
    }

    if (SKIP_KEYWORDS.some((kw) => lower.includes(kw))) {
      pendingName = null;
      continue;
    }

    const qtyPriceMatch = line.match(QTY_TIMES_PRICE_LINE);
    if (qtyPriceMatch && pendingName) {
      const qtyToken = qtyPriceMatch[1];
      const quantity = /^\d+$/.test(qtyToken) ? Number(qtyToken) : 1;
      const unitPrice = parsePrice(qtyPriceMatch[2]);
      const totalPrice = qtyPriceMatch[3] ? parsePrice(qtyPriceMatch[3]) : unitPrice * quantity;
      addItem(pendingName, quantity, unitPrice, totalPrice);
      pendingName = null;
      continue;
    }

    const nameQtyPriceMatch = line.match(NAME_QTY_PRICE_LINE);
    if (nameQtyPriceMatch) {
      pendingName = null;
      const [, namePart, qtyRaw, priceRaw] = nameQtyPriceMatch;
      const quantity = Number(qtyRaw);
      const unitPrice = parsePrice(priceRaw);
      addItem(namePart, quantity, unitPrice, unitPrice * quantity);
      continue;
    }

    const inlineMatch = line.match(PRICE_LINE);
    if (inlineMatch) {
      pendingName = null;
      let [, namePart, priceRaw] = inlineMatch;
      let quantity = 1;
      const qtyMatch = namePart.match(QTY_PREFIX);
      if (qtyMatch) {
        quantity = Number(qtyMatch[1]);
        namePart = qtyMatch[2];
      }
      const totalPrice = parsePrice(priceRaw);
      addItem(namePart, quantity, quantity > 0 ? totalPrice / quantity : totalPrice, totalPrice);
      continue;
    }

    const priceOnlyMatch = line.match(PRICE_ONLY_LINE);
    if (priceOnlyMatch && pendingName) {
      const totalPrice = parsePrice(priceOnlyMatch[1]);
      addItem(pendingName, 1, totalPrice, totalPrice);
      pendingName = null;
      continue;
    }

    pendingName = !qtyPriceMatch && !priceOnlyMatch && line.length >= 2 && line.length <= 60 ? line : null;
  }

  return { items, taxAmount };
}
