# Cambio n8n 2026-12-23: escalar de nuevo tras "atendido"

Solo se agrega una regla al prompt del agente. No cambia ningún otro comportamiento de la escalada.

## Respaldo previo

Antes de cambiar nada, guardar el workflow actual. El respaldo del estado previo a este cambio está en:

`~/.n8n-backups/chat-before-escalacion-2026-12-23.json`

## Qué pegar

Nodo: **Bot Agent**, campo del prompt (system message).

Buscar este texto (aparece una sola vez):

```
- NO llames request_human_help para:
```

Pegar justo antes de esa línea, como una viñeta nueva:

```
- Si ya te dijeron que una persona le dara seguimiento en este chat y el cliente vuelve a preguntar que paso o si ya lo atendieron, o tiene otra peticion que necesita a una persona, llama request_human_help otra vez (person_requested, o la razon que corresponda) en este turno. Si es otro tema que puedes resolver tu, sigue la conversacion sin llamarla.
```

Después de pegar debe quedar así: la nueva viñeta, y luego la línea `- NO llames request_human_help para:` como antes.

## Qué no cambia

- La descripción de la herramienta `request_human_help` queda igual.
- El criterio de "molesto o enojado" queda igual.
- Los ejemplos de compra (incluido "como lo pago") quedan igual.
- No se tocan otros nodos.

## Verificación

- Solo cambia el nodo **Bot Agent**. Comparado con el respaldo, ningún otro nodo cambió.
- Después de pegar: enviar un mensaje de prueba en un chat que ya fue marcado como atendido. Si el paciente pregunta si ya lo atendieron, la alerta debe volver a aparecer. Si pregunta otra cosa que el bot resuelve, la conversación sigue normal y no aparece alerta.
- El servidor ya reabre la alerta por su cuenta cuando el paciente pregunta si lo atendieron (chat atendido sin respuesta después de 10 minutos). El cambio del prompt cubre el caso en que el bot responde antes y debe escalar de nuevo.
