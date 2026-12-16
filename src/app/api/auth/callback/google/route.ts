import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuthenticatedSessionToken, setSessionCookie } from "@/lib/auth";
import {
  verifyGoogleIdToken,
  safeCompare,
  getOAuthCookieOptions,
  sanitizeOAuthNextPath,
  OAUTH_STATE_COOKIE,
  OAUTH_VERIFIER_COOKIE,
  GOOGLE_LINK_COOKIE,
  OAUTH_NEXT_COOKIE,
} from "@/lib/google-auth";

/**
 * Endpoint de Callback do Google OAuth 2.0
 * Suporta:
 * 1. GET: Fluxo padrão OAuth 2.0 Authorization Code com State e PKCE S256
 * 2. POST: Fluxo Google Identity Services em modo redirect (form-data com 'credential')
 */

export const dynamic = "force-dynamic";

function clearOAuthCookies(res: NextResponse, hostname?: string): NextResponse {
  const cookieOptions = getOAuthCookieOptions(0, hostname);
  res.cookies.set(OAUTH_STATE_COOKIE, "", cookieOptions);
  res.cookies.set(OAUTH_VERIFIER_COOKIE, "", cookieOptions);
  res.cookies.set(OAUTH_NEXT_COOKIE, "", cookieOptions);
  res.cookies.set(OAUTH_STATE_COOKIE, "", { maxAge: 0, path: "/" });
  res.cookies.set(OAUTH_VERIFIER_COOKIE, "", { maxAge: 0, path: "/" });
  res.cookies.set(OAUTH_NEXT_COOKIE, "", { maxAge: 0, path: "/" });
  res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.headers.set("Pragma", "no-cache");
  return res;
}

function parseUtmsFromCookie(raw?: string): {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmTerm: string | null;
  utmContent: string | null;
} {
  const empty = { utmSource: null, utmMedium: null, utmCampaign: null, utmTerm: null, utmContent: null };
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw));
    const clean = (v: unknown) =>
      typeof v === "string" && v.trim().length > 0 ? v.trim().slice(0, 120) : null;
    return {
      utmSource: clean(parsed.utm_source),
      utmMedium: clean(parsed.utm_medium),
      utmCampaign: clean(parsed.utm_campaign),
      utmTerm: clean(parsed.utm_term),
      utmContent: clean(parsed.utm_content),
    };
  } catch {
    return empty;
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://qrmasterdigital.com").replace(/\/$/, "");

  if (error) {
    console.error("[Google OAuth Callback Error]:", error, errorDescription);
    const res = NextResponse.redirect(`${appUrl}/login?error=${encodeURIComponent(errorDescription || error)}`);
    return clearOAuthCookies(res);
  }

  // 1. Validação Criptográfica de State (OAuth CSRF Protection)
  const storedState = req.cookies.get(OAUTH_STATE_COOKIE)?.value;
  const storedVerifier = req.cookies.get(OAUTH_VERIFIER_COOKIE)?.value;

  if (!state || !storedState || !safeCompare(state, storedState)) {
    console.error("[Google OAuth Callback Error]: State ausente ou inválido.");
    const res = NextResponse.redirect(`${appUrl}/login?error=invalid_oauth_state`);
    return clearOAuthCookies(res);
  }

  if (!code) {
    const res = NextResponse.redirect(`${appUrl}/login?error=missing_code`);
    return clearOAuthCookies(res);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = `${appUrl}/api/auth/callback/google`;

  if (!clientId || !clientSecret) {
    console.error("[Google OAuth Error]: GOOGLE_CLIENT_ID ou GOOGLE_CLIENT_SECRET ausentes no ambiente.");
    const res = NextResponse.redirect(`${appUrl}/login?error=oauth_configuration_missing`);
    return clearOAuthCookies(res);
  }

  try {
    // 2. Troca o Authorization Code pelo ID Token e Access Token com Google (incluindo PKCE code_verifier)
    const tokenParams = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    });

    if (storedVerifier) {
      tokenParams.set("code_verifier", storedVerifier);
    }

    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: tokenParams,
    });

    if (!tokenResponse.ok) {
      const errBody = await tokenResponse.text();
      console.error("[Google Token Exchange Failed]:", errBody);
      const res = NextResponse.redirect(`${appUrl}/login?error=token_exchange_failed`);
      return clearOAuthCookies(res);
    }

    const tokenData = await tokenResponse.json();
    const idToken = tokenData.id_token;

    if (!idToken) {
      const res = NextResponse.redirect(`${appUrl}/login?error=missing_id_token`);
      return clearOAuthCookies(res);
    }

    // 3. Valida o ID Token recebido
    const googleUser = await verifyGoogleIdToken(idToken);
    if (!googleUser || !googleUser.emailVerified) {
      const res = NextResponse.redirect(`${appUrl}/login?error=unverified_google_account`);
      return clearOAuthCookies(res);
    }

    const safeNextPath = sanitizeOAuthNextPath(req.cookies.get(OAUTH_NEXT_COOKIE)?.value);
    const utmData = parseUtmsFromCookie(req.cookies.get("qrmaster_utms")?.value);

    // 4. Processa Login / Cadastro / Vinculação Segura
    return await processGoogleUserAndRedirect(googleUser, idToken, appUrl, safeNextPath, utmData);
  } catch (err) {
    console.error("[Google OAuth Exception]:", err);
    const res = NextResponse.redirect(`${appUrl}/login?error=server_error`);
    return clearOAuthCookies(res);
  }
}

