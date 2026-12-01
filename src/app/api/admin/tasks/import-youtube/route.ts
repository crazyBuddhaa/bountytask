import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getActiveAdminRole } from "@/lib/security"
import { auditLog } from "@/lib/audit"
import { getClientIp } from "@/lib/utils"

export const dynamic = "force-dynamic"

interface ChannelVideo {
  videoId: string
  title: string
  url: string
  thumbnail: string
  publishedAt: string | null
  alreadyImported: boolean
}

function extractVideoId(url: string): string {
  const m = url.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([^&\n?#]+)/
  )
  return m?.[1] ?? ""
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
}

/**
 * Resolve a YouTube channel URL (@handle, /channel/UC..., /c/..., or raw UC... ID)
 * into a canonical UC... channel ID.
 */
async function resolveChannelId(rawInput: string): Promise<string | null> {
  const input = rawInput.trim()
  if (!input) return null

  // Direct UC... channel ID
  if (/^UC[A-Za-z0-9_-]{20,}$/.test(input)) {
    return input
  }

  // URL containing /channel/UC...
  const directMatch = input.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{20,})/i)
  if (directMatch) return directMatch[1]

  // Build safe YouTube channel URL for @handle or custom path
  let targetUrl = input
  if (input.startsWith("@")) {
    targetUrl = `https://www.youtube.com/${input}`
  } else if (!/^https?:\/\//i.test(input)) {
    targetUrl = `https://www.youtube.com/@${input.replace(/^\/+/, "")}`
  }

  let parsed: URL
  try {
    parsed = new URL(targetUrl)
  } catch {
    return null
  }
  const host = parsed.hostname.toLowerCase()
  if (host !== "youtube.com" && host !== "www.youtube.com" && host !== "m.youtube.com") {
    return null
  }

  const res = await fetch(parsed.toString(), {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
    },
    signal: AbortSignal.timeout(12_000),
  })
  if (!res.ok) return null
  const html = await res.text()

  const patterns = [
    /"externalId"\s*:\s*"(UC[A-Za-z0-9_-]{20,})"/,
    /"channelId"\s*:\s*"(UC[A-Za-z0-9_-]{20,})"/,
    /youtube\.com\/channel\/(UC[A-Za-z0-9_-]{20,})/,
    /feeds\/videos\.xml\?channel_id=(UC[A-Za-z0-9_-]{20,})/,
  ]
  for (const re of patterns) {
    const m = html.match(re)
    if (m?.[1]) return m[1]
  }
  return null
}

/**
 * Fetch videos via YouTube Data API v3 (when YOUTUBE_API_KEY is configured)
 * using the channel's uploads playlist (`UU` + channelId.slice(2)) — up to 200 videos.
 */
async function fetchViaApiKey(channelId: string, apiKey: string): Promise<Omit<ChannelVideo, "alreadyImported">[]> {
  const uploadsPlaylistId = `UU${channelId.slice(2)}`
  const videos: Omit<ChannelVideo, "alreadyImported">[] = []
  let pageToken = ""

  for (let page = 0; page < 4; page++) {
    const url = new URL("https://www.googleapis.com/youtube/v3/playlistItems")
    url.searchParams.set("part", "snippet")
    url.searchParams.set("playlistId", uploadsPlaylistId)
    url.searchParams.set("maxResults", "50")
    url.searchParams.set("key", apiKey)
    if (pageToken) url.searchParams.set("pageToken", pageToken)

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(12_000) })
    if (!res.ok) break
    const json = (await res.json()) as {
      items?: Array<{
        snippet?: {
          title?: string
          publishedAt?: string
          resourceId?: { videoId?: string }
        }
      }>
      nextPageToken?: string
    }

    for (const item of json.items ?? []) {
      const videoId = item.snippet?.resourceId?.videoId
      const title = item.snippet?.title
      if (!videoId || !title || title === "Deleted video" || title === "Private video") continue
      videos.push({
        videoId,
        title,
        url: `https://www.youtube.com/watch?v=${videoId}`,
        thumbnail: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
        publishedAt: item.snippet?.publishedAt ?? null,
      })
    }

    if (!json.nextPageToken) break
    pageToken = json.nextPageToken
  }

  return videos
}

/**
 * Fetch latest 15 videos via YouTube's official public Atom RSS feed (no API key required).
 */
