"use client"

/**
 * MonetagScript — conditionally renders the Monetag Multitag / Smartlink script.
 *
 * Strictly confined to `/dashboard/tasks/smartlink` only.
 * If the user navigates away after the script has loaded, performs a clean full
 * navigation so any global document/window pop-under or smartlink click listeners
 * registered by the ad SDK are completely purged from memory.
 */

import { useEffect, useRef } from "react"
import Script from "next/script"
import { usePathname } from "next/navigation"
import type { ParsedMonetagSnippet } from "@/lib/monetag"

const SMARTLINK_TASK_PATH = "/dashboard/tasks/smartlink"

interface MonetagScriptProps {
  multitag: ParsedMonetagSnippet
}

export function MonetagScript({ multitag }: MonetagScriptProps) {
  const pathname = usePathname()
  const isAllowed = pathname === SMARTLINK_TASK_PATH
  const wasLoadedRef = useRef(false)

  useEffect(() => {
    if (isAllowed && multitag.kind !== "empty") {
      wasLoadedRef.current = true
      return
    }
    if (wasLoadedRef.current && !isAllowed) {
      // Purge global document/window click listeners attached by Monetag
      wasLoadedRef.current = false
      window.location.assign(pathname)
    }
  }, [isAllowed, multitag.kind, pathname])

  if (!isAllowed) {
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
