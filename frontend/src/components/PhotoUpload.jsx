import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Camera, FileText, Image, X } from "lucide-react";
import { api } from "../lib/api";
import { BTN_PRIMARY, BTN_SECONDARY } from "../lib/buttonStyles";
import { shrinkForUpload } from "../lib/shrinkImage";
import ImageCropper from "./ImageCropper";

const LABEL = "flex items-center gap-1.5 text-sm font-bold text-olive-dark";
const HINT = "mt-1 text-xs font-medium text-olive-dark/60";
const TEXTAREA =
  "mt-3 w-full rounded-2xl border-2 border-olive-light bg-white px-4 py-2.5 text-sm font-medium text-olive-darker placeholder:text-olive-dark/30 focus:border-olive focus:outline-none focus:ring-4 focus:ring-olive/20";

// Shared upload+extraction panel. Used both when a receipt is first created and as a
// standalone "re-upload / ganti foto struk" action from later steps. Extracted items
// from a re-upload are added to the existing item list, not replacing it.
//
// Two independent ways in: a photo (camera or gallery, cropped down to just the
// receipt, then OCR'd), or pasted text (a chat recap, a digital receipt, OCR text
// copied from elsewhere) sent to an AI to structure into items directly.
export default function PhotoUpload({
  receiptId,
  onDone,
  onCancel,
  cancelLabel = "Lewati",
  submitLabel = "Lanjutkan ke Daftar Item",
  hint,
}) {
  const [mode, setMode] = useState("photo"); // photo | text
  const [stage, setStage] = useState("select"); // select | crop | ready
  const [rawFiles, setRawFiles] = useState([]);
  const [cropIndex, setCropIndex] = useState(0);
  const [imageFiles, setImageFiles] = useState([]); // cropped (or skipped-original) files, ready to upload
  const [pastedText, setPastedText] = useState("");
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);

  const createExtractedItems = async (data) => {
    if (data.extracted_items?.length > 0) {
      // Items are created in parallel for speed, but that means completion order
      // (and so, without this, display order) depends on network/server timing, not
      // the order they were actually read off the receipt - assign each one its
      // position explicitly so the list comes out top-to-bottom no matter which
      // request happens to land first.
      await Promise.all(
        data.extracted_items.map((item, i) =>
          api.post(`/api/receipts/${receiptId}/items`, { ...item, orderIndex: i })
        )
      );
    }
    onDone(data);
  };

  const uploadImage = useMutation({
    mutationFn: async (files) => {
      const formData = new FormData();
      for (const file of await shrinkForUpload(files)) formData.append("images", file);
      return api
        .post(`/api/receipts/${receiptId}/image`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        })
        .then((res) => res.data);
    },
    onSuccess: createExtractedItems,
  });

  const parseText = useMutation({
    mutationFn: (text) =>
      api.post(`/api/receipts/${receiptId}/parse-text`, { text }).then((res) => res.data),
    onSuccess: createExtractedItems,
  });

  const addFiles = (fileList) => {
    setRawFiles((prev) => [...prev, ...fileList]);
  };

  const removeRawFile = (index) => {
    setRawFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const startCropping = () => {
    setCropIndex(0);
    setImageFiles([]);
    setStage("crop");
  };

  const advanceCrop = (processedFile) => {
    setImageFiles((prev) => [...prev, processedFile]);
    if (cropIndex + 1 < rawFiles.length) {
      setCropIndex((i) => i + 1);
    } else {
      setStage("ready");
    }
  };

  const resetAll = () => {
    setStage("select");
    setRawFiles([]);
    setImageFiles([]);
    setCropIndex(0);
  };

  if (mode === "photo" && stage === "crop" && rawFiles[cropIndex]) {
    return (
      <div className="space-y-4 rounded-3xl border-2 border-olive-light/60 bg-white p-6 shadow-sm">
        <p className="text-xs font-extrabold tracking-wide text-olive-dark/60 uppercase">
          Crop Foto {cropIndex + 1} dari {rawFiles.length}
        </p>
        <ImageCropper
          key={cropIndex}
          file={rawFiles[cropIndex]}
          onConfirm={advanceCrop}
          onSkip={() => advanceCrop(rawFiles[cropIndex])}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 rounded-3xl border-2 border-olive-light/60 bg-white p-6 shadow-sm">
      <div className="flex gap-1 rounded-full border-2 border-olive-light bg-white p-1 text-sm">
        <button
          type="button"
          onClick={() => setMode("photo")}
          className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 py-1.5 font-bold transition-colors ${
            mode === "photo" ? "bg-olive text-white shadow-sm" : "text-olive-dark hover:bg-cream"
          }`}
        >
          <Camera className="h-3.5 w-3.5" strokeWidth={2.5} />
          Foto Struk
        </button>
        <button
          type="button"
          onClick={() => setMode("text")}
          className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 py-1.5 font-bold transition-colors ${
            mode === "text" ? "bg-olive text-white shadow-sm" : "text-olive-dark hover:bg-cream"
          }`}
        >
          <FileText className="h-3.5 w-3.5" strokeWidth={2.5} />
          Tempel Teks
        </button>
      </div>

      {mode === "photo" ? (
        <div>
          <label className={LABEL}>
            <Camera className="h-4 w-4" strokeWidth={2.5} />
            Foto Struk (Opsional)
          </label>
          <p className={HINT}>
            {hint ||
              "Bisa unggah lebih dari satu foto jika struk terpotong menjadi beberapa bagian - hasil OCR-nya akan digabung secara otomatis. Setiap foto bisa di-crop dulu supaya hanya bagian struknya saja yang diunggah, lalu item pada struk akan diekstrak secara otomatis dan tetap dapat dikoreksi pada tahap berikutnya."}
          </p>

          {stage === "select" && (
            <>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 ${BTN_SECONDARY}`}
                >
                  <Camera className="h-4 w-4" strokeWidth={2.5} />
                  Ambil Foto
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 ${BTN_SECONDARY}`}
                >
                  <Image className="h-4 w-4" strokeWidth={2.5} />
                  Pilih dari Galeri
                </button>
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    addFiles([...e.target.files]);
                    e.target.value = "";
                  }}
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    addFiles([...e.target.files]);
                    e.target.value = "";
                  }}
                />
              </div>

              {rawFiles.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {rawFiles.map((file, i) => (
                    <li
                      key={`${file.name}-${i}`}
                      className="flex items-center justify-between rounded-xl bg-cream px-3 py-2 text-xs font-bold text-olive-dark"
                    >
                      <span className="truncate">{file.name}</span>
                      <button
                        type="button"
                        onClick={() => removeRawFile(i)}
                        aria-label={`Hapus ${file.name}`}
                        className="cursor-pointer text-olive-dark/50 hover:text-coral"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={2.5} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {stage === "ready" && (
            <p className="mt-3 text-xs font-bold text-olive-dark">
              {imageFiles.length} foto siap diunggah.{" "}
              <button type="button" onClick={resetAll} className="cursor-pointer text-olive underline">
                Ulangi
              </button>
            </p>
          )}
        </div>
      ) : (
        <div>
          <label className={LABEL}>
            <FileText className="h-4 w-4" strokeWidth={2.5} />
            Tempel Teks Nota
          </label>
          <p className={HINT}>
            Tempel teks apa saja yang berisi daftar belanja - nota digital, rekap chat, atau hasil OCR
            yang sudah kamu salin. AI akan menyusunnya menjadi daftar item secara otomatis.
          </p>
          <textarea
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            rows={8}
            placeholder={"Nasi Goreng 2x Rp25.000\nEs Teh 1x Rp8.000\n..."}
            className={TEXTAREA}
          />
        </div>
      )}

      {mode === "photo" && uploadImage.isError && (
        <p className="text-sm font-bold text-coral">
          {uploadImage.error?.response?.status === 429
            ? uploadImage.error.response.data.error
            : "Gagal mengunggah foto. Silakan coba lagi atau lewati langkah ini."}
        </p>
      )}
      {mode === "text" && parseText.isError && (
        <p className="text-sm font-bold text-coral">
          {parseText.error?.response?.data?.error || "Gagal memproses teks. Silakan coba lagi."}
        </p>
      )}

      <div className="flex gap-3">
        <button type="button" onClick={onCancel} className={`flex-1 cursor-pointer ${BTN_SECONDARY}`}>
          {cancelLabel}
        </button>
        {mode === "photo" ? (
          stage === "select" ? (
            <button
              type="button"
              onClick={() => (rawFiles.length > 0 ? startCropping() : onCancel())}
              className={`flex-1 cursor-pointer ${BTN_PRIMARY}`}
            >
              {rawFiles.length > 0 ? "Lanjutkan ke Crop" : submitLabel}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => uploadImage.mutate(imageFiles)}
              disabled={uploadImage.isPending}
              className={`flex-1 cursor-pointer ${BTN_PRIMARY}`}
            >
              {uploadImage.isPending ? "Mengunggah..." : submitLabel}
            </button>
          )
        ) : (
          <button
            type="button"
            onClick={() => (pastedText.trim() ? parseText.mutate(pastedText) : onCancel())}
            disabled={parseText.isPending}
            className={`flex-1 cursor-pointer ${BTN_PRIMARY}`}
          >
            {parseText.isPending ? "Memproses dengan AI..." : pastedText.trim() ? "Proses dengan AI" : submitLabel}
          </button>
        )}
      </div>
    </div>
  );
}
