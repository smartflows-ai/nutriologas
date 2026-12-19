# Plan: todos los mensajes al paciente son personalizables

Estado: **propuesta, sin código**. Esperando confirmación. Rama nueva desde `main` cuando se confirme (después de que `fix/record-sent-messages-in-chat` entre a `main`, porque los mensajes nuevos se guardan en el chat con ese arreglo).

## Contexto

La tarjeta "Mensajes al cliente" (`/admin/whatsapp`, pestaña Configuración) deja escribir 4 textos. El resto de los mensajes que la app manda al paciente sale siempre con el texto predeterminado, sin que el negocio pueda cambiarlo. Si un negocio pide su propia redacción, hoy no hay cómo.

## Qué recibe hoy el paciente

| Mensaje | Dónde se arma | Personalizable hoy |
|---|---|---|
| Recordatorio | `reminder-run.ts` | Sí (`reminderTemplate`) |
| Petición de confirmar con hora límite | `reminder-run.ts` | Sí (`confirmationTemplate`) |
| Cita liberada por falta de confirmación | `reminder-actions.ts` (`releaseVisit`) | Sí (`cancellationTemplate`) |
| Saludo del asistente | `bot/context` | Sí (`greetingTemplate`) |
| "Pedir confirmación" (botón) y petición suave de citas importadas | `reminder-actions.ts`, `reminder-run.ts` | **No** |
| Cita confirmada (botón Confirmar y pestaña Confirmaciones) | `ownerConfirmationText` | **No** |
| Respuesta del bot al "Sí" (una y varias citas) | `bot/confirm` | **No** |
| Cita movida | `notifyMovedFromPanel` | **No** |
| Cita cancelada por el negocio o por el paciente | `cancel-notice.ts` | **No** |
| Al marcar "Atendida" | nada | **No existe** |

## Hallazgo (se corrige primero, sin esquema)

"Pedir confirmación" arma el mensaje con el recordatorio **predeterminado** (`texts.reminderTemplate`) aunque el negocio tenga el suyo. Rompe la regla del proyecto: el texto del negocio siempre gana. Se corrige usando el `reminderTemplate` del negocio.

## Decisiones tomadas

- **Pestaña propia: "Mensajes personalizados"** (en inglés "Custom messages"), a un lado de "Configuración IA" (revisión). Los mensajes dejan de vivir dentro de Configuración. Mismo comportamiento de siempre: placeholder con el predeterminado, botones de etiquetas, revisión en rojo, sugerencia de arreglo y guardado en la misma ruta.
- Un texto vacío usa el predeterminado en el idioma del negocio. Un texto escrito se manda tal cual, sin mezclar nada del predeterminado.
- Mensaje de agradecimiento al marcar "Atendida": un solo texto que agradece e invita a volver a agendar. Sin modos.
- Casilla de encendido del agradecimiento en la misma tarjeta, **apagada por defecto**.
- Los avisos nuevos se guardan en el historial del chat.

## Textos nuevos (5)

| Texto | Se usa en | Etiquetas |
|---|---|---|
| Aviso de cancelación por falta de confirmación (la frase "si no la confirmas antes de las [Hora límite], se cancelará…" sacada de la petición) | Solo cuando se dice una hora límite: el recordatorio con confirmación | Las comunes y `[Hora límite]` (obligatoria) |
| Cita confirmada | Botón Confirmar; pestaña Confirmaciones; respuesta del bot al "Sí" (una cita) | Las comunes, sin `[Hora límite]` |
| Cita movida | Cambio de horario desde el panel | Las comunes |
| Cita cancelada (por el negocio o el paciente) | Cancelar desde el panel o "Mis citas" | Las comunes, sin `[Ubicación]` (como la de liberación) |
| Agradecimiento al terminar | Al marcar "Atendida" | Las comunes y `[Enlace para agendar]` |

