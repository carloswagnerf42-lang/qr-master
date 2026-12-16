import { NextRequest, NextResponse } from "next/server";

const CANONICAL_ORIGIN = "https://qrmasterdigital.com";

export function middleware(req: NextRequest) {
  const hostHeader = req.headers.get("host") || req.nextUrl.hostname || "";
  const host = hostHeader.split(":")[0].toLowerCase().trim();
  const { pathname, search } = req.nextUrl;

  // Preserva webhooks externos sem redirecionamento para evitar rejeição de gateways
  if (pathname.startsWith("/api/webhooks/")) {
    return NextResponse.next();
  }

  // Redirecionamento permanente do legado Vercel e www para o domínio canônico qrmasterdigital.com
  if (host === "qrmasterpro.vercel.app" || host === "www.qrmasterdigital.com") {
    const target = new URL(`${pathname}${search}`, CANONICAL_ORIGIN);
    return NextResponse.redirect(target, 308);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Aplica a todas as rotas exceto assets estáticos internos do Next.js
     */
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
