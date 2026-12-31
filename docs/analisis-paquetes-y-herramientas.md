# Paquetes Start, Plus y Pro, extras y herramientas

Estado: **propuesta sin aprobar**. Fecha: 2026-12-29. Es la base para analizar qué incluye cada paquete, qué se vende aparte y qué falta construir. No cambia código, base de datos ni precios.

Lo que hoy existe se describe en `src/lib/capabilities.ts` (registro de herramientas y planes) y en `src/lib/vertical-profile.ts` (giros). El registro solo bloquea hoy cuatro cosas: confirmaciones (Plus), historial, pacientes y campañas (Pro).

## Decisiones de partida

- La venta suelta es un **extra sobre un plan** (mínimo Start).
- Los negocios actuales **conservan lo que tienen** al desplegar.
- Al principio los extras y cambios de plan los **activa NewAigent a mano**.
- Las funciones se nombran de forma **general**. Solo llevan giro las que son de un giro específico.
- Importar chats anteriores de WhatsApp va en Start y queda pendiente.
- Esta ronda reparte funciones con los precios actuales. Los precios **subirán más adelante** (monto y fecha por definir).

## 1. Matriz por paquete

Convenciones:
- **Giros**: "Todos" = salud, veterinaria y mascotas, turismo y viajes, servicios, tienda y general. Las funciones de agenda aplican cuando el negocio tiene reservas encendidas. Los nombres se adaptan a cada giro (paciente, viajero, cliente).
- **(P)** = pendiente de construir. Se muestra como "Próximamente" y no se vende.
- Cada paquete incluye todo lo del anterior.

### Start

| Herramienta | Funciones | Giros |
|---|---|---|
| Agenda | Vistas Lista, Mes, Semana y Día; crear, editar, arrastrar, cancelar, eliminar y recuperar; atendida y no vino; notas de la cita | Todos |
| Agenda | Reserva en la web y "Mis citas", horario del negocio, duración por servicio, límite de citas activas, aviso al mover o cancelar | Todos |
| Agenda | Consulta en línea o presencial, política de menores, acompañante, servicios que atiende una persona | Todos |
| Bot de WhatsApp | Contesta dudas y precios, ofrece horas, agenda, reagenda y cancela; saludo automático; aviso de privacidad | Todos |
| Chats | Ver y contestar, apagar el bot por contacto, reacciones, respuestas citadas, sonido, no leídos, búsqueda | Todos |
| Chats | Mandar archivos al cliente desde la app (P); importar chats anteriores (P) | Todos |
| Ayuda humana | Aviso de que un chat necesita una persona, tomar y asignar, aviso al dueño si nadie responde | Todos |
| Protección del número | Ritmo de envío, horas de silencio, baja del cliente, pausa por riesgo | Todos |
| Negocio y sitio | Datos, horarios, ubicación, apariencia, carrusel, FAQ, reseñas, subdominio, enlaces cortos, páginas legales | Todos |
| Productos y servicios | Catálogo, precio fijo, "desde" o a valorar | Todos |
| Tienda en línea | Pedidos y pago (tarjeta, OXXO, PayPal) | Tienda y general |
| Mascotas | Datos de la mascota al reservar y en el historial | Veterinaria y mascotas |
| Newy AI | Copiloto del negocio; USD 15 de crédito al mes. Las consultas de ventas son de tienda y general | Todos |
| Dashboard | Resumen del día; el ingreso por pedidos que hoy se ve se mantiene | Todos (ingresos: tienda y general) |
| Equipo | 1 usuario, recuperación de contraseña, avisos al dueño | Todos |

### Plus (Start y además)

| Herramienta | Funciones | Giros |
|---|---|---|
| Recordatorios | Recordatorios de cita | Todos |
| Recordatorios | Confirmación de asistencia (SÍ), pestaña Confirmaciones, liberar la hora | Todos |
| Recordatorios | Mensajes personalizados (textos, saludo, momento de envío) | Todos |
| Agenda | Integración con Google Calendar u Outlook e importar citas de Google | Todos |
| Agenda | Colores de citas y pintar el calendario | Todos |
| Agenda | Espacios compartidos (varias citas a la misma hora) | Todos |
| Agenda | Lista de espera y reportes de asistencia (P) | Todos |
| Agenda | Grupos y cupos: varias personas por salida o clase (P) | Todos |
| WhatsApp | Pedir reseña de Google después de la visita (P) | Todos |
| Ventas | Ofertas en productos y servicios: precio especial con fechas (P). Extra movible, ver sección 3.1 | Todos |
| Ventas | Cupones (P) | Todos |
| Dashboard | Gráficas por periodo (en rama `feat/dashboard-por-vertical`) | Todos |
| Equipo y Newy AI | 2 usuarios, USD 25 de crédito al mes | Todos |

