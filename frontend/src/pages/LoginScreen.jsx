import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, Wallet } from "lucide-react";
import { api } from "../lib/api";
import { BTN_SECONDARY } from "../lib/buttonStyles";
import { startGoogleLogin, takeGoogleReturn } from "../lib/googleLogin";
import { useAuthStore } from "../store/authStore";
import JigsawBackground from "../components/JigsawBackground";

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export default function LoginScreen({ onBack }) {
  const login = useAuthStore((s) => s.login);
  const [googleFailed, setGoogleFailed] = useState(false);

  const { mutate, isPending, isError } = useMutation({
    mutationFn: (credential) =>
      api.post("/api/auth/google", { credential }).then((res) => res.data),
    onSuccess: ({ token, user }) => login(token, user),
  });

  // The timer keeps StrictMode's double mount from using up the one-time result.
  useEffect(() => {
    const timer = setTimeout(() => {
      const result = takeGoogleReturn();
      if (result?.credential) mutate(result.credential);
      else if (result) setGoogleFailed(true);
    });
    return () => clearTimeout(timer);
  }, [mutate]);

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-cream px-4">
      <JigsawBackground opacity={0.1} />
      <div className="relative w-full max-w-sm rounded-3xl border-2 border-olive-light/60 bg-white p-8 text-center shadow-sm">
        <button
          type="button"
          onClick={onBack}
          className="mb-6 flex cursor-pointer items-center gap-1 text-xs font-extrabold text-olive-dark/60 hover:text-olive-dark"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2.5} />
          Kembali ke Beranda
        </button>

        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-olive/10">
          <Wallet className="h-7 w-7 text-olive" strokeWidth={2.5} />
        </div>
        <h1 className="text-xl font-extrabold text-olive-darker">Masuk ke BagiRata</h1>
        <p className="mt-1.5 text-sm font-medium text-olive-dark/70">
          Masuk dengan akun Google untuk menyimpan dan mengakses riwayat split bill milik Anda sendiri.
        </p>

        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={startGoogleLogin}
            disabled={isPending}
            className={`${BTN_SECONDARY} flex items-center gap-3`}
          >
            <GoogleLogo />
            Masuk dengan Google
          </button>
        </div>

        {isPending && (
          <p className="mt-4 text-xs font-bold text-olive-dark/60">Memverifikasi...</p>
        )}
        {(isError || googleFailed) && (
          <p className="mt-4 text-xs font-bold text-coral">Gagal masuk. Silakan coba lagi.</p>
        )}
      </div>
    </div>
  );
}
