// src/lib/product-create.ts
// The one way a product row is created: Productos (POST /api/products) and the visit form's quick service
// (POST /api/appointments/services) both call it, so the slug rule and the space link never drift apart.
// The callers check their own input first (normalizePriceInput, the duration rule); this only writes.
import { prisma } from "@/lib/db";
import { slugify } from "@/lib/utils";
import { setProductSpace } from "@/lib/spaces";

/**
 * Creates the product of a business with a free slug: deleted products keep their row (soft delete) and their slug,
 * so a slug can be taken by a deleted item; a clash gets a short time mark. The space (if any) is linked in the same
 * transaction. `data` is already checked and never carries tenantId or slug.
 */
export async function createProductRow(
  tenantId: string,
  data: { name: string } & Record<string, unknown>,
  spaceId: string | null | undefined,
) {
  const baseSlug = slugify(data.name);
  const taken = await prisma.product.findUnique({
    where: { tenantId_slug: { tenantId, slug: baseSlug } },
    select: { id: true },
  });
  const slug = taken ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;

  return prisma.$transaction(async (tx) => {
    const created = await tx.product.create({ data: { ...data, tenantId, slug } as any });
    await setProductSpace(tx, tenantId, created.id, spaceId);
    return created;
  });
}