### Pro (Plus y además)

| Herramienta | Funciones | Giros |
|---|---|---|
| WhatsApp | Ver fotos, audios, videos y documentos; ocultar y restaurar archivos | Todos |
| WhatsApp | Anuncios y promociones a clientes (P) | Todos |
| WhatsApp | Seguimientos de citas y clientes, reactivación (P) | Todos |
| Historial | Visitas y notas de cada cliente | Todos |
| Campañas | Publicaciones con IA en Facebook e Instagram, calendario y métricas | Todos |
| Agenda | Anticipo o pago de la cita (P) | Todos |
| Perfiles de pacientes | Datos de salud que recoge el asistente (triage) | Salud |
| Hospedaje | Estancias de mascotas por noche con cupo (P) | Veterinaria y mascotas |
| Equipo y Newy AI | 3 usuarios, USD 50 de crédito al mes | Todos |

## 2. Extras que el cliente puede comprar

Los extras se venden en **packs**, más la multimedia suelta. Un cliente de Start o Plus puede comprar un pack sin cambiar de plan. Los precios están por definir; conviene fijar uno tentativo antes de construir la tienda.

| Extra | Funciones construidas | Pendientes (P) | Requiere | Giros |
|---|---|---|---|---|
| **Comunicación** | Recordatorios, confirmación de asistencia, mensajes personalizados | Reseñas por WhatsApp | WhatsApp | Todos |
| **Calendario** | Integración con Google u Outlook (Outlook apagado en la tienda), colores de citas, espacios compartidos | Lista de espera y reportes, grupos y cupos, agenda por profesional | Reservas | Todos |
| **Pacientes y clientes** | Historial; perfiles de pacientes | Hospedaje (veterinaria y mascotas) | Reservas | Todos (perfiles: salud) |
| **Marketing y reportes** | Campañas sociales; gráficas del dashboard (en rama) | Anuncios y promociones, seguimientos, ofertas (también suelta), cupones | Meta o WhatsApp según la función | Todos |
| **Cobros** (todo pendiente, no se vende aún) | Ninguna | Anticipos, facturación CFDI | Pasarela de pago | Todos |
| **Multimedia de WhatsApp** (suelta) | Ver y ocultar archivos | | WhatsApp | Todos |
| Usuario extra | Límite por plan construido | | | Todos |
| Recarga de crédito Newy AI | Ya se vende | | | Todos |

Un pack pendiente completo no se ofrece. Las funciones siguen en el paquete de la matriz; el pack solo es la forma de comprarlas desde un plan menor.

## 3. Huecos que no están en la matriz (propuesta)

| Función | Plan | Giros | Nota |
|---|---|---|---|
| Exportar clientes y citas, y pedir la baja con borrado de datos | Start | Todos | Va primero. Hoy se hace a mano. |
| Registrar lo cobrado por cita y ver cuánto se ganó | Start | Todos | Pide cambios de base de datos. Base para reportes y facturación. |
| Agenda por profesional: el cliente elige con quién | Plus (pack Calendario) | Todos | Hoy se logra en parte con un espacio por persona. |
| Facturación CFDI | Pro (pack Cobros) | Negocios en México | Necesita proveedor de timbrado. No se publica en la página de precios hasta tener fecha. |
| Contador y límite de conversaciones | Por definir | Todos | Aparece en la página de precios como promesa. |
| Precio cobrado por visita | Por definir | Todos | Ver "Registrar lo cobrado por cita". |
| Importar contactos | Por definir | Todos | |
| Importar citas de Outlook | Por definir | Todos | Hoy solo Google. |

### 3.1 Ofertas en productos y servicios (P)

