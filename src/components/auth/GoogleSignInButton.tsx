"use client";

import React, { useState } from "react";

interface GoogleSignInButtonProps {
  onSuccess?: (credential: string) => void;
  onError?: (error: string) => void;
  text?: "signin_with" | "signup_with" | "continue_with";
  disabled?: boolean;
  nextPath?: string | null;
}

export function GoogleSignInButton({
  text = "continue_with",
  disabled = false,
  nextPath,
}: GoogleSignInButtonProps) {
  const [loading, setLoading] = useState(false);

  const authHref = nextPath
    ? `/api/auth/google?next=${encodeURIComponent(nextPath)}`
    : "/api/auth/google";

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (disabled || loading) return;
    setLoading(true);
    window.location.href = authHref;
  };

  const buttonText =
    text === "signup_with"
      ? "Cadastrar com Google"
      : text === "signin_with"
      ? "Entrar com Google"
      : "Continuar com Google";

  return (
    <a
      href={authHref}
      onClick={handleClick}
      aria-disabled={disabled || loading}
      className={`w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-slate-800/80 hover:bg-slate-700/90 text-slate-100 font-semibold text-xs border border-slate-700/80 shadow-sm flex items-center justify-center gap-3 transition-all active:scale-[0.99] cursor-pointer select-none ${
        disabled || loading ? "opacity-50 pointer-events-none" : ""
      }`}
    >
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
        <path
          fill="#4285F4"
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        />
        <path
          fill="#34A853"
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        />
        <path
          fill="#FBBC05"
          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
        />
        <path
          fill="#EA4335"
          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
        />
      </svg>
      <span>{loading ? "Conectando ao Google..." : buttonText}</span>
    </a>
  );
}
