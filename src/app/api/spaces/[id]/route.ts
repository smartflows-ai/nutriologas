// src/app/api/spaces/[id]/route.ts
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { findSpace, spaceSchema } from "@/lib/spaces";

async function ownerTenantId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user || (session.user as any).role !== "ADMIN") return null;
  return (session.user as any).tenantId ?? null;
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const tenantId = await ownerTenantId();
  if (!tenantId) return Response.json({ error: "No autorizado" }, { status: 401 });
  const parsed = spaceSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "spaceInvalid" }, { status: 400 });
  if (!(await findSpace(prisma, tenantId, params.id))) return Response.json({ error: "space_not_found" }, { status: 404 });

  const sameName = await prisma.resource.findFirst({
    where: { tenantId, name: parsed.data.name, NOT: { id: params.id } },
    select: { id: true },
  });
  if (sameName) return Response.json({ error: "spaceNameTaken" }, { status: 409 });

  // Lowering the places never touches visits already booked: only new bookings meet the new number.
  const updated = await prisma.resource.updateMany({
    where: { id: params.id, tenantId },
    data: { name: parsed.data.name, places: parsed.data.places },
  });
  if (updated.count === 0) return Response.json({ error: "space_not_found" }, { status: 404 });
  return Response.json({ id: params.id, name: parsed.data.name, places: parsed.data.places });
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const tenantId = await ownerTenantId();
  if (!tenantId) return Response.json({ error: "No autorizado" }, { status: 401 });
  if (!(await findSpace(prisma, tenantId, params.id))) return Response.json({ error: "space_not_found" }, { status: 404 });

  // A space some service still uses is never deleted: the service would silently go back to one visit at a time.
  const inUse = await prisma.productResource.count({ where: { resourceId: params.id, product: { tenantId } } });
  if (inUse > 0) return Response.json({ error: "spaceInUse" }, { status: 409 });

  await prisma.resource.deleteMany({ where: { id: params.id, tenantId } });
  return Response.json({ ok: true });
}
