# Plan: confirmación de citas, un solo modelo

Estado: implementado en `feat/appointment-confirmation-state`. `prisma/sql/40-confirmation-facts` probado en una base desechable; sin aplicar en producción. Sin probar con WhatsApp ni calendarios reales.

## Causa raíz

El sistema deduce la confirmación de datos que significan otra cosa:

| Dato | Lo que significa | Lo que hoy se deduce de él |
|---|---|---|
| `status = CONFIRMED` | Horario reservado | Etiqueta "Confirmada" y contadores |
| `reminderSentAt` | Salió un recordatorio | Que se pidió confirmar (un "sí" cuenta) |
| `createdAt` | Cuándo se creó la cita | Si se agendó tarde, también después de moverla |
| Ajustes actuales del negocio | Configuración de hoy | La hora límite que se le dijo antes al paciente |
| Clave `reminder:<cita>` | Un recordatorio por cita | Un recordatorio por horario |

## Fallos

1. **Crítico.** Cita reagendada con recordatorio ya enviado: `rescheduleResetState` borra `reminderSentAt`, el job reenvía con la misma clave `reminder:<id>`, `sendOutbound` responde `SENT` duplicado sin enviar (`messaging/service.ts:119`), se marca y se cobra, y al llegar la hora límite la cita se cancela sin que el paciente recibiera la petición.
2. Segunda cancelación de una misma cita (reabrir y volver a cancelar): la clave `cancel:<id>` impide el segundo aviso.
3. La petición puede salir después de su propia hora límite (envío tardío, tope de 3 por número y vuelta, reintentos) y luego se libera.
4. Cita movida a poco tiempo: la regla de "agendada tarde" usa `createdAt`.
5. Liberar y confirmar escriben sin revisar el estado actual (carrera).
6. Un "sí" u "ok" corto que responde a otra cosa confirma la cita pendiente.
7. Con varias citas esperando, un "sí" confirma solo la primera.
8. El bot y el aviso de cita movida dicen "confirmada" sin confirmación del paciente.
9. La tarjeta muestra "Confirmada" y no ofrece el botón Confirmar en citas del bot.

## Modelo

`status` no cambia. Se guardan hechos:

| Columna (nula) | Significado |
|---|---|
| `customerConfirmedAt` (existe) | El paciente o el equipo confirmó |
| `confirmationRequestedAt` | La petición salió de verdad |
| `confirmationDeadlineAt` | Hora límite que se le dijo. Nula: nunca se libera |
| `timeSetAt` | Cuándo recibió su horario actual |

Reagendar, restaurar y reabrir reinician las tres primeras según las reglas de hoy y ponen `timeSetAt`.

Una función pura, `confirmationState(cita)`, es la única fuente: `confirmed`, `waiting`, `not_asked`, `released`. La usan el job, `bot/confirm`, Confirmaciones, la tarjeta, los contadores, Newy AI y el color del calendario.

## Reglas

1. Solo se libera una cita con `confirmationDeadlineAt` vencida y sin confirmar, con escritura condicional (`updateMany` con esas condiciones).
2. Solo se fija hora límite si, desde el envío real, quedan al menos 15 minutos fuera de las horas de silencio (30 de ajuste menos 15 del intervalo del job; con 30 estrictos un envío puntual perdería la petición). Si no, sale un recordatorio sin petición.
3. Cambiar ajustes no altera una hora límite ya comunicada.
4. Claves de envío con el horario: `reminder:<id>:<inicio>`, `cancel:<id>:<inicio>`.
5. Confirmar solo sobre una cita activa (`updateMany` condicional).
6. El "sí" se intercepta solo si no hubo otro mensaje nuestro después de la petición; si lo hubo, decide el agente con su herramienta de confirmar.
7. "Pedir confirmación" (equipo): fija `confirmationRequestedAt` sin hora límite. No libera y no quita el recordatorio automático. Respeta permiso, baja y pausa de envíos.
8. Textos: "queda confirmada" solo con `customerConfirmedAt`.
9. **Varias citas esperando (decidido):** un "sí" confirma todas las que están `waiting` del mismo número. La respuesta lista cada una (fecha, hora, servicio y mascota si aplica) e invita a escribir cuál cancelar. No entran las que aún no tienen petición. Motivo: un horario ocupado de más cuesta menos que cancelar una cita que la persona creyó confirmada.

