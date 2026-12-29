import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type Unsubscribe,
  type User,
} from "firebase/auth";
import type { FirebaseWebConfig } from "../types/driftos";

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;

export interface SignInPopupResult {
  user: User | null;
  needsExternalBrowser?: boolean;
  standaloneUrl?: string;
  errorMessage?: string;
}

const POPUP_FALLBACK_CODES = new Set([
  "auth/popup-blocked",
  "auth/popup-closed-by-user",
  "auth/cancelled-popup-request",
  "auth/unauthorized-domain",
]);

export function getStandaloneBrowserUrl(): string {
  const url = new URL(window.location.href);
  if (url.hostname === "127.0.0.1") {
    url.hostname = "localhost";
  }
  return url.toString();
}

export function isEmbeddedPreview(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function initFirebaseAuth(config: FirebaseWebConfig | null): Auth | null {
  if (!config || !config.apiKey || !config.projectId) {
    return null;
  }
  if (!firebaseApp) {
    firebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(config);
  }
  if (!firebaseAuth) {
    firebaseAuth = getAuth(firebaseApp);
  }
  return firebaseAuth;
}

export function subscribeToAuthState(
  config: FirebaseWebConfig | null,
  callback: (user: User | null) => void,
): Unsubscribe {
  const auth = initFirebaseAuth(config);
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGooglePopup(
  config: FirebaseWebConfig | null,
): Promise<SignInPopupResult> {
  const auth = initFirebaseAuth(config);
  if (!auth) {
    return { user: null, errorMessage: "Firebase Auth is not configured in this environment." };
  }

  // Firebase Auth pre-authorizes `localhost`, never raw `127.0.0.1`.
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === "127.0.0.1") {
    standaloneUrl.hostname = "localhost";
    window.location.replace(standaloneUrl.toString());
    return { user: null };
  }

  if (isEmbeddedPreview()) {
    return {
      user: null,
      needsExternalBrowser: true,
      standaloneUrl: standaloneUrl.toString(),
      errorMessage: "Google Sign-In requires a full browser tab outside an embedded preview.",
    };
  }

  const provider = new GoogleAuthProvider();
  try {
    const credential = await signInWithPopup(auth, provider);
    return { user: credential.user };
  } catch (err: unknown) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: string }).code ?? "")
        : "";
    if (POPUP_FALLBACK_CODES.has(code)) {
      return {
        user: null,
        needsExternalBrowser: true,
        standaloneUrl: standaloneUrl.toString(),
        errorMessage:
          code === "auth/popup-closed-by-user"
            ? "Sign-in popup was closed before completing. Click Sign in or open in a standalone browser tab."
            : "Popup sign-in could not complete in this window. Open DriftOS in a standalone browser tab to sign in.",
      };
    }
    return {
      user: null,
      errorMessage: err instanceof Error ? err.message : "Google Sign-In failed.",
    };
  }
}

export async function signOutFromFirebase(config: FirebaseWebConfig | null): Promise<void> {
  const auth = initFirebaseAuth(config);
  if (auth) {
    await signOut(auth);
  }
}

export async function getCurrentIdToken(): Promise<string | null> {
  if (!firebaseAuth?.currentUser) {
    return null;
  }
  return firebaseAuth.currentUser.getIdToken();
}
