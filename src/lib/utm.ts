export interface UtmParams {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
}

const UTM_STORAGE_KEY = "qrmaster_utms";
const UTM_COOKIE_NAME = "qrmaster_utms";
const UTM_KEYS: Array<keyof UtmParams> = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
];

/**
 * Captura parâmetros UTM da URL atual e preserva entre navegações até o cadastro.
 */
export function captureUtmParamsFromUrl(): UtmParams | null {
  if (typeof window === "undefined") return null;

  try {
    const searchParams = new URLSearchParams(window.location.search);
    const found: UtmParams = {};
    let hasAny = false;

    for (const key of UTM_KEYS) {
      const val = searchParams.get(key);
      if (val && val.trim()) {
        found[key] = val.trim().slice(0, 120);
        hasAny = true;
      }
    }

    if (!hasAny) return getStoredUtmParams();

    const serialized = JSON.stringify(found);
    try {
      window.localStorage.setItem(UTM_STORAGE_KEY, serialized);
    } catch {}

    // Cookie curto para preservar UTMs também no fluxo redirect do Google OAuth
    try {
      const secureFlag = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `${UTM_COOKIE_NAME}=${encodeURIComponent(serialized)}; Path=/; Max-Age=2592000; SameSite=Lax${secureFlag}`;
    } catch {}

    return found;
  } catch {
    return null;
  }
}

export function getStoredUtmParams(): UtmParams | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(UTM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return parsed as UtmParams;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearStoredUtmParams(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(UTM_STORAGE_KEY);
    document.cookie = `${UTM_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
  } catch {}
}