## Configuraciones

| Situación | Estado | ¿Se libera? |
|---|---|---|
| Recordatorios apagados | `not_asked` | No |
| Confirmación apagada | `not_asked` | No |
| Agendada o movida dentro de la ventana | `not_asked` | No |
| Sin teléfono, sin permiso (ENFORCE) o con baja | `not_asked` | No |
| Envío fallido o línea pausada | `not_asked` hasta que salga | No |
| Importada | `waiting` sin hora límite | No |
| Petición manual | `waiting` sin hora límite | No |
| Recordatorio con petición | `waiting` | Sí, a la hora comunicada |

## Pantalla (todas las verticales, sin la palabra "paciente")

`confirmed`: Confirmada. `waiting`: Esperando respuesta. `not_asked`: Agendada (con el motivo). Botones "Confirmar" y "Pedir confirmación" en citas activas, futuras y sin confirmar. Contadores y pestañas usan la misma función. Revisar el texto de la tarjeta de ajustes "count as confirmed".

## Cita creada en la tienda

El flujo es el mismo en todos los giros (`POST /api/appointments`, nace `PENDING`, `bookingChannel WEB`). Solo se reserva lo que tiene `requiresBooking` con el negocio con citas, también en tiendas. Cambian: mascota obligatoria (`VETERINARY`, `PET_CARE`), política de menores y modalidad.

| Escenario | Hoy | En el plan |
|---|---|---|
| La pantalla dice "En breve recibirás la confirmación" | No sale ningún mensaje al reservar; solo el recordatorio o el botón Confirmar del equipo | Ajustar el texto a lo que pasa de verdad |
| Botón "Confirmar de inmediato por WhatsApp" (escribe "¿Me podrían confirmar?") | Antes del recordatorio `bot/confirm` responde `handled: false`; nada confirma | La herramienta de confirmar (petición explícita, desde el número de la cita) confirma también una cita `not_asked`. Un "sí" suelto, no |
| `/mis-citas` | Muestra "Cita confirmada" en citas del bot sin confirmar | Usa `confirmationState` |
| `bot/my-appointments` | Entrega solo `status`; el bot puede decir "confirmada" | Entrega el estado de confirmación |
| Casilla de WhatsApp sin marcar | SHADOW: recibe la petición y puede liberarse. ENFORCE: no recibe nada y se queda pendiente | Sin cambio de regla; la tarjeta dice por qué no se le pidió |
| Teléfono mal escrito (no se verifica) | Otra persona recibe la petición y la cita se libera | Riesgo conocido; se mantiene la liberación salvo decisión contraria |
| Varias mascotas | El recordatorio no nombra a la mascota | La respuesta al "sí" lista cada cita con su mascota |
| Reservada dentro de la ventana | Sin petición, pendiente indefinida | `not_asked`, con botón Confirmar |

## Entregas

1. **Urgente, sin cambio de esquema:** claves de envío con el horario; no pedir confirmación con la hora límite vencida o a menos de 30 minutos; liberar y confirmar con escritura condicional.
2. **Esquema** (`prisma/sql/<cambio>/up.sql`, `down.sql`, respaldo verificado y aprobación; base antes que código). Las citas en curso (`reminderSentAt` sin las columnas nuevas) siguen aceptando el "sí" y no se liberan.
3. Función única, job y `bot/confirm`.
4. Panel: etiquetas, contadores, botones.
5. Texto del prompt (lo pega el dueño en n8n).
6. Color en Google y Outlook.

Cada entrega empieza con pruebas que reproducen su fallo.

## Decisiones pendientes

- El botón "Confirmar de inmediato por WhatsApp" de la tienda: recomendado que confirme la cita cuando se pide desde el número de la reserva.
- Teléfono mal escrito en la tienda: recomendado mantener la liberación automática.
- El texto "Agendada" para `not_asked`.
