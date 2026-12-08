<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

<!-- BEGIN:axom-memory -->
# AXOM Factory — Taller Express

Este repositorio opera bajo el estándar **AXOM Factory**. Protocolo completo: `.agent/rules/axom-protocol.md`.

## Reglas No Negociables

1. **Contexto primero:** antes de tocar código, lee `.axom/project-state.json` y `.axom/protected-features.md`. Identifica `current_milestone` y todo lo marcado `[PROTEGIDA]`.
2. **Aditivo por defecto:** prohibido eliminar, sobrescribir o degradar funciones protegidas sin orden explícita del usuario. Toda extensión preserva la estructura y capacidades previas.
3. **Cierre de tarea:** actualiza `.axom/project-state.json` y `.axom/protected-features.md`, revisa `git diff` para detectar eliminaciones accidentales y ejecuta `git add`, `git commit` y `git push origin main`.
4. **Incorporación automática:** todo repositorio nuevo bajo `C:\DEV\Code\` debe nacer con `.axom/` y `.agent/rules/axom-protocol.md`; el hook global `C:\DEV\Code\.axom-hooks` sincroniza el tablero maestro.

## Estándar Permanente de Notificación de Memoria Persistente

Cada vez que se actualice la memoria persistente (`.axom/project-state.json`, `.axom/protected-features.md`, `AGENTS.md`) o se ejecute `sync-axom-memory.ps1` / el hook de Git, se debe mostrar de forma clara y visible:

`[AXOM MEMORY SYNC] Memoria persistente actualizada — <Proyecto> | <Hito> | <Commit/Fecha> -> 00_AXOM_FACTORY_MASTER_STATE.md`

La notificación debe indicar proyecto, hito/fase y hash o timestamp de la sincronización.

## Contexto Actual

- Hito: `M6-CARVIS-BridgeOperativo` (CARVIS ↔ plataforma operativa).
- Producción: `https://tallerexpress.one`.
- No regresión crítica: firma HMAC, validación/consentimiento, memoria multi-turno y captación MailerLite.
<!-- END:axom-memory -->
