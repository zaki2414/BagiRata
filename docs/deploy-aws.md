# Backend di AWS Lambda

Versi live BagiRata berjalan di Vercel. Dokumen ini untuk menjalankan backend yang sama di AWS Lambda, memakai image Docker dari `backend/Dockerfile`. Frontend tetap di Vercel dan database tetap di Neon.

Semua sumber daya AWS ditulis dengan Terraform di folder [`terraform/`](../terraform), jadi bisa dibuat, diubah, dan dihapus dengan satu perintah.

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

1. Akun AWS, dibuat lewat [pendaftaran "advanced"](https://signin.aws.amazon.com/signup?request_type=register). Pendaftaran versi baru menempatkan akun Indonesia di Sydney dan tidak bisa memakai region Singapura, tempat database Neon berada. Aktifkan MFA untuk akun utamanya.
2. Docker yang sedang berjalan, lalu AWS CLI dan Terraform:

   ```bash
   brew install awscli hashicorp/tap/terraform
   ```

3. Migrasi database yang sudah diterapkan ke Neon:

   ```bash
   cd backend
   DATABASE_URL="connection string Neon yang direct" npx prisma migrate deploy
   ```

## Deploy

Isi pengaturannya sekali saja:

```bash
cd terraform
cp terraform.tfvars.example terraform.tfvars
```

Buka `terraform.tfvars` dan isi semua nilainya. `database_url` memakai connection string Neon yang **pooled**. Yang lain sama seperti di `backend/.env`, dengan `jwt_secret` minimal 32 karakter.

Lalu, masih dari folder `terraform`:

```bash
aws login --region ap-southeast-1
terraform init
terraform apply
```

`terraform apply` menampilkan dulu semua yang akan dibuat, dan baru berjalan setelah dijawab `yes`. Image Docker dibangun dan dikirim ke AWS di langkah yang sama.

Setelah selesai, buka email dari AWS dan klik **Confirm subscription**. Tanpa itu, peringatan lalu lintas tidak terkirim.

### File yang tidak boleh masuk Git

`terraform.tfvars` dan `terraform.tfstate` berisi password database dan kunci lain dalam teks biasa. Keduanya sudah ada di `.gitignore`.

`terraform.tfstate` adalah catatan Terraform tentang apa saja yang sudah dibuat. Jangan dihapus selama backend-nya masih ada di AWS, karena tanpa file itu Terraform tidak bisa mengubah atau menghapusnya lagi.

## Setelah deploy

Alamat API tertulis sebagai `api_url`, dan bisa dilihat lagi dengan `terraform output`. Cek hasilnya dari folder utama repo:

```bash
./scripts/smoke-test.sh https://alamat-dari-api_url.on.aws https://bagirata-omega.vercel.app
```

Untuk mencobanya tanpa menyentuh situs live, jalankan frontend di laptop dengan backend AWS, lalu login dan scan satu struk:

```bash
cd frontend
VITE_API_URL="https://alamat-dari-api_url.on.aws" npm run dev
```

Setelah mengubah kode backend atau file di `terraform/`, jalankan `terraform apply` lagi. Image hanya dibangun ulang kalau kode backend berubah.

Untuk memakai backend ini di situs live, ganti `VITE_API_URL` di project frontend Vercel dengan alamat tadi, lalu deploy ulang. Untuk kembali, isi lagi dengan alamat backend Vercel.

## Mematikan dan menyalakan API

Kalau API dimatikan oleh rem darurat, lihat dulu penyebabnya di CloudWatch Logs. Setelah itu `terraform apply` menyalakannya lagi. Kalau Terraform menjawab "No changes" padahal API masih mati, pakai perintah ini:

```bash
aws lambda delete-function-concurrency --region ap-southeast-1 --function-name bagirata-api
```

Untuk mematikannya sendiri, tambahkan `max_concurrency = 0` di `terraform.tfvars`, lalu `terraform apply`. Hapus baris itu dan apply lagi untuk menyalakannya.

Kalau suatu saat AWS menaikkan batas akunmu dari 10, isi `max_concurrency = 10` supaya batas biayanya tetap ada.

## Biaya

Jangan mengaktifkan AWS Organizations selama memakai paket Free, karena akunnya otomatis pindah ke paket berbayar.

Paket Free berakhir setelah 6 bulan atau saat kreditnya habis. Setelah itu akun ditutup, kecuali dipindah ke paket berbayar. Di paket berbayar, Lambda tetap gratis sampai 1 juta permintaan dan 400.000 GB-detik per bulan. Image Docker sekitar 166 MB, dengan biaya simpan $0,10 per GB per bulan, jadi sekitar $0,02 untuk tiap versi. Yang disimpan hanya 3 versi terakhir.

Untuk menghapus semuanya, jalankan `terraform destroy` dari folder `terraform`. Vercel dan Neon tidak tersentuh.
