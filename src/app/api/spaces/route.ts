// src/app/api/spaces/route.ts
// Shared spaces of the business (chairs, a room, a nursing area). Only the owner manages them.
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { spaceSchema } from "@/lib/spaces";

async function ownerTenantId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user || (session.user as any).role !== "ADMIN") return null;
  return (session.user as any).tenantId ?? null;
}

export async function GET() {
  const tenantId = await ownerTenantId();
  if (!tenantId) return Response.json({ error: "No autorizado" }, { status: 401 });
  const spaces = await prisma.resource.findMany({
    where: { tenantId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, places: true, _count: { select: { products: true } } },
  });
  return Response.json({
    spaces: spaces.map((s) => ({ id: s.id, name: s.name, places: s.places, services: s._count.products })),
  });
}

export async function POST(req: Request) {
  const tenantId = await ownerTenantId();
  if (!tenantId) return Response.json({ error: "No autorizado" }, { status: 401 });
  const parsed = spaceSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "spaceInvalid" }, { status: 400 });

  const taken = await prisma.resource.findFirst({ where: { tenantId, name: parsed.data.name }, select: { id: true } });
  if (taken) return Response.json({ error: "spaceNameTaken" }, { status: 409 });
  const space = await prisma.resource.create({
    data: { tenantId, name: parsed.data.name, places: parsed.data.places },
    select: { id: true, name: true, places: true },
  });
  return Response.json({ ...space, services: 0 }, { status: 201 });
}
