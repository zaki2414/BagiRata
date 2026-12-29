import { rateLimit } from "express-rate-limit";

// Per IP address, and per running copy of this process. Generous on purpose: a whole
// campus or mobile network can share one address.
const shared = {
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Terlalu banyak permintaan. Coba lagi beberapa menit lagi." },
};

export const limitRequests = rateLimit({ ...shared, windowMs: 5 * 60_000, limit: 600 });
export const limitLogins = rateLimit({ ...shared, windowMs: 15 * 60_000, limit: 30 });
