import { NextResponse } from "next/server";
import { ENGAGE_BASE_URL, PLATFORM_BASE_URL, PLATFORM_HEALTH_PATH } from "@/lib/carvis/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Probe = "up" | "down" | "unknown";

async function probe(url: string | null): Promise<Probe> {
  if (!url) return "unknown";
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(3_500),
      headers: { accept: "application/json" },
    });
    return res.ok ? "up" : "down";
  } catch {
    return "down";
  }
}

/** GET /api/carvis/status — salud del motor CARVIS para el indicador del widget. */
export async function GET() {
  const [platform, engage] = await Promise.all([
    probe(`${PLATFORM_BASE_URL}${PLATFORM_HEALTH_PATH}`),
    probe(ENGAGE_BASE_URL ? `${ENGAGE_BASE_URL}/health` : null),
  ]);

  return NextResponse.json(
    { carvis: platform === "up", platform, engage },
    { headers: { "cache-control": "no-store" } },
  );
}
