# Backend di AWS Lambda

Versi live BagiRata berjalan di Vercel. Dokumen ini untuk menjalankan backend yang sama di AWS Lambda, memakai image Docker dari `backend/Dockerfile`. Frontend tetap di Vercel dan database tetap di Neon.

Semua sumber daya AWS ditulis di [`backend/template.yaml`](../backend/template.yaml), jadi bisa dibuat dan dihapus dengan satu perintah.

## Perlindungan dari banjir permintaan dan tagihan

| Lapisan | Yang dilakukan |
|---|---|
| Batas per alamat IP | 600 permintaan per 5 menit, dan 30 percobaan login per 15 menit |
| Kuota baca struk | 30 foto per akun dan 300 foto untuk semua akun, per hari |
| Batas ukuran | Teks maksimal 200 KB. Gambar di atas 60 megapiksel ditolak |
| Batas Lambda | Akun AWS baru umumnya dibatasi 10 permintaan bersamaan. Sisanya ditolak sebelum kode berjalan |
| Rem darurat | 1.000 permintaan dalam 5 menit membuat API dimatikan otomatis, dan ada email pemberitahuan |
| Peringatan biaya | Email saat tagihan bulan itu lewat $0,50 atau diperkirakan lewat $1 |

Batas per IP dan kuota juga berlaku di Vercel karena kodenya sama. Serangan besar tetap bisa membuat API tidak bisa diakses untuk sementara. Yang dijaga di sini adalah supaya serangan itu tidak menjadi tagihan besar.

## Yang perlu disiapkan

1. Akun AWS dengan paket Free. Aktifkan MFA untuk akun utamanya.
2. Docker yang sedang berjalan, lalu AWS CLI dan SAM CLI: `brew install awscli aws-sam-cli`
3. Migrasi database yang sudah diterapkan ke Neon:

   ```bash
   cd backend
   DATABASE_URL="connection string Neon yang direct" npx prisma migrate deploy
   ```

## Deploy

```bash
aws login
eval "$(aws configure export-credentials --format env)"

cd backend
sam build
sam deploy --guided --stack-name bagirata --region ap-southeast-1
```

Perintah terakhir menanyakan beberapa hal:

| Pertanyaan | Jawaban |
|---|---|
| `DatabaseUrl` | Connection string Neon yang **pooled** |
| `JwtSecret`, `GoogleClientId`, `OpenRouterApiKey` | Sama seperti di Vercel |
| `AlertEmail` | Email untuk peringatan |
| `MaxConcurrency` | `0` |
| `Api Function Url has no authentication. Is this okay?` | `y`, karena login diperiksa oleh aplikasinya |
| `Create managed ECR repositories for all functions?` | `y` |
| Lainnya | Tekan Enter |

Setelah selesai, buka email dari AWS dan klik **Confirm subscription**. Tanpa itu, peringatan lalu lintas tidak terkirim.

Alamat API tertulis di bagian Outputs sebagai `ApiUrl`. Cek hasilnya dari folder utama repo:

```bash
./scripts/smoke-test.sh https://alamat-dari-outputs.on.aws https://bagirata-omega.vercel.app
```

Untuk memakai backend ini di situs live, ganti `VITE_API_URL` di project frontend Vercel dengan alamat tadi, lalu deploy ulang. Untuk kembali, isi lagi dengan alamat backend Vercel.

## Kalau API dimatikan oleh rem darurat

Lihat dulu penyebabnya di CloudWatch Logs. Untuk menyalakannya lagi:

```bash
aws lambda delete-function-concurrency --region ap-southeast-1 --function-name "nama dari ApiFunction di Outputs"
```

Untuk mematikannya sendiri kapan saja, pakai `aws lambda put-function-concurrency` dengan `--reserved-concurrent-executions 0`.

Kalau suatu saat AWS menaikkan batas akunmu dari 10, deploy ulang dengan `MaxConcurrency` diisi `10` supaya batas biayanya tetap ada.

## Biaya

Paket Free berakhir setelah 6 bulan atau saat kreditnya habis. Setelah itu akun ditutup, kecuali dipindah ke paket berbayar. Di paket berbayar, Lambda tetap gratis sampai 1 juta permintaan dan 400.000 GB-detik per bulan. Image Docker sekitar 217 MB, dengan biaya simpan $0,10 per GB per bulan, jadi sekitar $0,02 untuk tiap versi yang disimpan.

Untuk menghapus semuanya: `sam delete --stack-name bagirata --region ap-southeast-1`
