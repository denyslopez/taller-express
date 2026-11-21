"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CARVIS_CATALOG, CARVIS_ZONES } from "@/lib/carvis/catalog";

type ChatRole = "user" | "carvis";

interface ChatMessage {
  id: string;
  role: ChatRole;
  text: string;
}

interface TurnIntent {
  zoneCode: string | null;
  catalogCode: string | null;
  vehicleSummary: string | null;
  pickupAddress: string | null;
  intentText: string;
  missingFields: string[];
}

interface TurnResponse {
  data?: {
    reply?: string;
    transcript?: string;
    intent?: TurnIntent;
  };
  error?: string;
}

interface SubmitResult {
  referenceCode: string | null;
  requestId: string | null;
  state: string | null;
}

const APP_URL = "https://app.tallerexpress.one";
const PRIVACY_URL = "/privacidad";

const SUGGESTIONS = [
  { label: "Cambio de aceite", text: "Necesito un cambio de aceite para mi carro." },
  { label: "Revisar frenos", text: "Siento que los frenos rechinan, necesito una revisión." },
  { label: "Llantas", text: "Quiero revisar las llantas y hacer un alineado." },
  { label: "Diagnóstico", text: "Mi carro tiene una luz encendida y necesito un diagnóstico." },
];

const initialForm = {
  display_name: "",
  phone: "",
  email: "",
  plate_number: "",
  make: "",
  model: "",
  year: "",
  color: "",
  zone_code: "",
  catalog_code: "",
  pickup_address_reference: "",
  preferred_window_notes: "",
};

type FormState = typeof initialForm;

const ChatIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 12a7.5 7.5 0 0 1-7.5 7.5H8l-4 3v-5.2A7.5 7.5 0 0 1 12.5 4.5 7.5 7.5 0 0 1 20 12Z" />
    <path d="M9.5 12h.01M12.5 12h.01M15.5 12h.01" />
  </svg>
);

const SendIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m5 12 14-7-4 14-3-5-7-2Z" />
  </svg>
);

const CloseIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m4 12.5 5 5L20 6.5" />
  </svg>
);

const CarvisMark = () => (
  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-te-orange/40 bg-te-orange/10">
    <span className="absolute inset-0 rounded-full border border-te-orange/20 motion-safe:animate-ping motion-reduce:hidden" />
    <svg viewBox="0 0 24 24" aria-hidden="true" className="relative h-4 w-4 text-te-orange" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 13h2l2-5h10l2 5h2" />
      <path d="M5 13h14v4H5z" />
      <circle cx="8" cy="18" r="1.4" />
      <circle cx="16" cy="18" r="1.4" />
    </svg>
  </span>
);

