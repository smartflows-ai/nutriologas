# Cambio en n8n: modelo de Gemini 3.7 y 2.5 Flash a Gemini 3.8 Flash (2026-12-30)

Los agentes no escriben en n8n (regla del repo). El dueño pega cada cambio a mano, primero en **Stage** y después en producción.

## Por qué

- `google/gemini-3.7-flash` (bot de producción) vence en OpenRouter el **28 de enero de 2027** (issue #264).
- `google/gemini-2.5-flash` ya no aparece en el catálogo de OpenRouter. Lo usan el bot de Stage y el flujo de campañas sociales.

Al 2026-12-30, según el catálogo público de OpenRouter:

| Modelo | Entrada (USD por 1M tokens) | Salida (USD por 1M tokens) | Baja anunciada |
|---|---|---|---|
| `google/gemini-3.7-flash` (hoy en producción) | 0.75 | 3.75 | 2027-01-28 |
| `google/gemini-3.8-flash` (nuevo) | 0.825 | 4.125 | no publicada |

El modelo de respaldo, `openai/gpt-4o-mini`, no cambia en ningún flujo.

## Estado en n8n (lectura, 2026-12-30)

- Hecho (revisado 2026-12-30): bot de producción, campo `model` = `google/gemini-3.8-flash`, y el valor por defecto del reporte de tokens = `google/gemini-3.8-flash`. El respaldo sigue en `openai/gpt-4o-mini`.
- Hecho: campañas sociales, payload de OpenRouter y modelo del registro de tokens = `google/gemini-3.8-flash`.
- Decisión del dueño (2026-12-30): el bot de Stage se queda en `google/gemini-2.5-flash` por ahora. No afecta a producción.
- No se revisaron las ejecuciones de campañas después del cambio.

El orden previsto era Stage primero. El cambio de producción se hizo sin esa prueba.

## Qué cambia

| Flujo | Dónde | Hoy | Después |
|---|---|---|---|
| WhatsApp Bot (Chat), **producción** | nodo `OpenRouter Chat Model`, campo `model` | `google/gemini-3.7-flash` | `google/gemini-3.8-flash` |
| WhatsApp Bot (Chat), producción | nodo de código que reporta el consumo de tokens, valor por defecto | `google/gemini-2.5-flash` | `google/gemini-3.8-flash` |
| WhatsApp Bot (Chat) - Stage | nodo `OpenRouter Chat Model`, campo `model`, y el mismo valor por defecto del reporte | `google/gemini-2.5-flash` | `google/gemini-3.8-flash` |
| Social Campaign AI Agent (activo, publica en Facebook e Instagram) | nodo `Validate & Build Prompt` (código): modelo principal del payload de OpenRouter y su comentario | `google/gemini-2.5-flash` | `google/gemini-3.8-flash` |
| Social Campaign AI Agent | nodo `Merge Post Results` (código): modelo que se registra en el libro de tokens | `google/gemini-2.5-flash` | `google/gemini-3.8-flash` |

## Dónde están los pasos para pegar

Los pasos exactos (campo, valor antiguo, valor nuevo y cómo volver atrás) están fuera del repo, en la carpeta de entregas del dueño:

- `~/.n8n-backups/paste-2026-12-30-gemini-3-8/01-bot-produccion.md`
- `~/.n8n-backups/paste-2026-12-30-gemini-3-8/02-bot-stage.md`
- `~/.n8n-backups/paste-2026-12-30-gemini-3-8/03-campanas-sociales.md`

Esos archivos no contienen claves ni el contenido de los flujos. Las copias locales de los JSON en `n8n/workflows/` (ignoradas por git) ya tienen el cambio, por si se prefiere pegar desde ahí. Antes de pegar, guarda una copia del flujo vigente en n8n.

## Antes de pegar

1. Confirmar en el catálogo de OpenRouter que `google/gemini-3.8-flash` sigue listado.
2. Confirmar que el proveedor elegido cumple `data_collection: deny` (los datos de clientes no se usan para entrenar). Revisar la configuración del nodo de OpenRouter.
3. Campañas sociales: revisar las ejecuciones recientes (solo lectura). Si fallan, o si el respaldo `gpt-4o-mini` ha estado contestando, anotarlo antes del cambio.

## Orden

1. **Stage (bot).** Pegar el cambio del nodo `OpenRouter Chat Model` y del reporte de tokens. Probar con un chat de prueba del negocio de pruebas. Enviar mensajes reales a un cliente requiere aprobación del dueño. Revisar que el modelo usado sea `google/gemini-3.8-flash`, que la respuesta tenga el formato de WhatsApp y que no aparezcan nombres de herramientas ni de proveedores.
2. **Producción (bot).** Mismo cambio. Revisar la primera ejecución real en el registro, sin copiar texto de clientes.
3. **Campañas sociales.** Pegar los dos nodos de código. Probar con una campaña de prueba. Publicar en una página real requiere aprobación del dueño. Revisar que el registro del token diga `google/gemini-3.8-flash`.

## Volver atrás

Poner otra vez los valores antiguos en los mismos campos. `google/gemini-3.7-flash` sigue disponible hasta el 28 de enero de 2027. `google/gemini-2.5-flash` ya no está listado, así que volver atrás en las campañas o en Stage no funcionaría sin otro cambio.

## Pendiente después de pegar

- Actualizar `.claude/rules/newaigent/whatsapp-bot.md` (línea 30), que dice que el principal es 3.7, y su nota de precio: el precio de 0.375 / 1.875 es la variante `:batch`, no el normal.
- Actualizar `.claude/rules/newaigent/ai-credits-and-campaigns.md` (línea 43), `spec.md` (línea 635) y `docs/analisis-modelos-gratuitos.md` (línea 150), que dicen que el principal es `gemini-2.5-flash`.
- Cerrar el issue #264.
- Agregar tarifas de 3.8 en `src/lib/credits.ts`. Hoy solo existe para `gemini-2.5-flash`.
- Revisar `docs/DECISIONS-LEDGER.md` (línea 885), que todavía pide poner 2.5 Flash en `OPENROUTER_MODELS`.
- Revisar el respaldo `openai/gpt-4o-mini` del bot, que no aparece en ningún documento.
- Quitar las claves escritas en texto plano de los nodos de n8n y pasarlas a credenciales (ya estaba pendiente su rotación).
