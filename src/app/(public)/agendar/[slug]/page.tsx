// src/app/(public)/agendar/[slug]/page.tsx
import { prisma } from "@/lib/db";
import { notFound, redirect } from "next/navigation";
import { needsStaff } from "@/lib/item-handoff";
import { getTenantSlug } from "@/lib/tenant";
import { getVerticalProfile } from "@/lib/vertical-profile";
import BookingFlow from "@/components/shop/BookingFlow";
import { parseBusinessHours } from "@/lib/business-hours";
import { minorsPolicyOf } from "@/lib/minors-policy";

export default async function AgendarPage({
  params,
}: {
  params: { slug: string };
}) {
  const tenantSlug = getTenantSlug();

  const tenant = await prisma.tenant.findFirst({
    where: { OR: [{ slug: tenantSlug }, { customDomain: tenantSlug }] },
    select: {
      id: true,
      name: true,
      whatsappNumber: true,
      logoUrl: true,
      vertical: true,
      isBookingEnabled: true,
      businessHours: true,
      serviceModes: true,
      minorsPolicy: true,
      hasPhysicalLocation: true,
      address: true,
    },
  });

  if (!tenant) notFound();

  const product = await prisma.product.findUnique({
    where: { tenantId_slug: { tenantId: tenant.id, slug: params.slug } },
  });

  if (!product || !product.isActive || product.deletedAt) notFound();
  // A person handles it: its page offers the WhatsApp question instead of a booking.
  if (needsStaff(product)) redirect(`/producto/${product.slug}`);

  return (
    <div className="min-h-[80vh] py-8">
      <BookingFlow
        product={{
          id: product.id,
          name: product.name,
          slug: product.slug,
          price: product.price,
          images: product.images,
          description: product.description,
          durationMinutes: product.durationMinutes,
          category: product.category,
          visitModes: product.visitModes,
          priceMode: product.priceMode,
        }}
        tenant={{
          name: tenant.name,
          whatsappNumber: tenant.whatsappNumber,
          logoUrl: tenant.logoUrl,
          usesPets: getVerticalProfile(tenant.vertical, tenant.isBookingEnabled).usesPets,
          handlesHealthData: tenant.vertical === "HEALTH",
          serviceModes: tenant.serviceModes,
          minorsPolicy: minorsPolicyOf(tenant.minorsPolicy),
          address: tenant.hasPhysicalLocation ? tenant.address : null,
        }}
        businessHours={parseBusinessHours(tenant.businessHours)}
      />
    </div>
  );
}
