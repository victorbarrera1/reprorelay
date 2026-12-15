# Entrega · ReproRelay 0.1.0

## Estado

MVP terminado y probado en Linux con Node 22. **No está publicado**: no hay repositorio en
GitHub, no se hizo `git push` ni `npm publish`. La publicación espera la autorización de
victorbarrera1.

ReproRelay pasa un test que falla de un agente a otro como una ficha segura (`case.json`).
La otra sesión la repite sin historial y recibe un veredicto: `reproduced`,
`different-failure`, `fixed`, `inconclusive` o `incompatible`.

## Comandos

```bash
npm ci
npm run build
npm test
npm run demo
npm run test:mcp
reprorelay capture --test cart-total --out case.json
reprorelay replay case.json
```

## Versiones usadas

Linux x86_64 · Node.js v22.23.5 · npm 10.9.9 · TypeScript 7.0.2 · Vitest 5.1.2 ·
@modelcontextprotocol/sdk 1.32.2 · zod 4.6.7 · Claude Code 2.1.347.

## Resultados (clon limpio de `release/0.1.0`, 2026-12-15)

| Comprobación | Resultado | Evidencia |
|---|---|---|
| `npm ci` | exit 0, 0 vulnerabilidades | `docs/evidence/install.txt` |
| `npm run typecheck` | exit 0 | `docs/evidence/typecheck.txt` |
| `npm test` | 9 archivos, **55 de 55 pruebas pasan** | `docs/evidence/test.txt`, `test-verbose.txt` |
| `npm run demo` | capture, reproducido y corregido: 3 de 3 PASS, 2,0 s | `docs/evidence/demo.txt` |
| `npm run test:mcp` | **7 de 7** comprobaciones MCP con el cliente oficial del SDK | `docs/evidence/mcp-smoke.txt` |

Las 55 pruebas: 35 unitarias (redacción, requisitos de versión, firma, ficha, configuración,
ficha Markdown) y 20 de integración (motor 12, CLI 7, MCP 1).

Criterios de aceptación cubiertos por pruebas de integración: otra sesión reproduce el fallo
sin historial; cambio de mensaje o de causa → `different-failure`; corrección → `fixed`;
prueba eliminada → `inconclusive`; Node o requisito incompatible → `incompatible` con la
razón; ficha con órdenes (`command`, `env`, …) → rechazada con código 3.

## Compatibilidad por cliente

| Cliente | Versión | Sistema | Detección | Llamada a herramienta | Estado |
|---|---|---|---|---|---|
| Claude Code | 2.1.347 | Linux | Sí: lee `.mcp.json` (queda en «Pending approval» hasta aprobarlo); con `claude mcp add -s local` muestra `√ Connected` | No probada | **Parcial** (detección y conexión verificadas, llamada pendiente). Evidencia: `docs/evidence/claude-code-detection.txt` |
| OpenAI Codex | — | — | No probada | No probada | **Pendiente** (no instalado) |
| Cursor | — | — | No probada | No probada | **Pendiente** (no instalado; formato sin contrastar con la documentación actual) |
| Google Antigravity | — | — | No probada | No probada | **Pendiente** (no instalado) |

El servidor MCP en sí está verificado con el cliente oficial del SDK (7 de 7).

## Limitaciones

- Solo Vitest en 0.1.0, una prueba por ficha.
- Si un refactor mueve el código que falla a otro archivo, el veredicto es `different-failure`.
- Solo se ejecutó en Linux con Node 22; macOS, Windows y Node 24 están en la CI pero la CI no ha
  corrido porque no hay push.
- La redacción de secretos se basa en patrones; conviene revisar la ficha antes de compartirla.

## Siguiente tarea

Probar una llamada real a `capture` y `replay` desde Claude Code, Codex, Cursor y Antigravity,
y guardar la evidencia en `docs/evidence/`.

## Para publicar en GitHub

- **Descripción corta:** Hand a failing test from one coding agent to another as a safe, replayable case. CLI + MCP server, local-first.
- **Topics:** `mcp`, `model-context-protocol`, `ai-agents`, `coding-agents`, `debugging`, `reproducible-builds`, `vitest`, `typescript`, `cli`, `developer-tools`
- **Licencia propuesta:** MIT.
- **Hoja de ruta:** `docs/roadmap.md`.

## Guion de demo (20 s)

En `docs/demo.md`: capturar en la terminal A, repetir en la B sin historial → `REPRODUCED`,
corregir `src/cart.ts`, repetir → `FIXED` con el archivo modificado en el informe del entorno.

## Primera tarea para colaboradores

Agregar un runner `node:test` junto a `src/runner/vitest.ts` (detalle en `CONTRIBUTING.md`).