- Etiqueta nueva `[Mascota]`: válida en todos los textos; vacía fuera de veterinaria y mascotas, cerrando el hueco como ya hace el resto.
- Etiqueta nueva `[Enlace para agendar]`: solo en el agradecimiento; los demás textos la rechazan, como hoy rechazan `[Enlace de privacidad]`. Se construye con `tenantPublicUrl(tenant, "/agendar")`.
- **La petición de confirmar y su aviso de cancelación se separan** (comentario de la revisión). Hoy `confirmationTemplate` junta dos cosas: la petición ("¿Confirmas tu cita? Responde SI") y la advertencia ("si no la confirmas antes de las [Hora límite], se cancelará"). Separadas, la petición es **un solo texto** (`confirmationTemplate`) que sirven el recordatorio, el botón "Pedir confirmación" y las citas importadas, y el aviso de cancelación se agrega solo cuando hay hora límite. Así no hace falta un texto nuevo de "petición sin hora límite".
- **"Cita confirmada" no se une con la petición**: una pide al paciente que confirme y la otra le avisa que ya quedó confirmada, se mandan en momentos distintos. Lo que sí se une es lo que ya estaba en el plan: un solo texto de "cita confirmada" para el botón Confirmar, la pestaña Confirmaciones y la respuesta del bot al "Sí".
- No se reutiliza `cancellationTemplate` para cancelar desde el panel: dice "por falta de confirmación" (ticket #161).

### Compatibilidad con lo que los negocios ya escribieron

- Un `confirmationTemplate` guardado que ya trae `[Hora límite]` es un mensaje completo (petición y aviso juntos). Se sigue mandando tal cual en el recordatorio y no se le agrega el aviso: sería repetirlo. El botón y las citas importadas usan entonces la petición predeterminada; nunca se recorta el texto del negocio (regla de no leer su formato).
- Un `confirmationTemplate` nuevo, sin `[Hora límite]`, es solo la petición. El recordatorio le agrega el aviso de cancelación (el del negocio o el predeterminado) cuando hay hora límite.
- La regla de seguridad se mueve, no se pierde: cuando la cita puede liberarse sola, el mensaje que sale dice la hora límite. Si el aviso lo escribe el negocio, debe llevar `[Hora límite]`; el guardado lo exige. La petición solo debe seguir pidiendo una respuesta que confirme (SI, YES…).
- Lo que ve el paciente con los textos predeterminados no cambia.
- La lista de varias citas confirmadas (`confirmedManyIntro` y pie) sigue como texto fijo: es una lista armada, no una frase.

## Agradecimiento al marcar "Atendida"

- Se manda al pasar una cita de `PENDING` o `CONFIRMED` a `COMPLETED`. "No vino" no manda nada.
- **Una vez por cita**: llave de envío por cita (`thanks:<id>`). Reabrir y volver a marcar no manda otro.
- **Solo si se marca dentro de 24 horas** del fin de la cita. Si no, no sale: evita un "gracias" viejo al marcar de golpe lo de la semana pasada o lo importado.
- **No sale si el paciente ya tiene una cita futura activa** (ya agendó).
- Mismas reglas de envío que los demás avisos: consentimiento de la cita, baja del paciente, horas de silencio (de noche sale en la mañana, sin `urgent`), límite por número.
- Predeterminado neutro para todos los giros: "Gracias por venir a *[Nombre del negocio]*. Si quieres volver a agendar, entra a [Enlace para agendar] o responde a este mensaje." Dice "volver a agendar", no "siguiente sesión".
- Cuando el paciente responde, el bot lo atiende como una cita nueva.

## Datos

`prisma/sql/42-customer-texts/` con `up.sql` y `down.sql`, aditivo:
- 5 columnas de texto nulas en `tenants` (una por texto nuevo).
- 1 columna `completionMessageEnabled` booleana, `DEFAULT false`.

Nulo significa el predeterminado de hoy: todo negocio sigue igual al aplicarlo. Probar en una base desechable (up, down, up), respaldo verificado, aprobación, **base primero, código después**. Nombre del número `42`: el orden no lo fija el número.

## Código

- `src/lib/reminder-template-rules.ts`: los tipos nuevos y sus etiquetas permitidas.
- `src/lib/reminder-messages.ts`: etiqueta `[Mascota]`; `[Enlace para agendar]`.
- `PATCH /api/tenants/reminders`: acepta y valida los 5 textos y la casilla (solo esos campos).
- Una función por mensaje que elige "texto del negocio o predeterminado" (`usableTemplate`), usada por: `ownerConfirmationText`, `bot/confirm`, `notifyMovedFromPanel`, `cancel-notice.ts`, `requestConfirmation` y `reminder-run` (petición, con o sin aviso de cancelación según haya hora límite o el texto guardado ya la traiga).
- `validateConfirmationTemplate` (hoy exige la hora límite en la petición): la exigencia pasa al aviso de cancelación; la petición sigue exigiendo la instrucción de responder con una palabra que confirme.
- Agradecimiento: función pura con la decisión (ventana, cita futura, una vez) y envío con la entrada de `PATCH /api/appointments/[id]` al marcar `COMPLETED`.
- `page.tsx`: botón y `activeTab === "messages"` (ver "Dónde vive"); se quita `ReminderMessagesCard` de Configuración IA.
- `ReminderMessagesCard.tsx`: pasa a ser la línea del tiempo (nivel 1) y abre un panel lateral de edición (nivel 2), según "Pantalla: simple para quien no quiere tocar nada". Los componentes nuevos (línea del tiempo, burbuja, panel de edición, vista previa) van en `src/components/admin/whatsapp/messages/`; el archivo actual ya tiene 431 líneas y no debe crecer. La lógica de la vista previa (datos de muestra, armado de piezas) es una función pura con pruebas.
- Textos de pantalla en `es.ts`, `en.ts` y `types.ts`; sin emojis; colores del tema.

## Dónde vive: una pestaña propia

Hoy `/admin/whatsapp` tiene tres pestañas (`chats`, `confirmations`, `settings`; "Conversaciones", "Confirmaciones", "Configuración IA") y la tarjeta "Mensajes al cliente" está al fondo de Configuración IA, debajo de la tarjeta de riesgo y la de recordatorios. Con 9 mensajes ahí quedaría enterrada.

- **Cuarta pestaña "Mensajes personalizados"**, junto a "Configuración IA", con su icono de `lucide-react` y `aria-label` si se encoge en pantalla angosta. Identificador nuevo `messages`.
- **Se mueve la tarjeta**: `ReminderMessagesCard` sale de Configuración IA y pasa a la pestaña nueva. Configuración IA conserva lo que es de configuración: conexión, ayuda del equipo, estado de envíos y la tarjeta de horarios de recordatorios y confirmación.
- **Se enlazan entre sí** para que nadie se pierda: la tarjeta de horarios dice "El texto de estos mensajes se edita en Mensajes personalizados" con un enlace que cambia de pestaña; y si los recordatorios están apagados, la pestaña nueva atenúa esos mensajes con un enlace de vuelta a Configuración IA.
- **Permiso**: el mismo de hoy. Guardar un texto exige `whatsapp.settings` (lo valida la ruta); la pestaña sigue visible como lo está Configuración IA.
- **`page.tsx` ya tiene 991 líneas** (el límite de las reglas es 800), así que no puede crecer: el contenido de la pestaña es un componente aparte (`src/components/admin/whatsapp/messages/MessagesTab.tsx`) y la página solo agrega el botón de la pestaña y un `activeTab === "messages"`.
- Textos de la pestaña en `es.ts`, `en.ts` y `types.ts` (`tabMessages`), sin emojis.
- Quien conoce el nombre viejo ("Mensajes al cliente") lo encuentra como título de la pestaña nueva: "Mensajes al cliente" es el encabezado de su página.

## Pantalla: simple para quien no quiere tocar nada, completa para quien sí

Idea: **dos niveles**. Lo que ve todo el mundo al abrir la tarjeta es corto y se entiende de un vistazo. La personalización existe, pero aparece solo cuando alguien la pide, un texto a la vez.

### Nivel 1: lo que se ve al abrir (sin editar nada)

- **Una línea de estado arriba**: "Tus mensajes están listos: todos usan el texto predeterminado" o "3 de 9 mensajes personalizados". Quien no quiere cambiar nada, aquí termina.
- **La línea del tiempo del paciente**: los mensajes en el orden en que el paciente los recibe, cada uno como una burbuja de WhatsApp de muestra con su título y "Se manda cuando…":
  - *Antes de la cita*: recordatorio con su petición de confirmar y su aviso de cancelación (una sola burbuja armada, con las tres piezas marcadas).
  - *Cuando se confirma*: cita confirmada.
  - *Si algo cambia*: cita movida, cita cancelada, liberada por falta de confirmación.
  - *Después de la cita*: agradecimiento.
  - *Primer contacto*: saludo del asistente.
- Cada burbuja tiene una marca "Personalizado" cuando lo es y un **lápiz** para editarla. Nada más.
- **Una sola decisión de comportamiento visible**: la casilla del agradecimiento, en su burbuja, con una frase clara: "Se envía una vez, al marcar la cita como atendida dentro de las 24 horas siguientes". Apagada por defecto.
- Los datos de muestra son ejemplos (el nombre del negocio, un servicio y una fecha de muestra) y la burbuja lo dice, para no confundirlos con un envío real.

### Nivel 2: personalizar un mensaje (al tocar el lápiz)

- Se abre **un panel lateral** (pantalla completa en el teléfono) con **un solo texto**: no hay que recorrer nueve campos.
- Contenido: el título y "Se usa en:" (por ejemplo "Botón Confirmar · pestaña Confirmaciones · respuesta del bot al Sí"), el campo con el texto predeterminado como guía, los **botones de etiquetas con nombre en español** (sin llaves), la **vista previa en burbuja** que cambia al escribir, y "Restaurar texto predeterminado".
- Solo se ofrecen las etiquetas que valen en ese texto.
- Errores donde se escribe: frase afectada en rojo, arreglo de un clic (ya existe). Si el texto no se puede guardar, el botón dice por qué.
- **Guardar y Cancelar dentro del panel**; guarda solo ese texto (la ruta ya acepta campos sueltos). Al guardar vuelve a la línea del tiempo y la burbuja ya muestra el cambio. Sin diálogos nativos.
- El panel lleva `style={{ fontFamily: "var(--font-family-base), system-ui, sans-serif" }}` (va fuera del contenedor), `aria-label` en los botones de solo icono, cierre con Escape y el foco vuelve al lápiz.

### Casos que no deben confundir

- Un negocio con el texto antiguo que ya trae la hora límite: la burbuja armada lo muestra completo y el panel avisa "Tu texto ya incluye el aviso de cancelación; se manda completo".
- Un texto vacío o de solo espacios cuenta como predeterminado.
- Un negocio sin citas, sin WhatsApp conectado o sin mascotas no ve lo que no le aplica (sin `[Mascota]`, sin mensajes de citas si no reserva).
- Recordatorios apagados: las burbujas de recordatorio se ven atenuadas con la nota "Los recordatorios están apagados".

Esquema:

```
Mensajes al cliente              Todos usan el texto predeterminado
------------------------------------------------------------------
Antes de la cita
  .-------------------------------------------.   Personalizado [lápiz]
  | Recordatorio de tu cita en Mi negocio     |
  | Servicio: Consulta  Fecha: jueves  Hora…  |
  | ¿Confirmas tu cita? Responde SI.          |
  | Si no la confirmas antes de las 8:00 …    |
  '-------------------------------------------'
Cuando se confirma
  .-------------------------------------------.                   [lápiz]
  | Tu cita ... queda confirmada. ¡Te esperamos!|
  '-------------------------------------------'
Después de la cita            [ ] Enviar agradecimiento al marcar Atendida
  .-------------------------------------------.                   [lápiz]
  | Gracias por venir a Mi negocio. Si quieres |
  | volver a agendar, entra a agenda.link …    |
  '-------------------------------------------'
```

No se incluye "Enviar prueba a mi WhatsApp": sería un mensaje real y se pediría aparte.

## Verticales

| Giro | Efecto |
|---|---|
| Salud, servicios | Caso principal. Predeterminados con "cita" |
| Veterinaria, mascotas | `[Mascota]` evita confundir a un dueño con dos mascotas el mismo día |
| Turismo, viajes | Predeterminados neutros; el agradecimiento dice "volver a agendar" |
| Tienda con citas | Rara vez aplica; el agradecimiento queda apagado |
| Todos | La etiqueta `[Nombre del médico]` conserva su nombre; no se renombra en este plan |

## n8n

Sin cambios: la respuesta al "Sí" sale del servidor (`reply`) y el flujo la envía tal cual, así que el texto personalizado aplica sin tocar el workflow.

## Entregas

1. **Fix sin esquema** (rama aparte): "Pedir confirmación" usa el recordatorio del negocio. Pruebas primero.
2. **Esquema** `42-customer-texts`, probado, respaldo y aprobación. Antes del código.
3. Reglas, ruta y selección "negocio o predeterminado" para los 4 textos de confirmación, movida y cancelación.
4. Pestaña "Mensajes personalizados": línea del tiempo, panel de edición y casilla; la tarjeta sale de Configuración IA.
5. Agradecimiento al marcar "Atendida".
6. Documentación: reglas, spec, CHANGELOG, ledger, STATUS.

Cada entrega empieza con pruebas que reproducen el caso.

## Decisiones pendientes

- **Política de WhatsApp para el agradecimiento.** La invitación a volver roza el marketing, que la política bloquea. Recomendado: mandarlo como aviso de la cita (`TRANSACTIONAL`) con todas las reglas de arriba.
- **Cita futura ya agendada.** Recomendado: no mandar nada (con un solo texto no se puede quitar solo la invitación).
- **Ventana de 24 horas.** Recomendado, ajustable.
- **Alcance.** Recomendado: los 5 textos. Mínimo: "cita confirmada" y separar la petición del aviso de cancelación.
- **Separar petición y aviso.** Recomendado (pedido en la revisión). Alternativa: dejar `confirmationTemplate` completo y que el botón y los importados usen siempre el predeterminado, que es el hueco de hoy.

## Verificación

- Pruebas: elección negocio o predeterminado en cada camino, etiquetas válidas e inválidas por texto, agradecimiento (ventana, una vez, cita futura, baja, silencio), `[Mascota]` con y sin mascota, texto vacío o de solo espacios.
- `npx tsx --test tests/*.test.ts`, `npx tsc --noEmit`, `npm run build`.
- Interfaz: `local-utils/minimal-ui` (audit y colores), modo oscuro, nombre largo, giro sin citas, negocio sin WhatsApp, español e inglés, teléfono, un texto vacío, uno muy largo y un negocio con el texto antiguo que ya trae la hora límite. Prueba de uso: alguien que no construyó la pantalla abre la tarjeta, entiende qué recibe el paciente sin leer instrucciones, y cambia un texto sin ayuda.
- Ambiente local aislado con WhatsApp falso: cada mensaje con texto propio y con el predeterminado.
- `/ecc:code-review` y `/ecc:security-scan` (toca la ruta de ajustes del negocio y los envíos).
- Cualquier mensaje real de prueba se pide antes.
