import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"

/**
 * GET /api/tasks/video/queue
 * Returns up to 25 unwatched active YouTube video tasks for the swipeable deck.
 * Never exposes `video_secret_code` — only `has_secret_code: boolean`.
 */
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ data: null, error: "Unauthorized" }, { status: 401 })

  const admin = createAdminClient()

  const { data: done } = await admin
    .from("task_completions")
    .select("task_id")
    .eq("user_id", user.id)
    .in("status", ["pending", "approved"])

  const doneIds = (done ?? []).map((r) => r.task_id)

  let query = admin
    .from("tasks")
    .select("*, category:task_categories(id,name,slug)")
    .eq("status", "active")
    .not("youtube_url", "is", null)
    .order("created_at", { ascending: false })
    .limit(25)

  if (doneIds.length > 0) {
    query = query.not("id", "in", `(${doneIds.join(",")})`)
  }

  const { data, error } = await query
  if (error) return NextResponse.json({ data: null, error: error.message }, { status: 500 })

  const safeQueue = (data ?? []).map((raw) => {
    const { video_secret_code, ...safeTask } = raw as Record<string, unknown>
    return {
      ...safeTask,
      has_secret_code:
        typeof video_secret_code === "string" && video_secret_code.trim().length > 0,
    }
  })

  return NextResponse.json({ data: safeQueue, error: null })
}
