# Despliegue: el bot contesta una sola vez (rama `fix/bot-un-solo-turno`)

> Runbook para llevar este cambio a producción. No despliega nada por sí mismo.
> Ningún paso se ejecuta sin aprobación humana explícita (CLAUDE.md, "Human gate").
> No pegar URLs, claves, teléfonos ni contenido de mensajes en este documento.

## 1. Qué cambia

- El bot responde **una vez** cuando el cliente escribe en varios mensajes. Un candado por chat evita que dos ejecuciones contesten a la vez. Reglas puras en `src/lib/bot-turn.ts`; E/S en `src/lib/bot-turn-data.ts`.
- `POST /api/internal/bot/pending` con `turns: true` decide: `answer`, `wait` o `skip`. Sin `turns: true` responde como hoy.
- `whatsapp/sync` suelta el candado cuando se guarda la respuesta del bot (clave `bot-`, no `bot-media-`).
- Una reacción 👍 / ✅ / 👌 / ❤️ del cliente sobre **nuestro** mensaje de confirmación confirma la cita (`src/lib/reaction-confirm.ts`). No manda respuesta y el bot no corre.
- El texto "sí" de confirmación ya no se confunde con emojis que no son un sí (`src/lib/confirmation-words.ts`).

## 2. Qué NO cambia hasta el paso 6 (n8n)

- Mientras el flujo de n8n no envíe `turns: true`, el servidor responde como antes. El único código que corre siempre es el de soltar el candado en `whatsapp/sync`, y ese fallo sólo se registra (no rompe el guardado del mensaje).
- La reacción de confirmación sí cambia en cuanto se despliega el código: es parte de `whatsapp/sync`, no del flujo de n8n.
- Ningún cambio de variables de entorno.

## 3. Riesgos conocidos

| Riesgo | Efecto | Qué hacer |
|---|---|---|
| Código desplegado antes que la tabla `bot_reply_turns` | Cada respuesta del bot registra un error al soltar el candado (sólo en log); el flujo sigue igual | Aplicar la migración 47 **antes** del despliegue (paso 4) |
| Fusionar el PR a `main` | Según `schema-changes.md`, la fusión despliega por CI/CD | No fusionar hasta cumplir pasos 1 a 4 |
| El flujo de n8n se pega a medias | Una ejecución puede esperar sin fin o contestar dos veces | Pegar el paso 6 completo, siguiendo `n8n/docs/cambios-n8n-2026-12-29-un-solo-turno.md` |
| Espera de 8 s antes de contestar | Respuesta típica de 21 s (antes 17 s) | Revisar a la semana con los conteos de la simulación |

## 4. Base de datos: migración 47 (primero)

Archivos: `prisma/sql/47-bot-reply-turn/up.sql` y `down.sql`. Crea la tabla `bot_reply_turns` (FK a `whatsapp_chats` con borrado en cascada, índices por `chatId` y `tenantId`, RLS activado).

1. **Aprobación del dueño** para aplicar SQL a producción. *Estado: dada el 2026-12-29 y aplicado ese mismo día.*
2. **Respaldo verificado** con `pg_dump` en formato custom, de la misma versión mayor de PostgreSQL. Guardarlo **fuera del repo**, con permisos sólo del dueño (contiene datos personales). *Estado: hecho el 2026-12-29 (`pg_dump` 18.6 sobre el servidor PostgreSQL 17.6), fuera del repo, en la carpeta de respaldos del dueño; su índice se leyó y tenía las tablas esperadas.*
3. **Prueba en base desechable** de la misma versión mayor: `up.sql` y luego `down.sql`, y comparar con el esquema. *Estado: `up.sql` aplicado en la base local de QA (copia del repo); `down.sql` no verificado todavía.*
4. Justo antes de aplicar, otro respaldo.
5. Aplicar, en una transacción y parando al primer error:

   ```bash
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/sql/47-bot-reply-turn/up.sql
   ```

   `$DATABASE_URL` es una variable del entorno de quien aplica; no escribirla en archivos ni en el chat.
6. Verificar: la tabla existe, la FK apunta a `whatsapp_chats` con `ON DELETE CASCADE`, el índice único por `chatId` existe, RLS está activado, y las tablas existentes no cambiaron de filas. *Estado 2026-12-29: aplicado sin errores; tabla presente, RLS activo (`relrowsecurity = true`), FK a `whatsapp_chats` con borrado en cascada, 0 filas en la tabla nueva, `whatsapp_chats` con 82 filas (no medido antes del cambio).*
7. Verificar que el esquema coincide: `prisma migrate diff` contra la base de producción debe salir vacío (sólo lectura). *Pendiente: no se ha corrido todavía.*

**No usar `npm run db:push` contra producción** (borraría `whatsapp_bot_memory`).

## 5. Código

1. Revisión del PR y CI en verde (tests, `tsc`, `npm run build`).
2. Confirmar que el paso 4 está hecho.
3. Fusionar a `main` (eso despliega) **o** desplegar con `vercel --prod`. Cualquiera de los dos requiere aprobación humana.
4. Verificar en producción, en los logs de la función `whatsapp/sync`:
   - No aparece `[whatsapp/sync] turn release failed`.
   - Las reacciones de confirmación se registran sin errores (`[whatsapp/sync] reaction confirmation failed` no aparece).

## 6. n8n (el dueño lo pega a mano)

Instrucciones en `n8n/docs/cambios-n8n-2026-12-29-un-solo-turno.md`. Orden:

1. Respaldo del flujo actual (exportación fuera del repo).
2. Pegar en **Stage** y probar con números de prueba.
3. Pegar en **producción** sólo después de Stage correcto.

Los agentes no escriben en n8n (CLAUDE.md).

## 7. Después del despliegue

- Conteos de solo lectura durante una semana: respuestas repetidas por chat, tiempo de respuesta (p50 y p90), ejecuciones en error o `crashed`, y `turn: "wait"` seguidos (que indicarían un candado atorado).
- Si hay respuestas repetidas o esperas sin fin: quitar `turns: true` del flujo de n8n (vuelve al comportamiento anterior sin tocar el código).

## 8. Reversa

| Qué revertir | Cómo | Efecto |
|---|---|---|
| Flujo de n8n | Pegar el respaldo de la versión anterior | Vuelve al comportamiento de antes |
| Código | Promover el despliegue anterior en Vercel, o revertir el commit de fusión | La tabla queda sin uso y no estorba |
| Base de datos | `down.sql` **sólo** después de retirar el código que la usa | Borra los candados y los ids contestados (no hay otros datos) |

## 9. Pendientes que NO van en este despliegue

- Pie de foto o documento (`Strip File Data`, paso de n8n).
- Confirmar varios mensajes con un "sí" en `bot/confirm`.
- Pruebas de cableado de `bot/pending` con `turns` y de `whatsapp/sync` con el candado.
- Prueba con WhatsApp real: requiere aprobación y números de prueba. Las pruebas de este cambio usan el WhatsApp falso del ambiente QA.
