# Protected Features — Taller Express

Regla: toda modificación sobre una vista o módulo existente es **aditiva por defecto**.
No se elimina, sobrescribe ni degrada ninguna función o bloque ya implementado sin orden explícita del usuario.

Repositorio: `denyslopez/taller-express` — rama `main` — producción `https://tallerexpress.one`.

## Inventario por Vista / Módulo

### Layout y navegación
- [PROTEGIDA] `app/layout.tsx`: metadata global (title template, Open Graph, Twitter, verificación Google), fuentes Geist/Inter, Nav, Footer, ClientEffects, Analytics y montaje global de `<CarvisWidget />`.
- [PROTEGIDA] `components/layout/Nav.tsx` y `components/layout/Footer.tsx`: wordmark, enlaces a /blog y /guia, redes sociales y WhatsApp.
- [PROTEGIDA] `components/layout/ClientEffects.tsx`: animaciones GSAP con cleanup y respeto a `prefers-reduced-motion`.
- [PROTEGIDA] `components/ui/Analytics.tsx`: GA4 solo en producción con `NEXT_PUBLIC_GA_ID`.
- [PROTEGIDA] `components/ui/ThemeToggle.tsx`: conmutador de tema claro/oscuro.

### Homepage
- [PROTEGIDA] `app/page.tsx`: composición Hero → CategoryMarquee → ArticlesGrid → Pillars → LeadMagnet → Intriga con ISR de 1 hora.
- [PROTEGIDA] `components/sections/Hero.tsx`: copy de marca, `EmailCapture` y `PDFPlaceholder`.
- [PROTEGIDA] `components/sections/CategoryMarquee.tsx`: marquee en loop con pausa en hover.
- [PROTEGIDA] `components/sections/ArticlesGrid.tsx`: últimos 3 artículos desde `getLatestArticles(3)`.
- [PROTEGIDA] `components/sections/Pillars.tsx`: tres pilares editoriales con iconografía SVG propia.
- [PROTEGIDA] `components/sections/LeadMagnet.tsx` y `components/pdf-placeholder/PDFPlaceholder.tsx`: captura de lead magnet y mockup SVG A4.
- [PROTEGIDA] `components/sections/Intriga.tsx`: bloque navy con grano atmosférico y captura variante dark.
- [PROTEGIDA] `components/cards/ArticleCard.tsx` y `components/ui/SectionTitle.tsx`: tarjetas y títulos con animaciones de scroll.

### Blog y contenido
- [PROTEGIDA] `lib/mdx.ts` y `lib/articles.ts`: contrato de lectura MDX, validación de frontmatter y orden por fecha.
- [PROTEGIDA] `app/blog/page.tsx`: listado con `CategoryFilter`, paginación de 9 y `revalidate = 3600`.
- [PROTEGIDA] `app/blog/[slug]/page.tsx`: plantilla de artículo con TOC, tablas responsivas, `RelatedArticles`, `ShareWidget`, metadata dinámica, `generateStaticParams` y `notFound()`.
- [PROTEGIDA] `components/ui/CategoryFilter.tsx`, `components/ui/TableOfContents.tsx`, `components/ui/ShareWidget.tsx`, `components/sections/RelatedArticles.tsx` y `components/sections/BlogListClient.tsx`.
- [PROTEGIDA] `content/blog/*.mdx`: los cuatro artículos publicados (aceite, costo de aceite, frenos, llantas) y sus assets en `public/images/blog/`.

### Captación de leads (MailerLite)
- [PROTEGIDA] `app/api/subscribe/route.ts`: alta en el grupo waitlist de MailerLite (`MAILERLITE_WAITLIST_GROUP_ID`).
- [PROTEGIDA] `app/api/lead-magnet/route.ts`: alta en el grupo lead magnet (`MAILERLITE_LEADMAGNET_GROUP_ID`) con `last_name`.
- [PROTEGIDA] `hooks/useMailerLite.ts`: estados idle/loading/success/error y mensajes inline.
- [PROTEGIDA] `components/ui/EmailCapture.tsx`: validación client-side, accesibilidad (`name`, `id`, `autoComplete`) y variantes light/dark.
- [PROTEGIDA] `app/guia/page.tsx`: página permanente del lead magnet.

