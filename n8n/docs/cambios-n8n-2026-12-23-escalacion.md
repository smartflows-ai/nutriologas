# Cambio n8n 2026-12-23: escalar de nuevo tras "atendido"

Solo cambian dos líneas del prompt del agente. No cambia ningún otro comportamiento de la escalada.

## Antes de pegar

- Guardar el flujo publicado actual. Respaldo de este cambio (versión publicada `0e5dfcd2`, 59 nodos): `~/.n8n-backups/2026-12-23/respaldo-bot-N4DNdKbCnkxEqZFl.json` (fuera del repo, solo del desarrollador).
- No se pega hasta que el desarrollador lo apruebe.
- Nunca importar el flujo entero encima del publicado: cambia el `webhookId`, que es la dirección a la que WhatsApp manda los mensajes. Se pega solo el texto del nodo.

## Qué cambiar

Nodo: **Bot Agent**, campo del prompt (system message).

Buscar esta línea (aparece una sola vez, después de `- NO llames request_human_help para:`):

```
- Si ya diste seguimiento humano en esta conversacion y el cliente lo vuelve a pedir, no llames otra vez: dile que el equipo ya tiene su solicitud.
```

Reemplazarla completa por:

```
- Si ya diste seguimiento humano en esta conversacion y el cliente vuelve a preguntar que paso o si ya lo atendieron, o tiene otra peticion que necesita a una persona, llama request_human_help otra vez en este turno (una sola vez en el turno). Si responde raised: true, dile que una persona le dara seguimiento. Si responde raised: false, dile que el equipo ya tiene su solicitud. Si es otro tema que puedes resolver tu, sigue la conversacion sin llamarla.
```

Y en la misma sección del prompt, buscar esta línea (aparece una sola vez):

```
Llamala una sola vez por solicitud.
```

Reemplazarla por:

```
Llamala una sola vez por turno; si el cliente vuelve a preguntar por el seguimiento, cuenta como solicitud nueva.
```

Si el borrador de n8n ya tiene pegada la viñeta de la versión anterior de este documento, quitarla: deben quedar solo las dos líneas nuevas. La descripción de la herramienta `request_human_help` ("Call it once per request") no se toca: editar una herramienta en la interfaz ya renombró claves `$fromAI` antes.

## Cómo deshacerlo

Volver a poner las dos líneas originales de arriba en lugar de las nuevas, o restaurar la versión publicada anterior desde el historial de versiones de n8n. No importar el flujo entero.

## Qué no cambia

- La descripción de la herramienta `request_human_help`.
- El criterio de "molesto o enojado".
- Los ejemplos de compra (incluido "como lo pago").
- Ningún otro nodo.

## Verificación

- Comparado con el respaldo, solo cambiaron esas dos líneas del nodo **Bot Agent**.
- Prueba real después de pegar, en un chat marcado como atendido:
  - El paciente pregunta "¿ya me atendieron?": la alerta vuelve a aparecer y el bot dice que una persona le dará seguimiento (o que el equipo ya tiene su solicitud, si la alerta seguía abierta).
  - El paciente pregunta otra cosa que el bot resuelve: la conversación sigue normal y no aparece alerta.
- El servidor ya reabre la alerta por su cuenta cuando el paciente escribe un mensaje (no un simple "gracias") y el chat atendido sigue sin respuesta después de 10 minutos. Este cambio cubre el caso en que el bot contesta antes.
- El bot no ve si el chat está marcado como "atendido"; solo recuerda lo que dijo en la conversación.
