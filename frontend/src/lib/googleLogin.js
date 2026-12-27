// Google sign-in by full-page redirect: this tab goes to Google and comes back with an
// ID token in the URL fragment. Google's ready-made button needs an iframe and a popup,
// which some browsers and extensions block without any error, leaving a dead button.

const NONCE_KEY = "bagirata-google-nonce";

export function startGoogleLogin() {
  const nonce = crypto.randomUUID();
  sessionStorage.setItem(NONCE_KEY, nonce);

  const params = new URLSearchParams({
    client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
    // Must be listed, character for character, under "Authorized redirect URIs" in
    // Google Cloud Console.
    redirect_uri: window.location.origin,
    response_type: "id_token",
    scope: "openid email profile",
    nonce,
    prompt: "select_account",
  });
  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}

function readNonce(idToken) {
  try {
    const payload = idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).nonce;
  } catch {
    return undefined;
  }
}

// Returns null when this page load isn't a return from Google, otherwise
// { credential }, with a null credential when the sign-in failed or was cancelled.
function readGoogleReturn() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const idToken = params.get("id_token");
  if (!idToken && !params.has("error")) return null;

  // Keep the token out of the address bar and the browser history.
  window.history.replaceState(null, "", window.location.pathname + window.location.search);

  // Only accept the answer to a sign-in started in this tab. Without this, a crafted
  // link could sign someone in to another person's account.
  const nonce = sessionStorage.getItem(NONCE_KEY);
  sessionStorage.removeItem(NONCE_KEY);
  const isOurs = Boolean(idToken && nonce) && readNonce(idToken) === nonce;
  return { credential: isOurs ? idToken : null };
}

let googleReturn = readGoogleReturn();

export const cameBackFromGoogle = googleReturn !== null;

// Hands the result out once, so reopening the login screen doesn't reuse an old token.
export function takeGoogleReturn() {
  const result = googleReturn;
  googleReturn = null;
  return result;
}
