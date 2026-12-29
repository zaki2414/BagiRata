import { prisma } from "./prisma.js";

// Reading a receipt is by far the most expensive thing this API does (seconds of CPU, plus
// a shared daily allowance at OpenRouter), so it's the one an abuser would aim for. The
// counters live in the database because serverless hosts run several copies of this
// process, and in-memory ones would start from zero in each.
const DAILY_LIMIT_PER_USER = 30;
// Stops someone from simply using many accounts. At this rate a month of scans still fits
// in AWS Lambda's free compute allowance.
const DAILY_LIMIT_TOTAL = 300;

export const SCAN_QUOTA_MESSAGE =
  "Batas baca struk untuk hari ini sudah habis. Isi itemnya manual dulu, atau coba lagi besok.";

// Counts `amount` scans against today's quota (UTC). Returns false, counting nothing, if
// that quota is already used up.
export async function takeScans(userId, amount) {
  const day = new Date(new Date().toISOString().slice(0, 10));
  try {
    const [mine, everyone] = await Promise.all([
      prisma.scanUsage.findUnique({ where: { userId_day: { userId, day } } }),
      prisma.scanUsage.aggregate({ where: { day }, _sum: { count: true } }),
    ]);
    if ((mine?.count ?? 0) + amount > DAILY_LIMIT_PER_USER) return false;
    if ((everyone._sum.count ?? 0) + amount > DAILY_LIMIT_TOTAL) return false;

    await prisma.scanUsage.upsert({
      where: { userId_day: { userId, day } },
      create: { userId, day, count: amount },
      update: { count: { increment: amount } },
    });
    return true;
  } catch (err) {
    // A broken counter shouldn't take scanning down with it.
    console.warn(`Scan quota check failed, allowing the scan: ${err.message}`);
    return true;
  }
}
