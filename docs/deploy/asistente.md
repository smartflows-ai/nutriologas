# Despliegue: pantalla y respuestas de Newy AI (PR #265)

> **Desplegado el 2026-12-30** (`e9aa93e` en `main`). Faltan las comprobaciones de la sección 5.
> Guía para llevar este cambio a producción. No despliega nada por sí misma.
> No pegar URLs, claves, teléfonos ni contenido de mensajes en este documento.

## 1. Qué cambia

- `/admin/asistente`: pendientes de hoy y preguntas sugeridas según el tipo de negocio y lo que tiene activo, chat centrado, pantalla completa en celular. La conversación se guarda en la pestaña (`sessionStorage`) y se borra al cerrar sesión.
- Respuestas: "esta semana" y "este mes" de la agenda miran hacia adelante, "hoy" usa la zona del negocio, y los totales por servicio, estado e ingreso por producto los calcula el código.
- `POST /api/chat`: el navegador solo puede mandar texto de usuario y asistente; ya no llegan a la pantalla errores del proveedor ni nombres de funciones; responde 403 si el negocio tiene el asistente apagado; una pregunta tiene 55 s en total y cada modelo 30 s.
- Cambios fuera del asistente: el menú del panel en celular (cerrado ya no toma el foco) y el cierre de sesión desde la tienda (borra la conversación).

## 2. Qué no cambia

- Base de datos: ningún cambio de esquema ni SQL.
- n8n y el bot de WhatsApp: nada que pegar.
- Variables de entorno: ninguna nueva. Solo cambia el valor recomendado de `OPENROUTER_MODELS`.
- Cobro de créditos al negocio: igual.

## 3. Antes de integrar el PR

1. `OPENROUTER_MODELS` en Vercel con modelos de pago: `anthropic/claude-haiku-5.5,openai/gpt-6-luna`. *Estado: el dueño informó que ya lo cambió (2026-12-30).* El valor se toma en el siguiente despliegue.
2. `OPENROUTER_MODEL` no se usa mientras exista la lista.
3. PR sin conflictos y vista previa de Vercel en verde. *Estado el 2026-12-30: ambas, en el commit `13355fb`.*

## 4. Desplegar

Integrar el PR a `main` despliega a producción. Lo hace el dueño.

## 5. Comprobar en producción

1. Preguntar "¿cuántas citas tengo hoy?" y comparar con la agenda.
2. Preguntar "¿cuántos pacientes atendí este mes?" (o clientes, según el negocio) y comparar.
3. En un celular real: abrir el asistente y escribir; el teclado no debe tapar el campo. *No probado en un teléfono real.*
4. Cerrar sesión, volver a entrar y confirmar que la conversación anterior no aparece. *El cierre desde la tienda no se probó en navegador.*
5. Abrir el menú en celular y revisar las pantallas de WhatsApp y Citas.

## 6. Riesgos conocidos

| Riesgo | Efecto | Qué hacer |
|---|---|---|
| Sigue la lista de modelos gratuitos | Respuestas lentas o "no disponible" (55 s en total) | Revisar `OPENROUTER_MODELS` y volver a desplegar |
| Un dato mal capturado en la agenda | El asistente lo repite tal cual | Corregir el registro |
| El modelo redacta mal una cifra correcta | Respuesta equivocada | Comparar con la pantalla y correr las preguntas de control |
| El modelo de respaldo (`openai/gpt-6-luna`) no se probó con las preguntas de control | Calidad sin medir cuando entra | Correr las preguntas de control con él en primer lugar |

## 7. Preguntas de control

Correr después de cambiar de modelo, de instrucciones o de una herramienta. Datos inventados en memoria y modelo real (cuesta centavos):

```bash
ASSISTANT_EVAL=1 npx tsx --env-file=.env --test tests/assistant-golden.test.ts
```

Resultado el 2026-12-30: 20 de 20 en tres corridas con `anthropic/claude-haiku-5.5`. Solo comprueba que la cifra esperada aparezca en la respuesta; no cubre horarios libres.

## 8. Volver atrás

Revertir el PR y desplegar. No hay datos que restaurar.