### CARVIS — asistente conversacional
- [PROTEGIDA] `components/carvis/CarvisWidget.tsx`: widget flotante, historial de chat, tarjeta de solicitud, consentimiento y persistencia `carvis.memory.v1`.
- [PROTEGIDA] `components/carvis/RichText.tsx`: render de respuestas sin HTML inseguro.
- [PROTEGIDA] `lib/carvis/conversation.ts`: memoria acumulada entre turnos; un dato capturado nunca se borra con `null`; solo se sobrescribe con un valor nuevo; el botón de confirmación se habilita solo con datos obligatorios completos.
- [PROTEGIDA] `lib/carvis/validation.ts`: validación server-side del payload de solicitud, consentimiento (`PRIVACY_POLICY_VERSION = 2026-11`, canal `CARVIS_WEB`), normalización de teléfono y validación de `Idempotency-Key`.
- [PROTEGIDA] `lib/carvis/axom-signature.ts`: contrato HMAC-SHA256 (`timestamp.METHOD.pathWithQuery.sha256(body)`) y headers `x-axom-timestamp`, `x-axom-signature`, `x-tenant-id`, `idempotency-key`. Debe coincidir con `packages/engage-core/src/crypto/axom-signature.ts`.
- [PROTEGIDA] `lib/carvis/catalog.ts`: zonas y catálogo del piloto que deben existir en la plataforma operativa.
- [PROTEGIDA] `lib/carvis/config.ts`: `TALLER_EXPRESS_BASE_URL`, `TALLER_EXPRESS_TENANT_ID`, `TALLER_EXPRESS_HMAC_SECRET`, `NEXT_PUBLIC_AXOM_ENGAGE_URL` y rutas upstream.
- [PROTEGIDA] `lib/carvis/rate-limit.ts`: límite de turnos y envíos por IP.

### Rutas API
- [PROTEGIDA] `app/api/carvis/turn/route.ts`: POST firmado al turno público de CARVIS, fusión de memoria, respuesta natural y 429 por abuso.
- [PROTEGIDA] `app/api/carvis/requests/route.ts`: POST autenticado HMAC al Agent Tool Gateway (`/api/v1/agent/tools/service-requests`) con `Idempotency-Key` y manejo de replay.
- [PROTEGIDA] `app/api/carvis/status/route.ts`: health de plataforma operativa y AXOM Engage para el indicador del widget.
- [PROTEGIDA] Contrato de entorno documentado en `.env.example` (MailerLite, GA4, CARVIS/plataforma).

### SEO y despliegue
- [PROTEGIDA] `app/sitemap.ts` y `app/robots.ts`: rutas indexables y sitemap absoluto a `https://tallerexpress.one`.
- [PROTEGIDA] Open Graph/Twitter cards por home, blog y artículo; verificación de Google Search Console.
- [PROTEGIDA] Despliegue Vercel del proyecto `denysoft/taller-express` en `https://tallerexpress.one` con variables en Production.

### Privacidad
- [PROTEGIDA] `app/privacidad/page.tsx`: aviso público alineado al canal operativo de servicio (PR #1).

### Pruebas
- [PROTEGIDA] `tests/carvis-conversation.test.ts` y script `npm run test:carvis`.

## Reglas de no regresión
- No cambiar códigos de catálogo/zonas sin coordinar con la plataforma operativa.
- No alterar la cadena canónica HMAC ni los nombres de headers.
- No eliminar campos obligatorios de la solicitud ni el consentimiento.
- No romper la persistencia de memoria CARVIS ni el borrado explícito por parte del usuario.
- No sustituir MailerLite por otro proveedor sin orden explícita.
- No cambiar URLs públicas (`/`, `/blog`, `/blog/[slug]`, `/guia`, `/privacidad`) en la fase actual.
