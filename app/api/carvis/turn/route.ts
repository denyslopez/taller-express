import { NextRequest, NextResponse } from "next/server";
import { CARVIS_TURN_PATH, PLATFORM_BASE_URL, UPSTREAM_TIMEOUT_MS } from "@/lib/carvis/config";
import {
  buildServiceIntentText,
  changedCarvisFields,
  composeCarvisReply,
  mergeCarvisMemory,
  missingCarvisFields,
  parseCarvisTurn,
  patchFromUpstreamIntent,
  vehicleSummaryOf,
  type CarvisUpstreamIntent,
} from "@/lib/carvis/conversation";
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
 * Proxy server-side hacia el turno público de CARVIS en la plataforma. La plataforma analiza solo el
 * mensaje actual, así que aquí se acumula la memoria de la conversación entre turnos, se fusiona la
 * intención del turno y se redacta una respuesta natural. La firma HMAC de las solicitudes no se toca.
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

  const before = parsed.memory;
  const local = parseCarvisTurn(parsed.text, before);
  let memory = mergeCarvisMemory(before, local.patch);

  // La intención de la plataforma enriquece el turno (zona, servicio, vehículo y dirección).
  // Si la plataforma no responde, la conversación sigue con la extracción local.
  try {
    const upstream = await fetch(`${PLATFORM_BASE_URL}${CARVIS_TURN_PATH}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": "TallerExpress-Website-CARVIS/1.0",
      },
      body: JSON.stringify({ text: parsed.text }),
      cache: "no-store",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (upstream.ok) {
      const json = (await upstream.json()) as { data?: { intent?: CarvisUpstreamIntent } };
      memory = mergeCarvisMemory(memory, patchFromUpstreamIntent(json.data?.intent));
    } else {
      console.warn("[carvis/turn] Intención de plataforma no disponible", upstream.status);
    }
  } catch (error) {
    console.warn("[carvis/turn] Plataforma inalcanzable, sigo con memoria local:", error);
  }

  const missingFields = missingCarvisFields(memory);
  const ready = missingFields.length === 0;
  const capturedNow = changedCarvisFields(before, memory);
  const reply = composeCarvisReply({
    memory,
    missing: missingFields,
    capturedNow,
    meta: local.meta,
  });

  return NextResponse.json({
    data: {
      reply,
      transcript: parsed.text,
      source: "text",
      intent: {
        zoneCode: memory.zoneCode,
        catalogCode: memory.serviceCode,
        vehicleSummary: vehicleSummaryOf(memory),
        pickupAddress: memory.address,
        intentText: buildServiceIntentText(memory),
        missingFields,
      },
      state: {
        memory,
        missingFields,
        ready,
        capturedNow,
      },
    },
  });
}
