"use client"

/**
 * MonetagScript — conditionally renders the Monetag Multitag ad script.
 *
 * Restricted strictly to `/dashboard/tasks` routes so pop-unders / Smartlink
 * redirects never fire on public pages, auth pages, dashboard overview,
 * withdrawals, profile, games, news, or the admin panel.
 */

import Script from "next/script"
import { usePathname } from "next/navigation"
import type { ParsedMonetagSnippet } from "@/lib/monetag"

const ALLOWED_PREFIXES = [
  "/dashboard/tasks",
]

interface MonetagScriptProps {
  multitag: ParsedMonetagSnippet
}

export function MonetagScript({ multitag }: MonetagScriptProps) {
  const pathname = usePathname()

  // Only render Monetag Multitag / Smartlink on task routes.
  if (!ALLOWED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return null
  }

  if (multitag.kind === "src") {
    return (
      <Script
        id="monetag-multitag"
        src={multitag.src}
        strategy="afterInteractive"
        data-zone={multitag.dataZone}
        data-cfasync={multitag.dataCfasync}
      />
    )
  }

  if (multitag.kind === "inline") {
    return (
      <Script
        id="monetag-multitag"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{ __html: multitag.js }}
      />
    )
  }

  return null
}