El dueño pone un precio especial a un producto o servicio, con fecha de inicio y de fin. No es un cupón (un código que el cliente escribe) ni un anuncio (un mensaje que se envía a clientes): esos van aparte.

**Plan:** Plus. **Extra:** sí, dentro del pack "Marketing y reportes" y también suelta, desde Start. **Giros:** todos.

**Moverla entre planes:** es una función propia en el registro (`src/lib/capabilities.ts`, id `offers`), con su plan mínimo y su pack como datos. Cambiarla de plan o de pack es cambiar ese dato, sin tocar pantallas ni rutas, siempre que todas pregunten al registro y ninguna compare el nombre del plan. Necesita la fase 1 (`enforcedPlan`, `pack` y permisos en `tenant_grants`).

- Al bajarla de plan, más negocios la ven; no hay que migrar nada.
- Al subirla de plan, quien ya la usaba la conserva con un permiso `LEGACY`.
- Sin plan ni extra: las ofertas dejan de mostrarse y de cobrarse, se venden a precio normal y no se borran.

**Reglas**

- Solo para artículos con precio fijo o "desde". "A valorar" no lleva oferta.
- Un artículo que se pasa a una persona sin dar detalles no muestra oferta; en "Informar y pasar" sí.
- El precio de oferta es menor que el normal. Fuera de las fechas vuelve solo el precio normal.
- Las fechas son las del negocio (`Tenant.timeZone`).
- El servidor calcula el precio vigente en un solo lugar, y lo usan el sitio, el carrito, el cobro, el bot y Newy AI.
- El bot solo dice las ofertas que vienen en el catálogo, con su vigencia. No inventa descuentos ni negocia.
- Una cita o un pedido ya hecho conserva el precio con el que se hizo. Para las citas depende de "Registrar lo cobrado por cita" (sección 3).

**Qué pide construir:** cambio de base de datos (precio de oferta, inicio y fin), con SQL manual antes que el código; formulario de producto y servicio; etiqueta "Oferta" y precio anterior en el sitio; cobro; catálogo del bot y una línea en su prompt.

## 4. Revisión por giro

| Herramienta | Salud | Veterinaria y mascotas | Turismo y viajes | Servicios | Tienda y general |
|---|---|---|---|---|---|
| Agenda, recordatorios, confirmación | Sí | Sí | Sí | Sí | Solo con reservas encendidas |
| Tienda y pedidos | No | No | No | No | Sí |
| Historial | Pacientes | Mascotas y dueños | Viajeros | Clientes | Clientes, con reservas |
| Perfiles (triage) | Sí | Solo con triage encendido | Solo con triage encendido | Solo con triage encendido | Solo con triage encendido |
| Mascotas | No | Sí | No | No | No |
| Newy AI: datos de ventas | No | No | No | No | Sí |

WhatsApp, campañas, sitio, equipo y dashboard aplican a todos. El triage pide datos de salud (peso, talla, alergias): fuera de salud conviene ocultarlo y no venderlo.

### Faltantes por giro (no construidos, no se venden)

| Giros | Falta |
|---|---|
| Salud | Expediente con archivos, recordatorio de próxima consulta, integración con agendas externas |
| Veterinaria y mascotas | Recordatorio de vacunas y desparasitación, ficha de mascota editable |
| Turismo y viajes | Lista de viajeros |
| Servicios | Agenda separada por persona (ya en huecos), cotizaciones |
| Tienda y general | Avisos del pedido por WhatsApp, inventario completo, seguimiento de envíos |

## 5. Anuncios y seguimientos por WhatsApp (condiciones para construirlos)

- La conexión de WhatsApp no es la oficial. Mandar promociones en volumen puede hacer que bloqueen el número del negocio, y con él se cae también el bot de citas.
- Solo a clientes con permiso y con baja fácil (`src/lib/wa-consent.ts`, `wa-optout.ts`), con el ritmo y la cola que ya existen (`src/lib/wa-pacing.ts`, `src/lib/messaging/`).
- Los clientes importados sin permiso para promociones no se incluyen.

## 6. Qué cambia para un negocio Start nuevo

