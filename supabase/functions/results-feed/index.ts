import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const BUCKET = "pinfall-media";
const COURSE_ID = "tamanend";
const SIGN_SECONDS = 3600;
// The smaller web copies were all made before this. Later files under web/ are not ours.
const WEB_COPIES_BEFORE = Date.parse("2026-12-18T00:00:00Z");

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function countedHoles(data: unknown): number {
  const holes = (data as { holes?: unknown })?.holes;
  if (!Array.isArray(holes)) return 0;
  return holes.filter((h) => typeof h?.strokes === "number" && h.strokes > 0).length;
}

interface RoundRow {
  id: string;
  course_id: string;
  device_id: string | null;
  started_at: string;
  finished_at: string;
  created_at: string;
  data: unknown;
}

// Two early rounds were also imported by hand, so the phone's own upload wins over the import.
// Anyone can add a round, so no other round may hide one that shares its times.
function dropImportedCopies(rows: RoundRow[]): RoundRow[] {
  const isImport = (row: RoundRow) => (row.device_id ?? "").endsWith("-import");
  const times = (row: RoundRow) => `${row.started_at}|${row.finished_at}`;
  const uploaded = new Set(rows.filter((row) => !isImport(row)).map(times));
  return rows.filter((row) => !isImport(row) || !uploaded.has(times(row)));
}

// The files a round was saved with. A round can't be changed, so a file added later isn't listed.
function savedFiles(data: unknown): Set<string> {
  const list = (data as { attachments?: unknown })?.attachments;
  if (!Array.isArray(list)) return new Set();
  return new Set(list.map((item) => String(item?.file ?? "").replace(/^.*\//, "")));
}

interface Pin {
  hole: number;
  target: string;
  variant: string;
  lat: number;
  lng: number;
  accuracy_m: number | null;
}

function accuracy(pin: Pin) {
  return pin.accuracy_m != null && pin.accuracy_m >= 0 ? pin.accuracy_m : Infinity;
}

async function buildFeed(admin: SupabaseClient, selected: string | null) {
  const course = selected ?? COURSE_ID;
  const { data: rows, error } = await admin
    .from("pinfall_rounds")
    .select("id, course_id, device_id, started_at, finished_at, created_at, data")
    .eq("course_id", course)
    .order("started_at", { ascending: true });
  if (error) throw new Error("rounds: " + error.message);

  const fullRounds = ((rows ?? []) as RoundRow[]).filter((r) => countedHoles(r.data) >= (course === COURSE_ID ? 9 : 1));
  const rounds = dropImportedCopies(fullRounds);

  const out = [];
  for (const round of rounds) {
    const prefix = "rounds/" + round.id;
    const webPrefix = prefix + "/web";

    const [origRes, webRes] = await Promise.all([
      admin.storage.from(BUCKET).list(prefix, { limit: 1000 }),
      admin.storage.from(BUCKET).list(webPrefix, { limit: 1000 }),
    ]);
    if (origRes.error) throw new Error("list: " + origRes.error.message);

    const webNames = new Set<string>();
    if (!webRes.error && Array.isArray(webRes.data)) {
      for (const f of webRes.data) {
        if (f?.name && Date.parse(f.created_at) < WEB_COPIES_BEFORE) webNames.add(f.name);
      }
    }

    const saved = savedFiles(round.data);
    const byHoleIndex = new Map<string, { hole: number; index: number; path: string }>();
    for (const f of origRes.data ?? []) {
      const m = /^hole-(\d+)-(\d+)\.[A-Za-z0-9]+$/.exec(f.name);
      if (!m || !saved.has(f.name)) continue;
      const hole = Number(m[1]);
      const index = Number(m[2]);
      const key = `${hole}:${index}`;
      if (byHoleIndex.has(key)) continue;
      const chosenPath = webNames.has(f.name) ? `${webPrefix}/${f.name}` : `${prefix}/${f.name}`;
      byHoleIndex.set(key, { hole, index, path: chosenPath });
    }

    const parsed = [...byHoleIndex.values()].sort((a, b) => a.hole - b.hole || a.index - b.index);
    const photos: { hole: number; index: number; url: string }[] = [];
    if (parsed.length > 0) {
      const { data: signed, error: signError } = await admin.storage
        .from(BUCKET)
        .createSignedUrls(parsed.map((p) => p.path), SIGN_SECONDS);
      if (signError) throw new Error("sign: " + signError.message);
      for (const p of parsed) {
        const s = (signed ?? []).find((x) => x.path === p.path);
        if (s?.signedUrl) photos.push({ hole: p.hole, index: p.index, url: s.signedUrl });
      }
    }
    out.push({ ...(selected ? { course_id: course } : {}), id: round.id, started_at: round.started_at, finished_at: round.finished_at, data: round.data, photos });
  }
  if (!selected) return { rounds: out };

  // Keep the most accurate fix per variant. Ordered pages break ties in favor of newer readings.
  const pins = new Map<string, Pin>();
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await admin.from("pinfall_readings")
      .select("hole, target, variant, lat, lng, accuracy_m")
      .eq("course_id", course)
      .order("taken_at", { ascending: false })
      .order("id")
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error("readings: " + error.message);
    for (const pin of (data ?? []) as Pin[]) {
      if (!Number.isFinite(pin.lat) || !Number.isFinite(pin.lng) ||
          Math.abs(pin.lat) > 90 || Math.abs(pin.lng) > 180) continue;
      const key = [pin.hole, pin.target, pin.variant].join(":");
      const previous = pins.get(key);
      if (!previous || accuracy(pin) < accuracy(previous)) pins.set(key, pin);
    }
    if (!data || data.length < pageSize) break;
  }
  return { rounds: out, pins: [...pins.values()], course_id: course };
}

// Public and read-only: anyone may see the rounds and photos. Nothing here writes.
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const course = new URL(req.url).searchParams.get("course");
    if (course !== null && course !== COURSE_ID && course !== "brandywine") {
      return json({ error: "unknown course" }, 400);
    }
    return json(await buildFeed(admin, course));
  } catch (e) {
    console.error(String(e));
    return json({ error: "feed failed" }, 500);
  }
});
