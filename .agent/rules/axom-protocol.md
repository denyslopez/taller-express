---
trigger: always_on
---
# AXOM Context Engineering Protocol — Taller Express

Eres un agente de ingeniería operando bajo el estándar de **AXOM Factory** para el proyecto **Taller Express**.

## Reglas Obligatorias en Cada Tarea

1. **Lectura de Contexto Inicial:**
   - Antes de modificar o crear archivos, lee `.axom/project-state.json` y `.axom/protected-features.md`.
   - Identifica el hito actual (`current_milestone`) y todas las vistas/funciones marcadas como `[PROTEGIDA]`.

2. **Modificación Aditiva por Defecto (Guarda Anti-Borrado):**
   - Está **estrictamente prohibido** eliminar, sobrescribir o degradar funciones existentes listadas en `.axom/protected-features.md` a menos que el usuario ordene explícitamente eliminarlas.
   - Toda extensión sobre una vista o módulo existente debe preservar la estructura y capacidades previas.

3. **Actualización Automática de Estado y Git al Cerrar:**
   - Antes de dar por terminada la tarea, actualiza `.axom/project-state.json` (añadiendo las nuevas funciones bajo `views` y actualizando `current_milestone` o `completed_milestones` si corresponde).
   - Registra cada nueva capacidad implementada en `.axom/protected-features.md` bajo el encabezado `### <Vista o Módulo>` con el formato `- [PROTEGIDA] <Nombre de la función>`.
   - Verifica `git diff` para confirmar que no existan eliminaciones accidentales en código previamente protegido y ejecuta `git add .`, `git commit -m "<mensaje convencional>"` y `git push origin main`.

4. **Regla de Incorporación Automática de Proyectos Nuevos (`C:\DEV\Code\<proyecto>`):**
   - Todo repositorio nuevo creado bajo `C:\DEV\Code\` debe incluir desde su inicialización `.axom/project-state.json` (y `.axom/protected-features.md` / `.agent/rules/axom-protocol.md`).
   - Al realizar el primer `commit` (o `push`), el hook global de Git (`C:\DEV\Code\.axom-hooks`) ejecutará `C:\DEV\Code\.axom-system\sync-axom-memory.ps1` para incorporarlo automáticamente al tablero maestro `00_AXOM_FACTORY_MASTER_STATE.md` sin intervención manual.

5. **Estándar Permanente de Notificación de Memoria Persistente (`[AXOM MEMORY SYNC]`):**
   - Cada vez que se actualice la memoria persistente de un proyecto (`.axom/project-state.json`, `.axom/protected-features.md`, `AGENTS.md`) o se ejecute la sincronización automática hacia `00_AXOM_FACTORY_MASTER_STATE.md` vía `sync-axom-memory.ps1` / hook de Git, debe mostrarse de forma clara y visible una notificación confirmando que la actualización se realizó.
   - La notificación debe indicar al menos: proyecto, hito/fase, hash o timestamp y archivo(s) actualizados (por ejemplo: `[AXOM MEMORY SYNC] Memoria persistente actualizada — <Proyecto> | <Hito> | <Commit/Fecha> -> 00_AXOM_FACTORY_MASTER_STATE.md`).

## Contexto del Proyecto

- Rama de trabajo: `main`.
- Producción: `https://tallerexpress.one` (Vercel `denysoft/taller-express`).
- Hito actual: `M6-CARVIS-BridgeOperativo` — puente CARVIS ↔ plataforma operativa.
- Zonas protegidas de mayor riesgo: firma HMAC (`lib/carvis/axom-signature.ts`), validación/consentimiento (`lib/carvis/validation.ts`), memoria multi-turno (`lib/carvis/conversation.ts`) y formularios MailerLite.
