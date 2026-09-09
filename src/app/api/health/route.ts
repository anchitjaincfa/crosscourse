import { CORPUS_VERSION, ENGINE_VERSION } from "@/contracts";

export const dynamic = "force-dynamic";

/** Deployment smoke target. Also reports whether writes are possible at all. */
export function GET() {
  const dbConfigured = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_KEY);
  return Response.json({
    ok: true,
    service: "crosscourse",
    engineVersion: ENGINE_VERSION,
    corpusVersion: CORPUS_VERSION,
    mode: dbConfigured ? "read-write" : "read-only-demo",
    checkedAt: new Date().toISOString(),
  });
}