async function fetchViaRss(channelId: string): Promise<Omit<ChannelVideo, "alreadyImported">[]> {
  const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`
  const res = await fetch(feedUrl, {
    headers: { "User-Agent": "BountyTask/1.0" },
    signal: AbortSignal.timeout(12_000),
  })
  if (!res.ok) return []
  const xml = await res.text()

  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? []
  const videos: Omit<ChannelVideo, "alreadyImported">[] = []

  for (const entry of entries) {
    const idMatch = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)
    const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/)
    const pubMatch = entry.match(/<published>([^<]+)<\/published>/)
    const videoId = idMatch?.[1]?.trim()
    const title = titleMatch?.[1] ? decodeXmlEntities(titleMatch[1].trim()) : null
    if (!videoId || !title) continue

    videos.push({
      videoId,
      title,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      thumbnail: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
      publishedAt: pubMatch?.[1]?.trim() ?? null,
    })
  }

  return videos
}

export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ data: null, error: "Unauthorized" }, { status: 401 })
  if (!(await getActiveAdminRole(user.id)).isAdmin) {
    return NextResponse.json({ data: null, error: "Forbidden" }, { status: 403 })
  }

  const channelInput = request.nextUrl.searchParams.get("channel") ?? ""
  if (!channelInput.trim()) {
    return NextResponse.json({ data: null, error: "Enter a YouTube channel URL or handle." }, { status: 400 })
  }

  try {
    const channelId = await resolveChannelId(channelInput)
    if (!channelId) {
      return NextResponse.json(
        { data: null, error: "Could not resolve that YouTube channel. Try pasting the full channel URL (e.g. https://www.youtube.com/@yourhandle)." },
        { status: 400 }
      )
    }

    const apiKey = process.env.YOUTUBE_API_KEY
    let source: "api" | "rss" = "rss"
    let fetched: Omit<ChannelVideo, "alreadyImported">[] = []

    if (apiKey) {
      fetched = await fetchViaApiKey(channelId, apiKey)
      if (fetched.length > 0) source = "api"
    }
    if (fetched.length === 0) {
      fetched = await fetchViaRss(channelId)
      source = "rss"
    }

    if (fetched.length === 0) {
      return NextResponse.json(
        { data: null, error: "No public videos found on that channel." },
        { status: 404 }
      )
    }

    // Check which video IDs already exist in public.tasks so we never duplicate
    const admin = createAdminClient()
    const { data: existingRows } = await admin
      .from("tasks")
      .select("youtube_url")
      .not("youtube_url", "is", null)

    const existingIds = new Set(
      (existingRows ?? [])
        .map((r) => (typeof r.youtube_url === "string" ? extractVideoId(r.youtube_url) : ""))
        .filter(Boolean)
    )

    const videos: ChannelVideo[] = fetched.map((v) => ({
      ...v,
      alreadyImported: existingIds.has(v.videoId),
    }))

    return NextResponse.json({
      data: { channelId, source, videos },
      error: null,
    })
  } catch (err) {
    console.error("[admin/tasks/import-youtube] GET error:", err)
    return NextResponse.json(
      { data: null, error: "Failed to fetch channel videos. Please try again." },
      { status: 500 }
    )
  }
}

const importSchema = z.object({
  videos: z
    .array(
      z.object({
        videoId: z.string().min(5).max(32),
        title: z.string().min(1).max(200),
        url: z.string().url(),
      })
    )
    .min(1)
    .max(200),
  reward_amount: z.number().int().min(1).max(1_000_000),
  video_watch_mode: z.enum(["full", "half", "custom"]).default("full"),
  min_watch_seconds: z.number().int().min(10).max(3600).nullable().optional(),
  status: z.enum(["active", "draft"]).default("active"),
})

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ data: null, error: "Unauthorized" }, { status: 401 })
  if (!(await getActiveAdminRole(user.id)).isAdmin) {
    return NextResponse.json({ data: null, error: "Forbidden" }, { status: 403 })
  }

  const body = await request.json().catch(() => null)
  const parsed = importSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ data: null, error: parsed.error.errors[0].message }, { status: 400 })
  }

  const admin = createAdminClient()

  // Re-check existing youtube_urls server-side to guarantee zero duplicates
  const { data: existingRows } = await admin
    .from("tasks")
    .select("youtube_url")
    .not("youtube_url", "is", null)

  const existingIds = new Set(
    (existingRows ?? [])
      .map((r) => (typeof r.youtube_url === "string" ? extractVideoId(r.youtube_url) : ""))
      .filter(Boolean)
  )

  const toInsert = parsed.data.videos
    .filter((v) => !existingIds.has(v.videoId))
    .map((v) => ({
      title: v.title.slice(0, 150),
      description: "Watch this YouTube video to unlock your instant Naira reward.",
      instructions: "Press play and keep this tab active until the watch progress reaches 100%, then click Claim.",
      type: "unverified" as const,
      status: parsed.data.status,
      reward_amount: parsed.data.reward_amount,
      requires_proof: false,
      youtube_url: v.url,
      video_watch_mode: parsed.data.video_watch_mode,
      min_watch_seconds:
        parsed.data.video_watch_mode === "custom"
          ? (parsed.data.min_watch_seconds ?? 30)
          : null,
      created_by: user.id,
    }))

  const skippedCount = parsed.data.videos.length - toInsert.length

  if (toInsert.length === 0) {
    return NextResponse.json({
      data: { importedCount: 0, skippedCount },
      error: null,
    })
  }

  const { data: inserted, error } = await admin
    .from("tasks")
    .insert(toInsert)
    .select("id")

  if (error) {
    return NextResponse.json({ data: null, error: error.message }, { status: 500 })
  }

  await auditLog({
    actorId: user.id,
    action: "task.bulk_import_youtube",
    targetType: "task",
    details: {
      importedCount: inserted?.length ?? toInsert.length,
      skippedCount,
      reward_amount: parsed.data.reward_amount,
      video_watch_mode: parsed.data.video_watch_mode,
    },
    ipAddress: getClientIp(request.headers),
  })

  return NextResponse.json(
    {
      data: {
        importedCount: inserted?.length ?? toInsert.length,
        skippedCount,
      },
      error: null,
    },
    { status: 201 }
  )
}
