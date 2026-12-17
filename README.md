# NewAigent — plataforma multi-negocio (tienda, CRM y asistente de WhatsApp)

Stack: Next.js 14 · TypeScript · Tailwind CSS · Prisma · PostgreSQL (Supabase) · NextAuth v4 · Newy AI

Las reglas del proyecto están en `CLAUDE.md` y `.claude/rules/newaigent/`; pendientes y bitácora de producción en `docs/STATUS.md`.

---

## Estructura del proyecto

```
src/
  app/
    (public)/           ← Sitio público (tienda)
    (auth)/             ← Login / Registro
    admin/              ← CRM (solo admins)
      dashboard/        ← Métricas
      productos/        ← CRUD de productos
      carrusel/         ← Gestión del banner
      apariencia/       ← Colores del tema
      calendario/       ← Google Calendar
      reviews/          ← Gestión de reseñas
      asistente/        ← Chatbot IA con Claude
    api/                ← API Routes
  components/
    shop/               ← Componentes del sitio público
    crm/                ← Componentes del CRM
    chat/               ← Chatbot IA
  lib/
    ai/                 ← Tools de Claude, execute-tool, system-prompt
    validations/        ← Schemas Zod
  store/                ← Zustand (carrito)
  types/                ← TypeScript augmentations
prisma/
  schema.prisma         ← Modelos de datos con multitenant
  seed.ts               ← Datos iniciales
```

---

## Setup

### 1. Instalar dependencias

```bash
npm install
```

### 2. Variables de entorno

```bash
cp .env.example .env.local
# Llenar todas las variables
```

Variables requeridas para el mínimo funcional:
- `DATABASE_URL` — PostgreSQL en Supabase
- `NEXTAUTH_SECRET` — generar con `openssl rand -base64 32`
- `NEXTAUTH_URL` — `http://localhost:3000` en dev
- `ANTHROPIC_API_KEY` — para el chatbot IA

### 3. Base de datos

```bash
npm run db:generate   # genera el Prisma client
npm run db:seed       # crea tenant + admin + productos de ejemplo
```

> **No uses `npm run db:push` contra la base real.** Compara todo `schema.prisma` con la base y borraría la tabla `whatsapp_bot_memory` (la memoria del bot en n8n). Un cambio de esquema es una carpeta `prisma/sql/<cambio>/` con `up.sql` y `down.sql`, que se aplica a mano con respaldo y aprobación: ver `prisma/sql/README.md`. El `.env` local apunta a la base de producción: trata cada escritura local como una escritura en producción.

### 4. Correr en desarrollo

```bash
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000)

---

## Rutas principales

| Ruta | Descripción |
|------|-------------|
| `/` | Homepage con carrusel + productos |
| `/productos` | Catálogo completo con filtros |
| `/producto/[slug]` | Detalle + reviews |
| `/carrito` | Carrito de compras |
| `/checkout` | Pago con Conekta o PayPal |
| `/login` | Login con email o Google |
| `/registro` | Registro de clientes |
| `/admin/dashboard` | Métricas del negocio |
| `/admin/productos` | CRUD de productos |
| `/admin/carrusel` | Gestión de imágenes del banner |
| `/admin/apariencia` | Colores del tema |
| `/admin/citas` | Agenda: citas, confirmaciones, importar desde Google Calendar (`/admin/calendario` redirige aquí) |
| `/admin/reviews` | Moderar reseñas |
| `/admin/asistente` | Chatbot IA con Claude |

---

## Chatbot IA — cómo funciona

El chatbot en `/admin/asistente` usa la API de Anthropic con **tool use**:

1. La nutrióloga escribe una pregunta en lenguaje natural
2. El frontend envía el mensaje a `POST /api/chat`
3. La API Route llama a Claude con las tools definidas en `src/lib/ai/tools.ts`
4. Claude decide qué tools invocar (ventas, clientes, reviews, calendario)
5. `execute-tool.ts` ejecuta los queries en Prisma **filtrados por `tenantId`**
6. Claude interpreta los datos y responde con análisis + recomendaciones
7. La respuesta aparece en el chat

**Aislamiento multitenant**: El `tenantId` viene de la sesión de NextAuth — nunca del input del usuario.

---

## Citas y confirmación

Una cita tiene dos cosas distintas: su **estado** (`status`: horario tomado, atendida, cancelada...) y si el cliente la **confirmó**. El bot guarda sus citas como `CONFIRMED`, así que el estado no dice si alguien confirmó. La confirmación se lee de tres hechos guardados (`customerConfirmedAt`, `confirmationRequestedAt`, `confirmationDeadlineAt`) en un solo lugar, `src/lib/confirmation-state.ts`.

- La agenda muestra **Confirmada**, **Esperando respuesta** o **Agendada**. El equipo puede confirmar o **Pedir confirmación**.
- El recordatorio (n8n llama a `POST /api/internal/reminders/run` cada 15 minutos) pide responder SI. Si el negocio exige confirmar y pasa la hora límite que se le dijo al cliente, la cita se libera.
- Una cita confirmada cambia el color de su evento en Google Calendar (o la categoría "Confirmada" en Outlook).

Detalle: `.claude/rules/newaigent/reminders.md`, `agenda.md` y `spec.md`, sección 20.

---

## Pagos

- **Conekta**: tarjetas MX + OXXO Pay → deposita a cuenta bancaria MX
- **PayPal**: botón PayPal → deposita a cuenta PayPal

Son integraciones **independientes**. No hay una pasarela unificada.

En producción, la tokenización de Conekta debe hacerse en el cliente con `Conekta.js` antes de llamar al backend.

---

## Multitenancy

El proyecto está preparado para múltiples clínicas:

- Todas las tablas tienen `tenant_id`
- El tenant se resuelve desde la sesión del usuario (v1)
- En v2: resolución por subdominio via middleware (`nutrifit.tuapp.com`)
- Los colores del tema están en `ThemeConfig` por tenant
- El sistema prompt del chatbot se carga dinámicamente por tenant

---

## TODOs para producción

- [ ] Implementar hashing real con `bcrypt` en register y login
- [ ] Integrar `Conekta.js` en el frontend para tokenizar tarjetas
- [ ] Agregar streaming en `/api/chat` para mejor UX
- [ ] Activar Row Level Security en Supabase
- [ ] Implementar subdominos para multitenancy
- [ ] Agregar rate limiting en `/api/chat` (máx N consultas/día por tenant)
- [ ] Upload de imágenes con `next-cloudinary` (CldUploadWidget)
