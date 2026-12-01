"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardTitle, CardDescription } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  ChevronLeft,
  ChevronRight,
  GripHorizontal,
  PartyPopper,
  RefreshCw,
} from "lucide-react"
import { formatCurrency } from "@/lib/utils"
import WatchVideoClient from "./WatchVideoClient"
import type { Task } from "@/types"

interface Props {
  remaining: number
}

const SWIPE_THRESHOLD = 85

function extractVideoId(url: string): string {
  const match = url.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([^&\n?#]+)/
  )
  return match?.[1] ?? ""
}

export default function WatchVideoQueue({ remaining: initialRemaining }: Props) {
  const router = useRouter()
  const [deck, setDeck] = useState<Task[] | null>(null) // null = loading
  const [index, setIndex] = useState(0)
  const [totalEarned, setTotalEarned] = useState(0)
  const [fetchError, setFetchError] = useState<string | null>(null)

  // Swipe gesture state
  const [dragX, setDragX] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [exitDir, setExitDir] = useState<"left" | "right" | null>(null)

  const pointerIdRef = useRef<number | null>(null)
  const startXRef = useRef(0)
  const startYRef = useRef(0)
  const lockedHorizontalRef = useRef<boolean | null>(null)
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const loadQueue = useCallback(async () => {
    setDeck(null)
    setFetchError(null)
    setIndex(0)
    try {
      const res = await fetch("/api/tasks/video/queue", { cache: "no-store" })
      const json = await res.json()
      if (!res.ok) {
        setFetchError(json.error ?? "Failed to load videos. Please try again.")
        setDeck([])
        return
      }
      setDeck(Array.isArray(json.data) ? json.data : [])
    } catch {
      setFetchError("Network error. Please check your connection and try again.")
      setDeck([])
    }
  }, [])

  useEffect(() => {
    void loadQueue()
    return () => {
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current)
    }
  }, [loadQueue])

  const triggerSwap = useCallback(
    (direction: "left" | "right") => {
      if (!deck || deck.length <= 1 || exitDir) return
      setExitDir(direction)
      setIsDragging(false)
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current)
      exitTimerRef.current = setTimeout(() => {
        setIndex((prev) => {
          if (direction === "left") {
            return (prev + 1) % deck.length
          }
          return (prev - 1 + deck.length) % deck.length
        })
        setDragX(0)
        setExitDir(null)
      }, 210)
    },
    [deck, exitDir]
  )

  // Keyboard arrow navigation (ignored when typing in inputs)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!deck || deck.length <= 1) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
      if (e.key === "ArrowLeft") {
        e.preventDefault()
        triggerSwap("right")
      } else if (e.key === "ArrowRight") {
        e.preventDefault()
        triggerSwap("left")
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [deck, triggerSwap])

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!deck || deck.length <= 1 || exitDir) return
    const target = e.target as HTMLElement | null
    if (target?.closest("button, a, input, textarea, select, iframe")) return
    pointerIdRef.current = e.pointerId
    startXRef.current = e.clientX
    startYRef.current = e.clientY
    lockedHorizontalRef.current = null
    setIsDragging(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!isDragging || pointerIdRef.current !== e.pointerId) return
    const dx = e.clientX - startXRef.current
    const dy = e.clientY - startYRef.current

    if (lockedHorizontalRef.current === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
      lockedHorizontalRef.current = Math.abs(dx) >= Math.abs(dy)
      if (!lockedHorizontalRef.current) {
        setIsDragging(false)
        pointerIdRef.current = null
        return
      }
    }

    setDragX(dx)
  }

  function handlePointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    if (pointerIdRef.current !== e.pointerId) return
    pointerIdRef.current = null
    lockedHorizontalRef.current = null
    setIsDragging(false)

    if (dragX <= -SWIPE_THRESHOLD) {
      triggerSwap("left")
    } else if (dragX >= SWIPE_THRESHOLD) {
      triggerSwap("right")
    } else {
      setDragX(0)
    }
  }

  function handleClaimed() {
    if (!deck || deck.length === 0) return
    const claimedTask = deck[index]
    setTotalEarned((prev) => prev + claimedTask.reward_amount)
    const nextDeck = deck.filter((t) => t.id !== claimedTask.id)
    setDeck(nextDeck)
    setIndex((prev) => (nextDeck.length === 0 ? 0 : prev % nextDeck.length))
    setDragX(0)
    setExitDir(null)
    router.refresh()
  }

  // Loading state
  if (deck === null) {
    return (
      <Card>
        <CardContent className="p-4 space-y-3">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="aspect-video w-full rounded-lg" />
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
    )
  }

  // Error state
  if (deck.length === 0 && fetchError) {
    return (
      <Card className="border-destructive/30">
        <CardContent className="p-8 space-y-3 text-center">
          <CardTitle className="text-base text-destructive">Something went wrong</CardTitle>
          <CardDescription>{fetchError}</CardDescription>
          <Button variant="outline" size="sm" onClick={() => void loadQueue()}>
            <RefreshCw className="w-3.5 h-3.5" />
            Try again
          </Button>
        </CardContent>
      </Card>
    )
  }

  // Empty / all done state
  if (deck.length === 0) {
    return (
      <Card className="text-center">
        <CardContent className="p-8 space-y-3">
          <div className="flex justify-center">
            <div className="w-14 h-14 rounded-full bg-emerald-500/10 flex items-center justify-center">
              <PartyPopper className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
            </div>
          </div>
          <CardTitle className="text-lg">You&apos;re all caught up!</CardTitle>
          <CardDescription>
            {initialRemaining === 0
              ? "No new videos right now. Check back later — new videos are added regularly."
              : "You finished every video in your deck!"}
          </CardDescription>
          {totalEarned > 0 && (
            <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
              Session earnings: {formatCurrency(totalEarned)}
            </p>
          )}
        </CardContent>
      </Card>
    )
  }

  const currentTask = deck[index]
  const nextTask = deck.length > 1 ? deck[(index + 1) % deck.length] : null
  const thirdTask = deck.length > 2 ? deck[(index + 2) % deck.length] : null

  // Transform styles for swipe physics
  const activeTransform =
    exitDir === "left"
      ? "translate3d(-120%, 16px, 0) rotate(-14deg)"
      : exitDir === "right"
        ? "translate3d(120%, 16px, 0) rotate(14deg)"
        : `translate3d(${dragX}px, ${Math.min(Math.abs(dragX) * 0.06, 12)}px, 0) rotate(${dragX * 0.035}deg)`

  const swipeStampOpacity = Math.min(1, Math.max(0, (Math.abs(dragX) - 25) / 65))
  const isSwipingLeft = dragX < -25 || exitDir === "left"
  const isSwipingRight = dragX > 25 || exitDir === "right"

  const nextThumbId = nextTask?.youtube_url ? extractVideoId(nextTask.youtube_url) : ""

  return (
    <div className="space-y-5">
      {/* Session earned banner */}
      {totalEarned > 0 && (
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 flex items-center justify-between text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
          <span>Earned this session</span>
          <span className="font-bold">+{formatCurrency(totalEarned)}</span>
        </div>
      )}

      {/* ── Swipeable Card Deck Stack ─────────────────────────────────── */}
      <div className="relative pb-6">
        {/* 3rd card peeking behind */}
        {thirdTask && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-5 bottom-0 rounded-2xl border border-border bg-card/60 opacity-45 scale-[0.94] transition-transform duration-200"
          />
        )}

        {/* 2nd card peeking behind with next video preview */}
        {nextTask && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-2 top-2.5 bottom-3 rounded-2xl border border-border bg-card/90 shadow-sm overflow-hidden transition-transform duration-200"
            style={{
              transform: `scale(${0.97 + Math.min(Math.abs(dragX) / 1500, 0.03)})`,
            }}
          >
            {nextThumbId && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`https://img.youtube.com/vi/${nextThumbId}/hqdefault.jpg`}
                alt=""
                className="w-full h-32 object-cover opacity-20"
              />
            )}
          </div>
        )}

        {/* Active front card */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          className={`relative z-10 select-none ${
            deck.length > 1 ? "cursor-grab active:cursor-grabbing" : ""
          }`}
          style={{
            transform: activeTransform,
            opacity: exitDir ? 0 : 1,
            transition: isDragging
              ? "none"
              : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease",
            touchAction: "pan-y",
          }}
        >
          {/* Swipe direction stamps (Tinder-style) */}
          {isSwipingLeft && (
            <div
              className="pointer-events-none absolute top-12 right-5 z-30 rounded-lg border-2 border-amber-500 bg-background/90 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 rotate-12 shadow-sm"
              style={{ opacity: exitDir ? 1 : swipeStampOpacity }}
            >
              Next Video →
            </div>
          )}
          {isSwipingRight && (
            <div
              className="pointer-events-none absolute top-12 left-5 z-30 rounded-lg border-2 border-primary bg-background/90 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-primary -rotate-12 shadow-sm"
              style={{ opacity: exitDir ? 1 : swipeStampOpacity }}
            >
              ← Previous
            </div>
          )}

          {/* Drag handle strip above video (works even when video is an iframe) */}
          {deck.length > 1 && (
            <div className="flex items-center justify-between px-4 py-2 rounded-t-xl border border-b-0 border-border bg-card text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <GripHorizontal className="w-3.5 h-3.5" />
                Swipe left or right to switch video
              </span>
              <span className="font-semibold tabular-nums text-foreground">
                {index + 1} / {deck.length}
              </span>
            </div>
          )}

          <div className={deck.length > 1 ? "[&>div]:rounded-t-none" : ""}>
            <WatchVideoClient
              key={currentTask.id}
              task={currentTask}
              onClaimed={handleClaimed}
              onSkip={deck.length > 1 ? () => triggerSwap("left") : undefined}
            />
          </div>
        </div>
      </div>

      {/* ── Dating-App Circular Swap Controls ─────────────────────────── */}
      {deck.length > 1 && (
        <div className="flex items-center justify-center gap-5 pt-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => triggerSwap("right")}
            disabled={!!exitDir}
            aria-label="Previous video"
            className="w-12 h-12 rounded-full shadow-sm hover:scale-105 transition-transform"
          >
            <ChevronLeft className="w-5 h-5" />
          </Button>

          <div className="text-center min-w-[92px]">
            <p className="text-xs font-semibold tabular-nums text-foreground">
              Video {index + 1} of {deck.length}
            </p>
            <p className="text-[11px] text-muted-foreground">Swipe or tap arrows</p>
          </div>

          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => triggerSwap("left")}
            disabled={!!exitDir}
            aria-label="Next video"
            className="w-12 h-12 rounded-full shadow-sm hover:scale-105 transition-transform"
          >
            <ChevronRight className="w-5 h-5" />
          </Button>
        </div>
      )}
    </div>
  )
}
