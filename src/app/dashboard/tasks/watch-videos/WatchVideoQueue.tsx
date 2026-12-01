"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import {
  ChevronLeft,
  ChevronRight,
  GripHorizontal,
  PartyPopper,
  Play,
  RefreshCw,
  X,
} from "lucide-react"
import { formatCurrency } from "@/lib/utils"
import WatchVideoClient from "./WatchVideoClient"
import type { Task } from "@/types"

interface Props {
  remaining: number
}

const SWIPE_THRESHOLD = 80

function extractVideoId(url: string): string {
  const match = url.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([^&\n?#]+)/
  )
  return match?.[1] ?? ""
}

function watchModeLabel(task: Task): string {
  if (task.has_secret_code) return "Secret code"
  if (task.video_watch_mode === "full") return "Full video"
  if (task.video_watch_mode === "half") return "Half video"
  return `${task.min_watch_seconds ?? 30}s watch`
}

export default function WatchVideoQueue({ remaining: initialRemaining }: Props) {
  const router = useRouter()
  const [deck, setDeck] = useState<Task[] | null>(null) // null = loading
  const [activeIndex, setActiveIndex] = useState<number | null>(null) // null = grid picker, number = fullscreen swipe mode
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
    setActiveIndex(null)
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

  // Lock body scroll while full-screen viewer is open
  useEffect(() => {
    if (activeIndex === null) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [activeIndex])

  const triggerSwap = useCallback(
    (direction: "left" | "right") => {
      if (!deck || deck.length <= 1 || activeIndex === null || exitDir) return
      setExitDir(direction)
      setIsDragging(false)
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current)
      exitTimerRef.current = setTimeout(() => {
        setActiveIndex((prev) => {
          if (prev === null) return null
          return direction === "left"
            ? (prev + 1) % deck.length
            : (prev - 1 + deck.length) % deck.length
        })
        setDragX(0)
        setExitDir(null)
      }, 200)
    },
    [deck, activeIndex, exitDir]
  )

  // Keyboard navigation in full-screen mode (ArrowLeft, ArrowRight, Escape)
  useEffect(() => {
    if (activeIndex === null) return
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
      if (e.key === "Escape") {
        e.preventDefault()
        setActiveIndex(null)
        setDragX(0)
        setExitDir(null)
      } else if (e.key === "ArrowLeft") {
        e.preventDefault()
        triggerSwap("right")
      } else if (e.key === "ArrowRight") {
        e.preventDefault()
        triggerSwap("left")
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [activeIndex, triggerSwap])

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!deck || deck.length <= 1 || activeIndex === null || exitDir) return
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
    if (!deck || deck.length === 0 || activeIndex === null) return
    const claimedTask = deck[activeIndex]
    setTotalEarned((prev) => prev + claimedTask.reward_amount)
    const nextDeck = deck.filter((t) => t.id !== claimedTask.id)
    setDeck(nextDeck)
    setActiveIndex(nextDeck.length === 0 ? null : activeIndex % nextDeck.length)
    setDragX(0)
    setExitDir(null)
    router.refresh()
  }

  // Loading state
  if (deck === null) {
    return (
      <div className="grid sm:grid-cols-2 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i}>
            <CardContent className="p-3 space-y-2.5">
              <Skeleton className="aspect-video w-full rounded-lg" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/3" />
            </CardContent>
          </Card>
        ))}
      </div>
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
              : "You finished every available video!"}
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

  const currentTask = activeIndex !== null ? deck[activeIndex] : null
  const nextTask =
    activeIndex !== null && deck.length > 1 ? deck[(activeIndex + 1) % deck.length] : null

  const activeTransform =
    exitDir === "left"
      ? "translate3d(-120%, 16px, 0) rotate(-14deg)"
      : exitDir === "right"
        ? "translate3d(120%, 16px, 0) rotate(14deg)"
        : `translate3d(${dragX}px, ${Math.min(Math.abs(dragX) * 0.05, 10)}px, 0) rotate(${dragX * 0.03}deg)`

  const swipeStampOpacity = Math.min(1, Math.max(0, (Math.abs(dragX) - 25) / 60))
  const isSwipingLeft = dragX < -25 || exitDir === "left"
  const isSwipingRight = dragX > 25 || exitDir === "right"

  return (
    <div className="space-y-4">
      {totalEarned > 0 && (
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 flex items-center justify-between text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
          <span>Earned this session</span>
          <span className="font-bold">+{formatCurrency(totalEarned)}</span>
        </div>
      )}

      {/* ── Selectable Video Grid ───────────────────────────────────────── */}
      <div className="grid sm:grid-cols-2 gap-4">
        {deck.map((video, idx) => {
          const vid = video.youtube_url ? extractVideoId(video.youtube_url) : ""
          const thumb = vid ? `https://img.youtube.com/vi/${vid}/hqdefault.jpg` : null
          return (
            <button
              key={video.id}
              type="button"
              onClick={() => {
                setActiveIndex(idx)
                setDragX(0)
                setExitDir(null)
              }}
              className="group text-left rounded-xl border border-border bg-card overflow-hidden hover:border-foreground/30 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <div className="relative aspect-video w-full bg-neutral-900 overflow-hidden">
                {thumb && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={thumb}
                    alt={video.title}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                )}
                <div className="absolute inset-0 bg-black/25 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                  <div className="w-11 h-11 rounded-full bg-black/70 text-white flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Play className="w-5 h-5 fill-white ml-0.5" />
                  </div>
                </div>
                <Badge className="absolute top-2.5 right-2.5 bg-emerald-600 text-white border-0 font-bold text-xs tabular-nums shadow">
                  +{formatCurrency(video.reward_amount)}
                </Badge>
                <span className="absolute bottom-2 left-2.5 text-[10px] font-medium px-2 py-0.5 rounded bg-black/75 text-white/95">
                  {watchModeLabel(video)}
                </span>
              </div>
              <div className="p-3.5">
                <p className="text-sm font-semibold text-foreground line-clamp-2 leading-snug">
                  {video.title}
                </p>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Tap to watch full screen
                </p>
              </div>
            </button>
          )
        })}
      </div>

      {/* ── Full-Screen Swipeable Overlay ───────────────────────────────── */}
      {currentTask && activeIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full-screen video player"
          className="fixed inset-0 z-50 h-[100dvh] w-screen bg-neutral-950/98 backdrop-blur-md flex flex-col overflow-hidden"
        >
          {/* Top Full-Screen Header */}
          <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-b border-white/10 text-white shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setActiveIndex(null)
                  setDragX(0)
                  setExitDir(null)
                }}
                aria-label="Exit full screen"
                className="text-white hover:bg-white/10 hover:text-white rounded-full shrink-0"
              >
                <X className="w-5 h-5" />
              </Button>
              <div className="min-w-0">
                <p className="text-xs font-semibold tabular-nums text-white/90">
                  Video {activeIndex + 1} of {deck.length}
                </p>
                {deck.length > 1 && (
                  <p className="text-[11px] text-white/60 inline-flex items-center gap-1">
                    <GripHorizontal className="w-3 h-3" />
                    Swipe left or right to switch
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {totalEarned > 0 && (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 tabular-nums">
                  +{formatCurrency(totalEarned)}
                </span>
              )}
              <Badge className="bg-emerald-600 text-white border-0 font-bold tabular-nums">
                +{formatCurrency(currentTask.reward_amount)}
              </Badge>
            </div>
          </div>

          {/* Center Swipeable Stage */}
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            className={`relative flex-1 flex items-center justify-center px-3 sm:px-6 py-4 overflow-y-auto select-none ${
              deck.length > 1 ? "cursor-grab active:cursor-grabbing" : ""
            }`}
            style={{ touchAction: "pan-y" }}
          >
            {/* Background next-card silhouette */}
            {nextTask && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute w-full max-w-2xl h-[70%] rounded-2xl border border-white/10 bg-white/[0.04] scale-[0.95] translate-y-3"
              />
            )}

            {/* Active swipeable video card */}
            <div
              className="relative z-10 w-full max-w-2xl"
              style={{
                transform: activeTransform,
                opacity: exitDir ? 0 : 1,
                transition: isDragging
                  ? "none"
                  : "transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease",
              }}
            >
              {/* Swipe direction stamps */}
              {isSwipingLeft && (
                <div
                  className="pointer-events-none absolute top-4 right-4 z-30 rounded-lg border-2 border-amber-400 bg-black/85 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-amber-300 rotate-12"
                  style={{ opacity: exitDir ? 1 : swipeStampOpacity }}
                >
                  Next Video →
                </div>
              )}
              {isSwipingRight && (
                <div
                  className="pointer-events-none absolute top-4 left-4 z-30 rounded-lg border-2 border-primary bg-black/85 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-white -rotate-12"
                  style={{ opacity: exitDir ? 1 : swipeStampOpacity }}
                >
                  ← Previous
                </div>
              )}

              <WatchVideoClient
                key={currentTask.id}
                task={currentTask}
                onClaimed={handleClaimed}
                onSkip={deck.length > 1 ? () => triggerSwap("left") : undefined}
                fullscreen
              />
            </div>
          </div>

          {/* Bottom Full-Screen Swap Controls */}
          {deck.length > 1 && (
            <div className="flex items-center justify-center gap-6 px-4 py-3.5 border-t border-white/10 text-white shrink-0">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => triggerSwap("right")}
                disabled={!!exitDir}
                aria-label="Previous video"
                className="w-12 h-12 rounded-full border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              >
                <ChevronLeft className="w-5 h-5" />
              </Button>

              <p className="text-xs text-white/70 tabular-nums min-w-[96px] text-center">
                {activeIndex + 1} / {deck.length}
              </p>

              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => triggerSwap("left")}
                disabled={!!exitDir}
                aria-label="Next video"
                className="w-12 h-12 rounded-full border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              >
                <ChevronRight className="w-5 h-5" />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