export default function CarvisWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "carvis",
      text: "¡Qué onda! Soy CARVIS, tu agente automotriz. Contame qué le pasa a tu carro y te digo qué hacer, cuánto cuesta y cómo lo recogemos.",
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [intent, setIntent] = useState<TurnIntent | null>(null);
  const [panel, setPanel] = useState<"chat" | "form" | "done">("chat");
  const [form, setForm] = useState<FormState>(initialForm);
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>("");
  const [engineUp, setEngineUp] = useState<boolean | null>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelTitleId = useId();
  const descId = useId();

  useEffect(() => {
    if (!open) return;
    const node = listRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, open, panel]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!open || engineUp !== null) return;
    let cancelled = false;
    fetch("/api/carvis/status", { cache: "no-store" })
      .then((res) => res.json() as Promise<{ carvis?: boolean }>)
      .then((data) => {
        if (!cancelled) setEngineUp(Boolean(data.carvis));
      })
      .catch(() => {
        if (!cancelled) setEngineUp(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, engineUp]);

  useEffect(() => {
    if (open && panel === "chat") inputRef.current?.focus();
  }, [open, panel]);

  const sendMessage = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || sending) return;

      setError(null);
      setSending(true);
      setInput("");
      setMessages((current) => [...current, { id: `u-${Date.now()}`, role: "user", text }]);

      try {
        const res = await fetch("/api/carvis/turn", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text }),
        });
        const json = (await res.json()) as TurnResponse;

        if (!res.ok || !json.data?.reply) {
          setError(json.error ?? "No pude responder ahora mismo. Intentá de nuevo.");
          return;
        }

        setMessages((current) => [
          ...current,
          { id: `c-${Date.now()}`, role: "carvis", text: json.data?.reply ?? "" },
        ]);
        if (json.data.intent) setIntent(json.data.intent);
      } catch {
        setError("Se cayó la conexión. Revisá tu internet e intentá de nuevo.");
      } finally {
        setSending(false);
      }
    },
    [sending],
  );

  const openForm = useCallback(() => {
    setSubmitError(null);
    setResult(null);
    setPanel("form");
    setIdempotencyKey(
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `carvis-${Date.now()}`,
    );
    setForm((current) => ({
      ...current,
      catalog_code: intent?.catalogCode ?? current.catalog_code,
      zone_code: intent?.zoneCode ?? current.zone_code,
      pickup_address_reference: current.pickup_address_reference || (intent?.pickupAddress ?? ""),
    }));
  }, [intent]);

  const update = (field: keyof FormState) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
  };

  const submitRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    if (!consent) {
      setSubmitError("Necesitamos que aceptés el aviso de privacidad.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/carvis/requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customer: {
            display_name: form.display_name,
            phone: form.phone,
            email: form.email || null,
          },
          vehicle: {
            plate_number: form.plate_number,
            make: form.make,
            model: form.model,
            year: form.year ? Number(form.year) : null,
            color: form.color || null,
          },
          zone_code: form.zone_code,
          catalog_code: form.catalog_code,
          service_intent_text:
            intent?.intentText?.trim() ||
            `Solicitud creada desde el website para ${form.catalog_code}.`,
          pickup_address_reference: form.pickup_address_reference,
          preferred_window_notes: form.preferred_window_notes || null,
          consent: { accepted: true },
          idempotency_key: idempotencyKey,
        }),
      });

      const json = (await res.json()) as {
        ok?: boolean;
        requestId?: string | null;
        referenceCode?: string | null;
        state?: string | null;
        error?: string;
        issues?: { path: string; message: string }[];
      };

      if (!res.ok || !json.ok) {
        setSubmitError(json.issues?.[0]?.message ?? json.error ?? "No pudimos registrar la solicitud.");
        return;
      }

      setResult({
        referenceCode: json.referenceCode ?? null,
        requestId: json.requestId ?? null,
        state: json.state ?? null,
      });
      setPanel("done");
    } catch {
      setSubmitError("Se cayó la conexión. Intentá de nuevo en un momento.");
    } finally {
      setSubmitting(false);
    }
  };

  const closeAndReset = () => {
    setOpen(false);
    setPanel("chat");
    setSubmitError(null);
  };

  const fieldClass =
    "w-full rounded-[14px] border border-te-input-border bg-te-input-bg px-3.5 py-2.5 font-body text-[14px] text-te-text placeholder:text-te-muted/70 outline-none transition-colors duration-200 focus:border-te-orange/60 focus:bg-te-input-bg/80";

  return (
    <>
      <button
        type="button"
        onClick={() => (open ? closeAndReset() : setOpen(true))}
        aria-expanded={open}
        aria-controls="carvis-panel"
        aria-label={open ? "Cerrar CARVIS" : "Abrir CARVIS, tu agente automotriz"}
        className="group fixed bottom-5 right-5 z-[70] flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-te-orange to-te-orange-hover text-[#111111] shadow-[0_10px_30px_rgba(0,0,0,0.35)] transition-transform duration-300 hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-te-orange sm:bottom-6 sm:right-6 motion-reduce:transition-none"
      >
        {open ? <CloseIcon /> : <ChatIcon />}
        {!open && (
          <span className="absolute -top-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-te-bg bg-te-orange">
            <span className="h-1.5 w-1.5 rounded-full bg-[#111111]" />
          </span>
        )}
      </button>

      {open && (
        <section
          id="carvis-panel"
          role="dialog"
          aria-modal="false"
          aria-labelledby={panelTitleId}
          aria-describedby={descId}
          className="fixed bottom-24 left-4 right-4 z-[70] flex max-h-[min(640px,calc(100dvh-8rem))] flex-col overflow-hidden rounded-[24px] border border-te-glass-border bg-te-bg-alt/95 shadow-2xl backdrop-blur-2xl sm:left-auto sm:right-6 sm:w-[400px]"
        >
          <header className="flex items-center gap-3 border-b border-te-glass-border px-4 py-3.5">
            <CarvisMark />
            <div className="min-w-0 flex-1">
              <p id={panelTitleId} className="font-display text-[15px] font-semibold tracking-tight text-te-text">
                CARVIS<span className="text-te-orange">.</span>
              </p>
              <p className="flex items-center gap-1.5 font-body text-[11px] text-te-muted">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${engineUp === false ? "bg-red-400" : "bg-emerald-400"}`}
                  aria-hidden="true"
                />
                {engineUp === false ? "Reconectando…" : "Tu agente automotriz"}
              </p>
            </div>
            <button
              type="button"
              onClick={closeAndReset}
              aria-label="Cerrar CARVIS"
              className="flex h-9 w-9 items-center justify-center rounded-full text-te-muted transition-colors hover:bg-te-glass-bg hover:text-te-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-te-orange"
            >
              <CloseIcon />
            </button>
          </header>

          <p id={descId} className="sr-only">
            Chat con CARVIS para diagnosticar tu vehículo y registrar una solicitud de servicio con recogida y entrega.
          </p>

          {panel === "chat" && (
            <>
              <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={
                      message.role === "user"
                        ? "ml-auto max-w-[85%] rounded-[18px] rounded-tr-[6px] border border-te-orange/25 bg-te-orange/15 px-3.5 py-2.5 font-body text-[14px] leading-relaxed text-te-text"
                        : "max-w-[90%] rounded-[18px] rounded-tl-[6px] border border-te-glass-border bg-te-glass-bg px-3.5 py-2.5 font-body text-[14px] leading-relaxed text-te-text"
                    }
                  >
                    {message.text}
                  </div>
                ))}

                {sending && (
                  <div className="flex w-16 items-center justify-center gap-1 rounded-[18px] rounded-tl-[6px] border border-te-glass-border bg-te-glass-bg px-3.5 py-3">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-te-orange [animation-delay:-0.3s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-te-orange [animation-delay:-0.15s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-te-orange" />
                  </div>
                )}

                {error && <p className="font-body text-[12.5px] text-red-400">{error}</p>}

                {messages.length <= 1 && !sending && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {SUGGESTIONS.map((suggestion) => (
                      <button
                        key={suggestion.label}
                        type="button"
                        onClick={() => void sendMessage(suggestion.text)}
                        className="rounded-full border border-te-glass-border bg-te-glass-bg px-3 py-1.5 font-body text-[12px] text-te-muted transition-colors hover:border-te-orange/40 hover:text-te-text"
                      >
                        {suggestion.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {intent?.catalogCode && !sending && (
                <div className="border-t border-te-glass-border px-4 py-3">
                  <button
                    type="button"
                    onClick={openForm}
                    className="w-full rounded-full bg-gradient-to-r from-te-orange to-te-orange-hover px-4 py-2.5 font-body text-[13px] font-bold text-[#111111] shadow-md transition-transform hover:scale-[1.01] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-te-orange"
                  >
                    Preparar mi solicitud de recogida →
                  </button>
                </div>
              )}

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void sendMessage(input);
                }}
                className="flex items-center gap-2 border-t border-te-glass-border px-3 py-3"
              >
                <label htmlFor="carvis-input" className="sr-only">
                  Escribile a CARVIS
                </label>
                <input
                  ref={inputRef}
                  id="carvis-input"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  maxLength={1000}
                  autoComplete="off"
                  placeholder="Ej. mi carro hace un ruido al frenar…"
                  className="min-w-0 flex-1 rounded-full border border-te-input-border bg-te-input-bg px-4 py-2.5 font-body text-[14px] text-te-text placeholder:text-te-muted/70 outline-none transition-colors focus:border-te-orange/60"
                />
                <button
                  type="submit"
                  disabled={sending || input.trim().length === 0}
                  aria-label="Enviar mensaje"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-te-orange text-[#111111] transition-opacity disabled:opacity-40"
                >
                  <SendIcon />
                </button>
              </form>
            </>
          )}

          {panel === "form" && (
            <form onSubmit={submitRequest} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              <div className="flex items-center justify-between gap-3">
                <p className="font-display text-[14px] font-semibold text-te-text">Tu solicitud</p>
                <button
                  type="button"
                  onClick={() => setPanel("chat")}
                  className="font-body text-[12px] text-te-muted underline-offset-2 hover:text-te-text hover:underline"
                >
                  Volver al chat
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className="mb-1 block font-body text-[11px] uppercase tracking-wider text-te-muted">Nombre completo *</span>
                  <input required minLength={2} maxLength={120} value={form.display_name} onChange={update("display_name")} className={fieldClass} placeholder="Ana Martínez" />
                </label>

                <label className="block">
                  <span className="mb-1 block font-body text-[11px] uppercase tracking-wider text-te-muted">Teléfono *</span>
                  <input required type="tel" minLength={8} maxLength={30} value={form.phone} onChange={update("phone")} className={fieldClass} placeholder="7777 7777" autoComplete="tel" />
                </label>

                <label className="block">
                  <span className="mb-1 block font-body text-[11px] uppercase tracking-wider text-te-muted">Correo</span>
                  <input type="email" maxLength={200} value={form.email} onChange={update("email")} className={fieldClass} placeholder="ana@correo.com" autoComplete="email" />
                </label>

                <label className="block">
                  <span className="mb-1 block font-body text-[11px] uppercase tracking-wider text-te-muted">Placa *</span>
                  <input required minLength={2} maxLength={12} value={form.plate_number} onChange={update("plate_number")} className={`${fieldClass} uppercase`} placeholder="P123456" />
                </label>

                <label className="block">
                  <span className="mb-1 block font-body text-[11px] uppercase tracking-wider text-te-muted">Año</span>
                  <input inputMode="numeric" maxLength={4} value={form.year} onChange={update("year")} className={fieldClass} placeholder="2018" />
                </label>

                <label className="block">
                  <span className="mb-1 block font-body text-[11px] uppercase tracking-wider text-te-muted">Marca *</span>
                  <input required minLength={2} maxLength={60} value={form.make} onChange={update("make")} className={fieldClass} placeholder="Toyota" />
                </label>

                <label className="block">
                  <span className="mb-1 block font-body text-[11px] uppercase tracking-wider text-te-muted">Modelo *</span>
                  <input required minLength={1} maxLength={60} value={form.model} onChange={update("model")} className={fieldClass} placeholder="Corolla" />
                </label>

                <label className="block">
                  <span className="mb-1 block font-body text-[11px] uppercase tracking-wider text-te-muted">Color</span>
                  <input maxLength={40} value={form.color} onChange={update("color")} className={fieldClass} placeholder="Gris" />
                </label>

                <label className="block">
                  <span className="mb-1 block font-body text-[11px] uppercase tracking-wider text-te-muted">Servicio *</span>
                  <select required value={form.catalog_code} onChange={update("catalog_code")} className={fieldClass}>
                    <option value="">Elegí uno</option>
                    {CARVIS_CATALOG.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1 block font-body text-[11px] uppercase tracking-wider text-te-muted">Zona de recogida *</span>
                  <select required value={form.zone_code} onChange={update("zone_code")} className={fieldClass}>
                    <option value="">Elegí una zona</option>
                    {CARVIS_ZONES.map((zone) => (
                      <option key={zone.code} value={zone.code}>
                        {zone.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block sm:col-span-2">
                  <span className="mb-1 block font-body text-[11px] uppercase tracking-wider text-te-muted">Dirección de recogida *</span>
                  <textarea required minLength={3} maxLength={500} rows={2} value={form.pickup_address_reference} onChange={update("pickup_address_reference")} className={`${fieldClass} resize-none`} placeholder="Colonia Escalón, calle La Mascota 245, portón negro" />
                </label>

                <label className="block sm:col-span-2">
                  <span className="mb-1 block font-body text-[11px] uppercase tracking-wider text-te-muted">Horario preferido</span>
                  <input maxLength={500} value={form.preferred_window_notes} onChange={update("preferred_window_notes")} className={fieldClass} placeholder="Mañanas, de 8 a 11" />
                </label>
              </div>

              <label className="flex items-start gap-2.5 rounded-[14px] border border-te-glass-border bg-te-glass-bg p-3">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-te-orange"
                />
                <span className="font-body text-[12px] leading-relaxed text-te-muted">
                  Acepto el{" "}
                  <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer" className="text-te-orange underline underline-offset-2">
                    aviso de privacidad
                  </a>{" "}
                  y autorizo que Taller Express me contacte para coordinar el servicio.
                </span>
              </label>

              {submitError && <p className="font-body text-[12.5px] text-red-400">{submitError}</p>}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-full bg-gradient-to-r from-te-orange to-te-orange-hover px-4 py-3 font-body text-[14px] font-bold text-[#111111] shadow-md transition-opacity disabled:opacity-50"
              >
                {submitting ? "Enviando…" : "Confirmar solicitud"}
              </button>
              <p className="text-center font-body text-[11px] text-te-muted">
                Recogemos, reparamos y devolvemos. Sin sorpresas.
              </p>
            </form>
          )}

          {panel === "done" && (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-400/10 text-emerald-400">
                <CheckIcon />
              </span>
              <div className="space-y-1.5">
                <p className="font-display text-lg font-semibold text-te-text">Solicitud registrada</p>
                {result?.referenceCode ? (
                  <p className="font-body text-[13px] text-te-muted">
                    Tu código es{" "}
                    <span className="font-semibold tracking-wide text-te-orange">{result.referenceCode}</span>
                  </p>
                ) : (
                  <p className="font-body text-[13px] text-te-muted">Ya la recibimos y te vamos a contactar.</p>
                )}
                <p className="font-body text-[13px] leading-relaxed text-te-muted">
                  Te escribimos al teléfono que dejaste para confirmar la recogida.
                </p>
              </div>
              <div className="flex w-full flex-col gap-2 pt-2">
                <a
                  href={APP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full rounded-full bg-gradient-to-r from-te-orange to-te-orange-hover px-4 py-2.5 font-body text-[13px] font-bold text-[#111111]"
                >
                  Seguir en la app
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setPanel("chat");
                    setResult(null);
                    setConsent(false);
                    setForm(initialForm);
                  }}
                  className="w-full rounded-full border border-te-glass-border px-4 py-2.5 font-body text-[13px] text-te-muted hover:text-te-text"
                >
                  Hacer otra pregunta
                </button>
              </div>
            </div>
          )}

          <footer className="border-t border-te-glass-border px-4 py-2">
            <p className="text-center font-body text-[10.5px] text-te-muted/80">
              CARVIS · Taller Express. Información orientativa; un asesor confirma el diagnóstico.
            </p>
          </footer>
        </section>
      )}
    </>
  );
}
