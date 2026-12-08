# Plan: artículos que atiende una persona (derivación por servicio o producto)

## Contexto

Clientes del giro salud piden que, cuando alguien pregunte por ciertos servicios o productos, el bot lo pase con un
asistente en vez de resolverlo solo. Ya existe "Necesitan ayuda" (motivos en `src/lib/help-reasons.ts`) y los
productos físicos ya se derivan (`kind: "PRODUCTO"`), pero el negocio no puede decidir artículo por artículo.

## Análisis por giro

La necesidad no es exclusiva de salud. Es una propiedad del artículo, no del giro: todos arrancan en automático.

| Giro | Ejemplos que pedirían una persona |
|---|---|
| Salud | Cirugías, fertilidad, estudios sensibles, tratamientos que requieren criterio |
| Veterinaria / cuidado de mascotas | Cirugías, eutanasia, hospitalización, razas o casos especiales |
| Turismo / viajes | Viajes a la medida, grupos, luna de miel, trámites de visa |
| Servicios | Cotizaciones a medida, legales, eventos |
| Tienda / general | Mayoreo, personalizados, artículos regulados (los físicos ya se derivan) |

## Decisiones tomadas

- Cada artículo elige: **Automático** (hoy), **Informar y pasar** o **Pasar sin dar detalles**.
- Aplica a bot y web.
- Se marca por artículo.
- Todos los planes.
- La cita la crea el asistente. Botón "Agendar cita" en la cabecera del chat, con el mismo formulario de Citas.
- Reagendar una cita ya creada lo sigue haciendo el bot.
- El panel no se restringe: el dueño y el asistente agendan cualquier servicio.

## Diseño

### Datos (`prisma/sql/37-product-bot-handling`, `up.sql` y `down.sql`)
- `products.botHandling`: enum `AUTO | INFO_THEN_STAFF | STAFF_ONLY`, default `AUTO`.
- `whatsapp_chats.helpProductId`: texto nulo (qué artículo pidió; sirve para la banda y para llenar la cita).
- Campo aparte de `requiresBooking`: si se apagara ese, el panel respondería `not_bookable`
  (`src/lib/panel-appointments-core.ts`) y el asistente no podría agendar.

### Regla única: `src/lib/item-handoff.ts` (pura, con pruebas)
- `needsStaff(item)`, qué datos ve el bot según el modo, y `matchStaffItem(text, items)`: coincidencia única por
  nombre completo, sin acentos ni mayúsculas. Si hay duda, no adivina. Reutiliza la normalización de
  `src/lib/service-ref.ts`.

### API del bot
- `bot/context`: agrega `handling` y `kind: "ATENCION_PERSONAL"` por artículo, con `bookable: false`. En
  `STAFF_ONLY` no envía precio ni descripción (garantía del servidor, no del prompt). Agrega
  `itemHandoff: { productId, reply } | null` cuando el texto del cliente nombra un artículo marcado.
- `bot/availability` y `bot/book`: responden `needs_staff` y **el servidor levanta la ayuda**
  (`raiseHelpForContact`, mismo patrón que `booking_limit`). Cubre al modelo si ignora el prompt.
- `bot/help`: acepta el motivo `item_inquiry` con `productId`; si el artículo no está marcado, no pausa.
- `bot/reschedule` y `bot/cancel`: sin cambios.

### Necesitan ayuda
- Nuevo motivo `item_inquiry` en `src/lib/help-reasons.ts` (media, pausa el bot).
- Texto en `help-notice.ts` y en `es.ts`, `en.ts`, `types.ts`. La banda muestra el nombre del artículo.
- La respuesta al cliente es una plantilla en el idioma del negocio, con el nombre del rol (`staffTitle`).

### Web
- `storeAction` e `isPurchasable` (`src/lib/price-display.ts`): un artículo marcado no va al carrito ni se agenda;
  muestra "Preguntar por WhatsApp" (`whatsappAskUrl`). En `STAFF_ONLY` se oculta el precio.
- `POST /api/appointments`, `appointments/availability`, `appointments/services`, `api/checkout`, `api/orders`:
  rechazan con `needs_staff`.
- `resolveAssessmentTarget`: un artículo marcado no puede ser el servicio de valoración.

### Panel
- Formulario de `/admin/productos`: selector `select.input` "Quién lo atiende".
  pantalla, sin diálogo nativo). La lista muestra `StatusBadge` en los artículos marcados.
- Chat: botón "Agendar cita" (`CalendarPlus`, `btn-secondary`) en la cabecera de `/admin/whatsapp`, visible si el
  negocio tiene citas. Abre `AppointmentFormPanel` sobre el chat; `FormTarget` gana
  `prefill?: { phone, name, productId }`. "Nueva cita" en Citas se queda igual.
- Registro en `src/lib/capabilities.ts` como subfunción de WhatsApp (todos los giros, START).

### n8n (los pega el dueño a mano; el agente no escribe en n8n)
Documento `n8n/docs/cambios-n8n-<fecha>.md`, con respaldo previo del workflow fuera del repo:
1. Nodo IF después de las guardas (último mensaje y bot encendido): si `itemHandoff`, llamar `bot/help` con
   `item_inquiry` y `productId`, enviar `reply` y terminar (sin gastar créditos del modelo).
2. Prompt: lista "ATENCIÓN PERSONAL" y la regla de llamar `request_human_help` cuando pregunten por ellos de otra forma.
3. Descripción de `request_human_help`: agregar `item_inquiry` y `productId`.

No he leído el JSON del workflow; los nombres de los nodos se confirman al preparar ese documento.

## Orden de entrega
1. Datos y regla pura (pruebas primero). La base de datos va **antes** que el código, con respaldo verificado, prueba
   en un PostgreSQL desechable y tu aprobación.
2. APIs del bot, motivo de ayuda y web.
3. Panel: formulario y botón en el chat.
4. n8n. Antes de pegarlo ya es seguro: el workflow actual ve esos artículos como "sin cita" y el servidor rechaza
   agendarlos.

Fuera de alcance (fase 2): sinónimos o palabras clave por artículo, aplicar el marcado a una categoría, reglas por categoría, y que
el asistente autorice al bot a agendar.

Rama nueva desde `main` actualizado.

## Verificación
- Pruebas: `item-handoff`, context (no hay precio en `STAFF_ONLY`), rechazo en las rutas de agendar, motivo de ayuda,
  `storeAction`, valoración y prellenado del formulario. `npx tsx --test tests/*.test.ts`, `npx tsc --noEmit`,
  `npm run build`.
- UI: `local-utils/minimal-ui` (audit y colores), modo oscuro, nombre largo, giro sin citas, negocio sin WhatsApp.
- `/ecc:code-review` y `/ecc:security-scan` (toca tenant y rutas internas).
- Prueba real con un número tuyo en un negocio de prueba; cualquier mensaje real se pide antes.

## Supuestos a corregir si no son así
- En la web, "Informar y pasar" muestra precio y descripción, pero no deja comprar ni agendar.
- La coincidencia por nombre puede no ver sinónimos; de eso se encarga el prompt.
