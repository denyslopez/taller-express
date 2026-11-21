import { NextRequest, NextResponse } from "next/server";
import { CARVIS_TURN_PATH, PLATFORM_BASE_URL, UPSTREAM_TIMEOUT_MS } from "@/lib/carvis/config";
import { clientIp, rateLimit } from "@/lib/carvis/rate-limit";
import { validateTurnInput } from "@/lib/carvis/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_TURNS = 20;
const TURN_WINDOW_MS = 60 * 1000;

/**
 * POST /api/carvis/turn
 *
 * Proxy server-side hacia el turno público de CARVIS en la plataforma. Evita CORS, oculta la
 * topología interna y aplica un límite por IP antes de tocar el LLM.
 */
export async function POST(req: NextRequest) {
  if (!rateLimit("carvis-turn", clientIp(req.headers), MAX_TURNS, TURN_WINDOW_MS)) {
    return NextResponse.json({ error: "Un ratito. Demasiados mensajes seguidos." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  const parsed = validateTurnInput(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.message }, { status: 400 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${PLATFORM_BASE_URL}${CARVIS_TURN_PATH}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": "TallerExpress-Website-CARVIS/1.0",
      },
      body: JSON.stringify({
        text: parsed.text,
        ...(parsed.zoneCode ? { zone_code: parsed.zoneCode } : {}),
        ...(parsed.catalogCode ? { catalog_code: parsed.catalogCode } : {}),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (error) {
    console.error("[carvis/turn] Plataforma inalcanzable:", error);
    return NextResponse.json(
      { error: "No pude responder ahora mismo. Intentá de nuevo en un momento." },
      { status: 502 },
    );
  }

  const raw = await upstream.text();
  if (!upstream.ok) {
    console.error("[carvis/turn] Respuesta de plataforma", upstream.status, raw.slice(0, 200));
    return NextResponse.json(
      {
        error:
          upstream.status === 429
            ? "Un ratito. Demasiados mensajes seguidos."
            : "No pude responder ahora mismo. Intentá de nuevo en un momento.",
      },
      { status: upstream.status === 429 ? 429 : 502 },
    );
  }

  try {
    return NextResponse.json(JSON.parse(raw));
  } catch {
    return NextResponse.json({ error: "Respuesta inesperada del asistente." }, { status: 502 });
  }
}
