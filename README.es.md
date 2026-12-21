# ReproRelay

**Pasa un test que falla de un agente de código a otro como una ficha segura y repetible.**

[English](README.md) · [Documentación](docs/) · [Formato de la ficha](docs/case-format.md) · [Seguridad](docs/security.md)

![demo de reprorelay en la terminal](docs/demo.gif)

Un agente (o una persona) encuentra un error y lo captura en `case.json`. Otro agente, en una
sesión nueva y sin historial de chat, repite la ficha y recibe un veredicto claro: el mismo
fallo, un fallo distinto, corregido, inconcluso o incompatible. La ficha solo trae datos y nunca
comandos: al repetirla, ReproRelay busca el id de la prueba en *tu* lista local de pruebas
permitidas y ejecuta solo esa prueba.

```bash
reprorelay capture --test cart-total --out case.json   # sesión A
reprorelay replay case.json                            # sesión B, sin historial
```

## Cómo se ve

Salida real de `npm run demo`, con un carrito de ejemplo cuyo total con descuento está mal:
60×1 + 20×2 con 10 % de descuento debería dar 90 y el código devuelve 94.

```text
── Terminal A · capture ──  $ reprorelay capture --test cart-total --out handoff/case.json --attempt Rounded each line before summing; total still 94
ReproRelay capture · cart-total
Test      test/cart.test.ts › cart > applies a 10% discount to the whole cart
Status    CAPTURED · Captured AssertionError: expected 94 to be 90 // Object.is equality
Signature 7466ea30afc227a4 · AssertionError at test/cart.test.ts
Attempts  1 recorded
Wrote     handoff/case.json and handoff/case.md

── Terminal B · replay (no chat history) ──  $ reprorelay replay handoff/case.json --expect reproduced
Verdict   REPRODUCED · Same failure reproduced.

── Terminal B · same case after the fix ──  $ reprorelay replay handoff/case.json --expect fixed
Verdict   FIXED · The test now passes.
Environment (reported separately from the verdict)
  files         src/cart.ts modified

Demo passed in 1.9s
```

La salida de la herramienta está en inglés. El registro completo está en
[`docs/evidence/demo.txt`](docs/evidence/demo.txt).

## Por qué ReproRelay

Las herramientas de traspaso entre agentes como projectmem, agent-handoff o mcp-agent-handoff
pasan *contexto*: notas, memoria y resúmenes. Las de paquetes de errores como FailTrace se
centran en reunir evidencia de ejecuciones intermitentes. ReproRelay hace algo más acotado:
convierte **un test que falla** en una ficha que la siguiente sesión puede volver a ejecutar y
juzgar, y no deja que la ficha decida qué se ejecuta.

| | ReproRelay |
|---|---|
| Qué viaja | Objetivo, id de la prueba, resultado esperado, firma normalizada del error, intentos descartados, revisión Git y huellas de dependencias y archivos |
| Qué se elimina | Rutas personales, secretos (tokens, llaves, credenciales en URL), códigos ANSI, fechas, UUID y duraciones |
| Qué se ejecuta al repetir | Solo la prueba cuyo id está en el `reprorelay.config.json` local de quien recibe, en un proceso nuevo |
| Qué devuelve | Un veredicto (`reproduced`, `different-failure`, `fixed`, `inconclusive`, `incompatible`) y, aparte, un informe del entorno |

## Instalación

Requisitos: Node.js 22.12 o superior y un proyecto que use Vitest (el único runner en 0.1.0).

El paquete **todavía no está publicado en npm**. Se instala desde un clon:

```bash
git clone https://github.com/victorbarrera1/reprorelay.git
cd reprorelay
npm ci
npm run build
npm install -g .        # deja `reprorelay` y `reprorelay-mcp` en el PATH
```

## Uso rápido

1. Agrega `reprorelay.config.json` al repositorio que se prueba. Es la **lista de confianza**
   (el formato está en el [README en inglés](README.md#quick-start) y en
   [`examples/cart/reprorelay.config.json`](examples/cart/reprorelay.config.json)).
2. Captura el fallo; se escriben `case.json` y la ficha Markdown `case.md`:

   ```bash
   reprorelay capture --test cart-total --out case.json \
     --attempt "Redondeé cada línea antes de sumar; el total sigue en 94"
   ```

3. En otra sesión, otro equipo u otro agente, repítelo:

   ```bash
   reprorelay replay case.json            # código 0 = reproducido
   reprorelay replay case.json --json     # JSON versionado (reprorelay.result/v1)
   ```

4. Para abrir un issue: `reprorelay card case.json --issue`.

Puedes probarlo con el ejemplo incluido: `npm run demo`.

## Códigos de salida

`0` éxito · `2` uso incorrecto · `3` ficha inválida o insegura · `4` error de configuración o id
no permitido · `5` la captura encontró una prueba que pasa · `10` corregido · `11` fallo
distinto · `12` inconcluso · `13` incompatible · `20` `--expect` no coincide · `1` error interno.
Referencia completa: [docs/cli.md](docs/cli.md).

## Uso desde tu agente (MCP)

`reprorelay mcp --root .` inicia un servidor MCP por stdio (los registros van a stderr) con dos
herramientas, `capture` y `replay`. Las configuraciones están en
[`examples/clients/`](examples/clients/):

| Cliente | Archivo en tu repo | Estado en 0.1.0 |
|---|---|---|
| Claude Code | `.mcp.json` | **Verificado en parte.** Claude Code 2.1.347 en Linux leyó el archivo y `claude mcp list` mostró el servidor como `√ Connected`. **No** se ha probado todavía una llamada a una herramienta desde una conversación de Claude Code. |
| OpenAI Codex | `.codex/config.toml` | **Pendiente.** Formato tomado de la documentación de Codex; no se ejecutó. |
| Cursor | `.cursor/mcp.json` | **Pendiente.** No se ejecutó ni se comparó con la documentación actual de Cursor. |
| Google Antigravity | `.agents/mcp_config.json` | **Pendiente.** Formato tomado de la documentación de Antigravity; no se ejecutó. |

El protocolo MCP sí se prueba con el cliente oficial del SDK: `npm run test:mcp`.

## Seguridad

- La ficha se valida con un esquema estricto (rechaza claves desconocidas) y un límite de 256 KB.
- Cualquier clave con forma de orden ejecutable (`command`, `script`, `env`, `args`, `hooks`,
  `setup`, …) hace la ficha **insegura** y se rechaza con código `3`.
- El archivo y el nombre de la prueba salen de la lista local, nunca de la ficha.
- Las pruebas corren con `shell: false`, entorno limpio y tiempo máximo.
- El servidor MCP solo lee y escribe dentro de `--root`.

Más en [docs/security.md](docs/security.md).

## Limitación

En 0.1.0 solo se admite **Vitest** y cada ficha captura una prueba. La firma usa el tipo de
error, el mensaje normalizado y el primer frame dentro del repositorio, así que si un
refactor mueve el código que falla a otro archivo, el resultado será `different-failure`
aunque el error sea el mismo.

## Desarrollo

```bash
npm ci && npm run build
npm test          # pruebas unitarias y de integración
npm run demo      # capturar → repetir → corregir → repetir
npm run test:mcp  # prueba de humo MCP con el cliente oficial
```

Ver [CONTRIBUTING.md](CONTRIBUTING.md) y la [hoja de ruta](docs/roadmap.md).

## Licencia

[MIT](LICENSE) © 2026 victorbarrera1
