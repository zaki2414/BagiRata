# BagiRata

Web app untuk membagi pengeluaran grup: scan struk (OCR), alokasi item per-item ("siapa aja yang makan ini?"), dan kalkulasi settlement otomatis.

Lihat [SPLIT_BILL_PROJECT_SPEC.txt](./SPLIT_BILL_PROJECT_SPEC.txt) untuk spesifikasi lengkap (schema, API, rationale, roadmap).

## Struktur

```
backend/    Node.js + Express + Prisma (PostgreSQL)
frontend/   React + Vite + Tailwind + React Query + Zustand
```

## Menjalankan secara lokal

### Prasyarat
- Node.js 18+
- PostgreSQL (lokal via Docker, atau instance cloud seperti Railway)

### Backend
```bash
cd backend
cp .env.example .env   # isi DATABASE_URL, OPENROUTER_API_KEY (opsional, untuk AI)
npm install
npx prisma migrate dev # buat tabel dari prisma/schema.prisma
npm run dev             # http://localhost:3001
```

### Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev              # http://localhost:5173
```

## Status

✅ Fitur utama:
- **OCR & Receipt**: Scan struk dengan PaddleOCR (local, no API key), lalu AI gratis via OpenRouter menyusun teksnya menjadi item (otomatis pakai parser regex kalau AI gagal), edit item, reupload foto
- **Item Allocation**: Alokasi per-item dengan quantity steppers per person, toggle shared/individual
- **Settlement**: Hitung settlement otomatis, with rounding tolerance
- **History**: Lihat past bills dengan pagination dan split view
- **Auth**: Google OAuth login, data scope per user
- **Design**: Cash App/Duolingo-style UI dengan olive palette, landing page, wizard dengan back-nav
