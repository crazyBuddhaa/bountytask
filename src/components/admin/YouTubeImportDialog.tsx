"use client"

import { useState } from "react"
import { Youtube, Loader2, CheckCircle2, Download } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface ChannelVideo {
  videoId: string
  title: string
  url: string
  thumbnail: string
  publishedAt: string | null
  alreadyImported: boolean
}

export function YouTubeImportDialog({ onImported }: { onImported: () => void }) {
  const [open, setOpen] = useState(false)
  const [channelInput, setChannelInput] = useState("")
  const [fetching, setFetching] = useState(false)
  const [importing, setImporting] = useState(false)
  const [source, setSource] = useState<"api" | "rss" | null>(null)
  const [videos, setVideos] = useState<ChannelVideo[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  // Default task settings for bulk import
  const [rewardNaira, setRewardNaira] = useState("2")
  const [watchMode, setWatchMode] = useState<"full" | "half" | "custom">("full")
  const [customSeconds, setCustomSeconds] = useState("30")
  const [status, setStatus] = useState<"active" | "draft">("active")

  async function handleFetch(e: React.FormEvent) {
    e.preventDefault()
    if (!channelInput.trim()) {
      toast.error("Enter a YouTube channel URL or @handle")
      return
    }
    setFetching(true)
    setVideos([])
    setSelectedIds(new Set())
    try {
      const res = await fetch(
        `/api/admin/tasks/import-youtube?channel=${encodeURIComponent(channelInput.trim())}`
      )
      const json = await res.json()
      if (!res.ok || json.error) {
        toast.error(json.error ?? "Failed to fetch channel videos")
        return
      }
      const list = (json.data?.videos ?? []) as ChannelVideo[]
      setVideos(list)
      setSource(json.data?.source ?? "rss")
      // Auto-select all videos not yet imported
      setSelectedIds(new Set(list.filter((v) => !v.alreadyImported).map((v) => v.videoId)))
      if (list.length === 0) {
        toast.info("No videos found on that channel.")
      }
    } catch {
      toast.error("Network error fetching channel videos")
    } finally {
      setFetching(false)
    }
  }

  function toggleVideo(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function selectAllNew() {
    setSelectedIds(new Set(videos.filter((v) => !v.alreadyImported).map((v) => v.videoId)))
  }

  async function handleImport() {
    const chosen = videos.filter((v) => selectedIds.has(v.videoId) && !v.alreadyImported)
    if (chosen.length === 0) {
      toast.error("Select at least one new video to import")
      return
    }
    const rewardKobo = Math.round((parseFloat(rewardNaira) || 0) * 100)
    if (rewardKobo < 1) {
      toast.error("Reward must be at least ₦0.01")
      return
    }

    setImporting(true)
    try {
      const res = await fetch("/api/admin/tasks/import-youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videos: chosen.map((v) => ({
            videoId: v.videoId,
            title: v.title,
            url: v.url,
          })),
          reward_amount: rewardKobo,
          video_watch_mode: watchMode,
          min_watch_seconds: watchMode === "custom" ? (parseInt(customSeconds, 10) || 30) : null,
          status,
        }),
      })
      const json = await res.json()
      if (!res.ok || json.error) {
        toast.error(json.error ?? "Import failed")
        return
      }
      const { importedCount, skippedCount } = json.data as {
        importedCount: number
        skippedCount: number
      }
      toast.success(
        `Imported ${importedCount} video${importedCount === 1 ? "" : "s"}${
          skippedCount > 0 ? ` (${skippedCount} already existed)` : ""
        }`
      )
      setOpen(false)
      setVideos([])
      setSelectedIds(new Set())
      onImported()
    } catch {
      toast.error("Network error during import")
    } finally {
      setImporting(false)
    }
  }

  const newAvailableCount = videos.filter((v) => !v.alreadyImported).length

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Youtube className="w-4 h-4 text-red-500" />
        Import Channel
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Youtube className="w-5 h-5 text-red-500" />
              Import Videos from YouTube Channel
            </DialogTitle>
            <DialogDescription>
              Existing video tasks are never removed or overwritten — duplicates are skipped
              automatically.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleFetch} className="flex gap-2">
            <Input
              placeholder="https://www.youtube.com/@yourhandle or UC..."
              value={channelInput}
              onChange={(e) => setChannelInput(e.target.value)}
              className="flex-1"
            />
            <Button type="submit" disabled={fetching}>
              {fetching ? <Loader2 className="w-4 h-4 animate-spin" /> : "Fetch Videos"}
            </Button>
          </form>

          {videos.length > 0 && (
            <div className="space-y-4 overflow-y-auto pr-1 flex-1">
              {/* Bulk import defaults */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border border-border bg-muted/30 p-3">
                <div>
                  <Label className="text-xs">Reward (₦)</Label>
                  <Input
                    type="number"
                    min="0.1"
                    step="0.5"
                    value={rewardNaira}
                    onChange={(e) => setRewardNaira(e.target.value)}
                    className="mt-1 h-8 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-xs">Watch requirement</Label>
                  <Select
                    value={watchMode}
                    onValueChange={(v) => setWatchMode(v as "full" | "half" | "custom")}
                  >
                    <SelectTrigger className="mt-1 h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="full">Full (~100%)</SelectItem>
                      <SelectItem value="half">Half (50%)</SelectItem>
                      <SelectItem value="custom">Custom sec</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {watchMode === "custom" ? (
                  <div>
                    <Label className="text-xs">Seconds</Label>
                    <Input
                      type="number"
                      min={10}
                      value={customSeconds}
                      onChange={(e) => setCustomSeconds(e.target.value)}
                      className="mt-1 h-8 text-xs"
                    />
                  </div>
                ) : (
                  <div>
                    <Label className="text-xs">Initial status</Label>
                    <Select value={status} onValueChange={(v) => setStatus(v as "active" | "draft")}>
                      <SelectTrigger className="mt-1 h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="draft">Draft</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="flex flex-col justify-end">
                  <p className="text-[11px] text-muted-foreground">
                    Source: <strong>{source === "api" ? "YouTube API" : "Public RSS (latest 15)"}</strong>
                  </p>
                  <button
                    type="button"
                    onClick={selectAllNew}
                    className="text-[11px] text-primary hover:underline text-left mt-0.5"
                  >
                    Select all new ({newAvailableCount})
                  </button>
                </div>
              </div>

              {/* Video list */}
              <div className="divide-y divide-border rounded-lg border border-border overflow-hidden">
                {videos.map((v) => {
                  const checked = selectedIds.has(v.videoId)
                  return (
                    <label
                      key={v.videoId}
                      className={`flex items-center gap-3 p-2.5 text-sm ${
                        v.alreadyImported
                          ? "opacity-60 bg-muted/20 cursor-not-allowed"
                          : "hover:bg-muted/40 cursor-pointer"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={v.alreadyImported}
                        onChange={() => toggleVideo(v.videoId)}
                        className="rounded border-border"
                      />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={v.thumbnail}
                        alt=""
                        className="w-16 h-10 rounded object-cover shrink-0 bg-muted"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-foreground truncate">{v.title}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {v.publishedAt ? new Date(v.publishedAt).toLocaleDateString() : v.videoId}
                        </p>
                      </div>
                      {v.alreadyImported && (
                        <Badge variant="secondary" className="shrink-0 text-[10px] gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                          Imported
                        </Badge>
                      )}
                    </label>
                  )
                })}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => void handleImport()}
              disabled={importing || selectedIds.size === 0}
            >
              {importing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              Import {selectedIds.size} Video{selectedIds.size === 1 ? "" : "s"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