export async function POST(req: NextRequest) {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://qrmasterdigital.com").replace(/\/$/, "");

  try {
    let credential = "";

    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      credential = (formData.get("credential") as string) || "";
    } else {
      const body = await req.json().catch(() => ({}));
      credential = body.credential || "";
    }

    if (!credential) {
      const res = NextResponse.redirect(`${appUrl}/login?error=missing_credential`);
      return clearOAuthCookies(res);
    }

    const googleUser = await verifyGoogleIdToken(credential);
    if (!googleUser || !googleUser.emailVerified) {
      const res = NextResponse.redirect(`${appUrl}/login?error=unverified_google_account`);
      return clearOAuthCookies(res);
    }

    const safeNextPath = sanitizeOAuthNextPath(req.cookies.get(OAUTH_NEXT_COOKIE)?.value);
    const utmData = parseUtmsFromCookie(req.cookies.get("qrmaster_utms")?.value);

    return await processGoogleUserAndRedirect(googleUser, credential, appUrl, safeNextPath, utmData);
  } catch (err) {
    console.error("[Google OAuth POST Exception]:", err);
    const res = NextResponse.redirect(`${appUrl}/login?error=server_error`);
    return clearOAuthCookies(res);
  }
}

async function processGoogleUserAndRedirect(
  googleUser: { sub: string; email: string; name: string; picture?: string },
  credential: string,
  appUrl: string,
  nextPath: string | null = null,
  utmData?: {
    utmSource: string | null;
    utmMedium: string | null;
    utmCampaign: string | null;
    utmTerm: string | null;
    utmContent: string | null;
  }
) {
  const successUrlObj = new URL(nextPath || "/dashboard", appUrl);
  successUrlObj.searchParams.set("auth", "google");
  const successRedirectUrl = successUrlObj.toString();

  // A. Verifica se existe conta em AuthAccount para este Google sub ID
  const existingAccount = await prisma.authAccount.findUnique({
    where: {
      provider_providerAccountId: {
        provider: "google",
        providerAccountId: googleUser.sub,
      },
    },
    include: { user: true },
  });

  if (existingAccount && existingAccount.user) {
    const user = existingAccount.user;
    const { token } = await createAuthenticatedSessionToken({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      planId: user.planId,
    });

    await setSessionCookie(token);

    await prisma.activityLog.create({
      data: {
        userId: user.id,
        action: "LOGIN",
        description: "Login efetuado via Google OAuth Redirect",
      },
    });

    const res = NextResponse.redirect(successRedirectUrl);
    res.cookies.set(GOOGLE_LINK_COOKIE, "", getOAuthCookieOptions(0, appUrl));
    res.cookies.set(GOOGLE_LINK_COOKIE, "", { maxAge: 0, path: "/" });
    return clearOAuthCookies(res);
  }

  // B. Verifica se usuário já existe pelo e-mail
  const existingUser = await prisma.user.findUnique({
    where: { email: googleUser.email },
  });

  if (existingUser) {
    // Se possui senha, exige vinculação segura (Cenário C) SEM expor token na URL (AUTH-01-02)
    if (existingUser.passwordHash) {
      const res = NextResponse.redirect(
        `${appUrl}/login?link_email=${encodeURIComponent(existingUser.email)}`
      );
      res.cookies.set(GOOGLE_LINK_COOKIE, credential, getOAuthCookieOptions(300, appUrl));
      return clearOAuthCookies(res);
    }

    // Se não tem senha (ex: outro OAuth), vincula direto
    await prisma.authAccount.create({
      data: {
        userId: existingUser.id,
        provider: "google",
        providerAccountId: googleUser.sub,
      },
    });

    const { token } = await createAuthenticatedSessionToken({
      id: existingUser.id,
      name: existingUser.name,
      email: existingUser.email,
      role: existingUser.role,
      planId: existingUser.planId,
    });

    await setSessionCookie(token);

    await prisma.activityLog.create({
      data: {
        userId: existingUser.id,
        action: "LOGIN",
        description: "Conta Google vinculada via OAuth Redirect",
      },
    });

    const res = NextResponse.redirect(successRedirectUrl);
    res.cookies.set(GOOGLE_LINK_COOKIE, "", getOAuthCookieOptions(0, appUrl));
    res.cookies.set(GOOGLE_LINK_COOKIE, "", { maxAge: 0, path: "/" });
    return clearOAuthCookies(res);
  }

  // C. Usuário novo: cadastro com plano FREE
  const defaultPlan = await prisma.plan.findFirst({
    where: { name: "FREE" },
  });

  const newUser = await prisma.user.create({
    data: {
      name: googleUser.name,
      email: googleUser.email,
      passwordHash: null,
      role: googleUser.email.toLowerCase().trim() === "masterdigitalqr@gmail.com" ? "ADMIN" : "USER",
      avatarUrl: googleUser.picture || null,
      planId: defaultPlan?.id || null,
      utmSource: utmData?.utmSource ?? null,
      utmMedium: utmData?.utmMedium ?? null,
      utmCampaign: utmData?.utmCampaign ?? null,
      utmTerm: utmData?.utmTerm ?? null,
      utmContent: utmData?.utmContent ?? null,
      settings: {
        create: {
          theme: "system",
          language: "pt-BR",
          notifyNewScans: true,
          notifyWeeklyReport: true,
          notifyLimitAlert: true,
          analyticsConsent: true,
          dataRetentionDays: 365,
        },
      },
      accounts: {
        create: {
          provider: "google",
          providerAccountId: googleUser.sub,
        },
      },
    },
  });

  await prisma.category.createMany({
    data: [
      { userId: newUser.id, name: "Marketing", color: "#6366f1" },
      { userId: newUser.id, name: "Vendas", color: "#10b981" },
      { userId: newUser.id, name: "Redes Sociais", color: "#06b6d4" },
    ],
  });

  const { token } = await createAuthenticatedSessionToken({
    id: newUser.id,
    name: newUser.name,
    email: newUser.email,
    role: newUser.role,
    planId: newUser.planId,
  });

  await setSessionCookie(token);

  await prisma.activityLog.create({
    data: {
      userId: newUser.id,
      action: "LOGIN",
      description: "Conta criada e login efetuado via Google OAuth Redirect",
    },
  });

  const res = NextResponse.redirect(successRedirectUrl);
  res.cookies.set(GOOGLE_LINK_COOKIE, "", getOAuthCookieOptions(0, appUrl));
  res.cookies.set(GOOGLE_LINK_COOKIE, "", { maxAge: 0, path: "/" });
  return clearOAuthCookies(res);
}
