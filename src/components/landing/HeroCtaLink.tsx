"use client";

import React from "react";
import Link from "next/link";
import { trackHeroCtaClick } from "@/lib/analytics";

interface HeroCtaLinkProps {
  href: string;
  ctaLabel: string;
  className?: string;
  children: React.ReactNode;
}

export function HeroCtaLink({ href, ctaLabel, className, children }: HeroCtaLinkProps) {
  return (
    <Link
      href={href}
      onClick={() => trackHeroCtaClick(ctaLabel, href)}
      className={className}
    >
      {children}
    </Link>
  );
}
