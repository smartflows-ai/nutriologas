# Cambios n8n: cierre del traspaso y catálogo completo (2026-12-30)

Flujo: **NewAigent - WhatsApp Bot (Chat)**, nodo **Bot Agent**, mensaje de sistema, sección "TRASPASO A UNA PERSONA (OBLIGATORIO)". Lo pega el dueño a mano. Stage no cambia.

**Estado:** pegado en producción el 2026-12-30. Falta la prueba por WhatsApp.

Agregar estas dos líneas después de "Si request_human_help responde raised: false, no digas que una persona dara seguimiento: sigue atendiendo tu.":

```
- Despues de avisar que una persona le dara seguimiento, TERMINA el mensaje ahi. No preguntes si hay algo mas, no ofrezcas ayuda mientras tanto ni invites a seguir escribiendote: quedas en pausa y no vas a contestar.
- Si el cliente pide el catalogo, la lista o que ofrecen, incluye TAMBIEN los ARTICULOS DE ATENCION PERSONAL, en un apartado propio que diga que los atiende una persona del equipo. Usa el precio y la descripcion tal como vienen en esa seccion; no inventes nada ni llames request_human_help solo por mostrar la lista.
```

## Orden

No depende del despliegue de la app: se puede pegar antes o después. Publicar el flujo al terminar.

## Cómo probar (WhatsApp)

| Mensaje | Esperado |
|---|---|
| "Quiero hablar con una persona" | El aviso de seguimiento y nada más, sin "¿hay algo más?" |
| "¿Qué ofrecen?" | La lista incluye los artículos que atiende una persona, en su apartado |
| "¿Cuánto cuesta <artículo de Informar y pasar>?" (requiere la app desplegada) | Precio y descripción, y después el aviso de que lo atiende una persona |

El texto del modelo varía entre corridas. Después de la prueba, "Marcar atendido" en el chat vuelve a encender el bot.

## Reversa

Borrar las dos líneas y publicar.
