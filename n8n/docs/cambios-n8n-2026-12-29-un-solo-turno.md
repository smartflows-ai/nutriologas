# Cambios en n8n: un solo turno de respuesta (2026-12-29)

Para pegar a mano en el flujo, primero en **Stage**. Los agentes no escriben en n8n (regla del repo). Solo aplica
cuando la base tiene la tabla `bot_reply_turns` (`prisma/sql/47-bot-reply-turn`) y el código está desplegado.
Sin estos cambios el flujo sigue igual: el servidor responde como antes si no llega `turns: true`.

El flujo completo ya preparado (producción de 2026-12-24 más los pasos 1 y 2 de este documento) está en el equipo del dueño, en `n8n/workflows/` (fuera de git). Incluye el cambio de escalación de `Bot Agent` y los nodos `Turn Is Wait` y `Turn Is Skip`. Probarlo en Stage antes de producción.

## 1. Pedir el turno con `turns: true`

Nodo `Get Pending Messages`: añadir al cuerpo JSON los campos `turns` y `waits`.

- `turns`: `true` (fijo).
- `waits`: número de esperas de esta ejecución. La primera vez, `0`; en cada vuelta, `+1` (ver paso 2).

El resto del cuerpo (`instance`, `customerPhone`, `remoteJid`, `remoteJidAlt`, `keyId`) no cambia y sigue saliendo
del nodo `Extract Message`, nunca del modelo.

## 2. Esperar lo que indique el servidor

La respuesta trae `turn`:

| `turn` | Qué hacer |
|---|---|
| `answer` | Seguir igual: el campo `text` trae todo lo pendiente, `isLatest` es `true`. |
| `wait` | Esperar `waitSeconds` segundos y volver a `Get Pending Messages` con `waits` + 1. |
| `skip` | Terminar la ejecución sin responder. Otra ejecución contestará. |

Reemplazar el nodo `Wait Batch` (4 s fijos) por una espera con valor de `waitSeconds` de la respuesta anterior, y
un tope de 60 vueltas (`MAX_WAITS` en `src/lib/bot-turn.ts`). Mientras otra respuesta está en curso, la espera es de
2 s (`LOCK_POLL_SECONDS`), no hasta que caduque el candado. Al llegar al tope la ejecución termina sin responder y
el aviso de "sin respuesta" avisa a una persona.

Conexiones: `Get Pending Messages` → `IF turn = wait` → `Wait` → de vuelta a `Get Pending Messages`.
`IF turn = skip` → fin. `IF turn = answer` → `Guard: Latest Message` (sin cambios).

## 3. Confirmación con el sí

No cambia nada en n8n: `Check Confirmation` sigue igual. El servidor reconoce el 👍 y los demás textos de confirmación
(`src/lib/confirmation-words.ts`).

## Pendiente (no incluido aquí)

- Pie de foto: el nodo `Strip File Data` debe conservar el texto del pie (`caption`) del archivo, nunca el archivo.
  Sin esto, la pregunta escrita en el pie de una foto o un documento no llega al panel.
- Reacción del cliente que confirma una cita: ya implementada en `whatsapp/sync` (`src/lib/reaction-confirm.ts`). No requiere cambio en n8n.

## Cómo probar en Stage

1. Un mensaje: una respuesta, a los ~8 s.
2. Tres mensajes seguidos en 5 s: una respuesta con los tres.
3. Dos mensajes con 10 s entre ellos: dos respuestas (cada uno ya está cubierto por una respuesta previa).
4. Un mensaje mientras el bot contesta: una respuesta más, sin repetir la anterior.
5. Un mensaje con emoji 👍 como respuesta a "¿Confirmas tu cita?": la cita queda confirmada.
