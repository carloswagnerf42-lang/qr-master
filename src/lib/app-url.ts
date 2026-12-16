const CANONICAL_PROD_URL = "https://qrmasterdigital.com";

/**
 * Resolves the base public application URL for custom domains.
 * 1. Prioritizes qrmasterdigital.com over legacy qrmasterpro.vercel.app.
 * 2. In client runtime, uses window.location.origin (mapping qrmasterpro.vercel.app -> qrmasterdigital.com).
 * 3. In server runtime, uses NEXT_PUBLIC_APP_URL (excluding localhost / legacy vercel domain).
 * 4. In local development SSR fallback, returns http://localhost:3000.
 */
export function getAppUrl(): string {
  // 1. In client runtime, window.location.origin is ground truth (canonicalize legacy vercel host)
  if (typeof window !== "undefined" && window.location?.origin) {
    if (
      window.location.hostname === "qrmasterpro.vercel.app" ||
      window.location.hostname === "www.qrmasterdigital.com"
    ) {
      return CANONICAL_PROD_URL;
    }
    return window.location.origin;
  }

  // 2. Prioritize explicit production environment variables (excluding localhost and legacy vercel)
  const envUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (envUrl && envUrl.trim() !== "" && !envUrl.includes("localhost")) {
    let clean = envUrl.trim().replace(/\/$/, "");
    if (!clean.startsWith("http://") && !clean.startsWith("https://")) {
      clean = `https://${clean}`;
    }
    if (clean.includes("qrmasterpro.vercel.app")) {
      return CANONICAL_PROD_URL;
    }
    return clean;
  }

  // 3. Vercel production deployment URLs -> map legacy domain to qrmasterdigital.com
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL.replace(/\/$/, "");
    if (prod.includes("qrmasterpro.vercel.app")) {
      return CANONICAL_PROD_URL;
    }
    return `https://${prod}`;
  }

  if (process.env.VERCEL_URL) {
    const vUrl = process.env.VERCEL_URL.replace(/\/$/, "");
    if (vUrl.includes("qrmasterpro.vercel.app")) {
      return CANONICAL_PROD_URL;
    }
    return `https://${vUrl}`;
  }

  // 4. Localhost development fallback
  if (envUrl && envUrl.trim() !== "") {
    let clean = envUrl.trim().replace(/\/$/, "");
    if (!clean.startsWith("http://") && !clean.startsWith("https://")) {
      clean = `https://${clean}`;
    }
    return clean;
  }

  return "http://localhost:3000";
}