- **Sin recordatorios ni confirmación**: no sale ningún recordatorio y ninguna hora se libera sola.
- **Sin integración de calendario**: no ve ni respeta los eventos de Google u Outlook, sus consultas en línea no traen enlace automático y no importa citas.
- **Sin multimedia**: ve solo los archivos que su equipo mandó. Los del cliente no se descargan ni se guardan; el chat indica "Archivo recibido, ábrelo en tu teléfono". Los archivos recibidos antes de comprar el extra no aparecen.

Los negocios actuales conservan todo lo que ya tienen.

## 7. Tienda y activación (fase 3)

- La tienda muestra una tarjeta por herramienta. Cada una tiene su página, `/admin/apps/[herramienta]`, enlazable y usable en celular.
- Estados de cada función (con icono y palabra, nunca solo color): **Activa**, **Apagada** (el dueño la puede encender), **Falta configurar**, **No incluida** (con el plan o como extra) y **Próximamente**.
- Cada tienda muestra solo las funciones de su giro.
- Los ajustes no se duplican: la página abre la ventana o la pestaña que ya existe (por ejemplo, `CalendarCancelSettings`, las pestañas de `/admin/whatsapp`).
- El estado sale de un módulo puro nuevo (`src/lib/store-view.ts`) a partir del registro, permisos y ajustes. `GET /api/apps` lo devuelve y reemplaza la lista fija de `src/app/admin/apps/page.tsx`.
- Las herramientas bloqueadas siguen visibles en la tienda y fuera del menú. La tienda sigue siendo solo para ADMIN.
- "Solicitar" abre un chat de WhatsApp con ventas de NewAigent. No envía nada por sí solo.
- Se corrigen fallas visibles: textos en español y en inglés mezclados ("Historial de pacientes" con el panel en inglés), enlace de "Appointment colors" con poco contraste sobre colores de marca claros, y "Contact Newy team" que parece botón y no hace nada.

## 8. Fases de implementación

1. **Registro y permisos**: `src/lib/capabilities.ts` gana `parent`, `enforcedPlan`, `verticals` y `pack`. `isPlanIncluded` acepta un permiso vigente además del plan. Tabla `tenant_grants` con SQL manual (`up.sql` y `down.sql`), base de datos primero, con respaldo verificado y aprobación. Los negocios actuales reciben permisos `LEGACY`; el script corre primero en modo solo conteo. Pruebas: tabla plan × función, permiso vencido y cliente anterior.
2. **Candados en el servidor**: media (`src/lib/wa-media-ingest.ts`, `api/apps/whatsapp/media/[id]`), recordatorios y confirmación (`src/lib/reminder-run.ts`, `api/internal/bot/confirm`), calendario (`api/apps/oauth/*/start`, `api/admin/import`, `src/lib/calendar-sync.ts`), mensajes, colores y espacios. Un candado nunca borra conexiones, configuración ni datos. En las rutas del bot responde con el comportamiento básico, no con un error que detenga el flujo.
3. **Tienda nueva y activación**: página por herramienta, módulo `store-view`, división de `page.tsx` en componentes. Script de operador en `local-utils/` para dar o quitar permisos.
4. **Precios y registro**: alinear textos de la página de precios con la matriz en el mismo despliegue que los candados de la fase 2. Corregir el alta del plan Plus.

Fuera de este documento: cobro automático de extras con Stripe, subida de precios, importación de chats, construcción de lo marcado (P), contrato y costos por extra.

## 9. Preguntas abiertas

- La página de precios dice "Sin historial de conversaciones" en Start, pero todos ven el panel de chats. Decisión tomada: Start conserva el panel y se quita esa línea.
- El formulario de servicio pide "capacidad" y la guarda, pero la agenda no la usa.
- Precios de cada pack y de cada extra, incluida la oferta suelta.
- Ofertas: ¿se aplican por artículo o también a una categoría completa?
- Fecha de subida de precios de los paquetes.

## Verificación (cuando se implemente)

- `npx tsx --test tests/*.test.ts`, `npx tsc --noEmit`, `npm run build`.
- App local aislada con un negocio por plan, uno con extra y uno anterior: menú, tienda por giro, página bloqueada, respuesta 403 directa, media en el chat, recordatorio en Start. Modo oscuro, español e inglés.
- `node local-utils/minimal-ui/audit.js` y `theme-colors.js` antes y después.
