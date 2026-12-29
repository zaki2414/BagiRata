# BagiRata

Foto struknya, tandai siapa pesan apa, lalu kirim hasilnya ke grup. BagiRata menghitung berapa yang harus dibayar tiap orang ke yang nalangin, termasuk porsi pajaknya.

![Halaman depan BagiRata](docs/screenshots/landing.png)

## Cara kerjanya

<table>
  <tr>
    <th width="25%">1. Foto struk</th>
    <th width="25%">2. Cek item</th>
    <th width="25%">3. Tandai pemesan</th>
    <th width="25%">4. Bagikan</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/crop-struk.png" alt="Memotong foto struk sebelum dibaca"></td>
    <td><img src="docs/screenshots/daftar-item.png" alt="Daftar item hasil pembacaan struk"></td>
    <td><img src="docs/screenshots/alokasi.png" alt="Memilih siapa saja yang memesan Es Teh Manis"></td>
    <td><img src="docs/screenshots/laporan.png" alt="Laporan pembagian yang siap disalin"></td>
  </tr>
  <tr>
    <td valign="top">Crop bagian struknya saja. Struk panjang bisa difoto sampai 5 kali.</td>
    <td valign="top">Item dan harga terisi otomatis, dan bisa dikoreksi.</td>
    <td valign="top">Pilih orangnya per item, lengkap dengan jumlah porsinya.</td>
    <td valign="top">Salin laporannya sebagai teks, siap tempel ke chat.</td>
  </tr>
</table>

Tidak ada struk fisik? Tempel teks nota digital atau rekap chat, atau ketik itemnya manual.

Setiap pembagian tersimpan di riwayat, jadi kelihatan siapa yang sudah dan belum bayar:

![Riwayat pembagian dengan status pembayaran tiap orang](docs/screenshots/riwayat.png)

## Kenapa tidak dibagi rata saja?

Karena yang cuma pesan es teh tidak seharusnya ikut membayar ayam bakar orang lain. Setiap item punya salah satu dari dua tipe:

- **Per Orang**: dibayar sesuai jumlah porsi yang dipesan masing-masing.
- **Dibagi Rata**: dibagi sama besar ke semua yang ikut menikmati, misalnya camilan atau ongkos taksi.

Pajak dan biaya layanan mengikuti porsi belanja, jadi yang pesan lebih banyak menanggung pajak lebih besar. Contoh dari struk di atas (subtotal Rp173.000, PPN Rp17.300), untuk Budi:

| Pesanan Budi | Biaya |
|---|---:|
| Nasi Goreng Spesial, 1 porsi | Rp28.000 |
| Es Teh Manis, 1 gelas | Rp8.000 |
| Tahu Crispy, dibagi 4 orang | Rp5.000 |
| Pajak (41.000 / 173.000 × 17.300) | Rp4.100 |
| **Budi bayar ke Andi** | **Rp45.100** |

Kalau jumlah semua item tidak cocok dengan total di struk (selisih Rp1.000 atau lebih), aplikasi memberi peringatan.

## Bagaimana struk dibaca

1. **OCR lokal.** PaddleOCR berjalan di server sendiri lewat ONNX Runtime. Foto dibaca dua model: satu lebih teliti untuk harga, satu lagi untuk nama item.
2. **AI menyusun teksnya.** Teks hasil OCR dikirim ke model gratis di OpenRouter untuk diubah jadi daftar item. Yang dikirim hanya teks, fotonya tidak.
3. **Cadangan tanpa AI.** Kalau API key tidak diisi atau AI sedang gagal, parser regex bawaan yang mengambil alih.

## Teknologi

| Bagian | Dipakai |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS 4, React Query, Zustand |
| Backend | Node.js, Express, Prisma, PostgreSQL |
| Pembacaan struk | PaddleOCR (`ppu-paddle-ocr`), sharp, OpenRouter |
| Login | Google OAuth dan JWT |
| Deploy | Frontend di Vercel, [backend di AWS Lambda](docs/deploy-aws.md) dengan Docker dan Terraform, database di Neon |
| CI | GitHub Actions: lint, build, smoke test dari image Docker, dan validasi Terraform |

## Menjalankan di komputer sendiri

Yang dibutuhkan: Node.js 22.12 atau lebih baru, Docker, dan [Google OAuth Client ID](https://console.cloud.google.com/apis/credentials) bertipe *Web application* dengan `http://localhost:5173` sebagai *Authorized redirect URI*.

**1. Database**

```bash
git clone https://github.com/zaki2414/BagiRata.git
cd BagiRata
docker compose up -d
```

**2. Backend**

Buat file `backend/.env`:

```env
DATABASE_URL=postgresql://splitbill:splitbill@localhost:5432/splitbill
PORT=3001
JWT_SECRET=ganti-dengan-teks-acak-yang-panjang
GOOGLE_CLIENT_ID=client-id-dari-google

# Opsional. Tanpa ini, foto struk tetap terbaca lewat parser regex,
# tapi fitur "Tempel Teks" tidak aktif. Ambil di https://openrouter.ai/keys
OPENROUTER_API_KEY=
```

```bash
cd backend
npm install
npx prisma migrate deploy
npm run dev
```

**3. Frontend**

Buat file `frontend/.env`, dengan Client ID yang sama seperti di backend:

```env
VITE_API_URL=http://localhost:3001
VITE_GOOGLE_CLIENT_ID=client-id-dari-google
```

Di terminal kedua, dari folder utama repo:

```bash
cd frontend
npm install
npm run dev
```

Buka http://localhost:5173.

### Atau semuanya lewat Docker

Setelah kedua file `.env` di atas dibuat, satu perintah ini menjalankan database, migrasi, backend, dan frontend sekaligus. Node.js tidak perlu dipasang. Matikan dulu `npm run dev` kalau sedang berjalan, karena port-nya sama.

```bash
docker compose --profile app up --build
```

## Pembatasan pemakaian

Supaya server dan kuota AI tidak habis oleh satu orang, API membatasi 600 permintaan per 5 menit untuk tiap alamat IP, dan 30 foto struk per hari untuk tiap akun. Lapisan lengkapnya ada di [panduan AWS](docs/deploy-aws.md#perlindungan-dari-banjir-permintaan-dan-tagihan).

## Struktur kode

```
backend/
  prisma/           skema dan migrasi database
  src/routes/       endpoint API
  src/lib/          OCR, parser struk, perhitungan pembagian, laporan
frontend/
  src/pages/        landing, login, tiap langkah pembagian, riwayat
  src/components/   upload dan crop foto, bagian-bagian landing page
  src/store/        state login dan pembagian yang sedang dibuat
terraform/          backend di AWS: Lambda, image, dan pengaman biaya
docs/               panduan AWS, dan gambar di README ini (datanya fiktif)
scripts/            smoke test, dipakai juga oleh CI
```
