-- 39-shared-spaces: shared spaces ("espacios": chairs, a room, a nursing area) with a number of places.
-- resources: a space of a business and its places (1 to 20). product_resources: which spaces a service uses and how
-- many places each visit takes (phase 1 uses one space and one place). A service with no space keeps today's
-- behaviour (one visit at a time), so every existing business and service is unchanged after this runs.
-- Additive only: two new tables, indexes and foreign keys. No existing table or column changes (the relations on
-- tenants and products add no column), so the old code keeps working. The new code reads these tables whenever it
-- looks for a free time, so it must not be merged before this runs (database first).
-- The first block is generated with `prisma migrate diff` from the schema of main to the schema of this change; do
-- not edit it by hand. The last two blocks (checks and row level security) are written by hand.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f up.sql
-- CreateTable
CREATE TABLE "resources" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "places" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_resources" (
    "productId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "units" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "product_resources_pkey" PRIMARY KEY ("productId","resourceId")
);

-- CreateIndex
CREATE INDEX "resources_tenantId_idx" ON "resources"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "resources_tenantId_name_key" ON "resources"("tenantId", "name");

-- CreateIndex
CREATE INDEX "product_resources_resourceId_idx" ON "product_resources"("resourceId");

-- AddForeignKey
ALTER TABLE "resources" ADD CONSTRAINT "resources_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_resources" ADD CONSTRAINT "product_resources_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_resources" ADD CONSTRAINT "product_resources_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "resources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Places and units are small whole numbers: the form also validates them, the database refuses anything else.
ALTER TABLE "resources" ADD CONSTRAINT "resources_places_check" CHECK ("places" BETWEEN 1 AND 20);
ALTER TABLE "product_resources" ADD CONSTRAINT "product_resources_units_check" CHECK ("units" BETWEEN 1 AND 20);

-- Row level security, like every other table of public (no policies, no FORCE).
ALTER TABLE "resources" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "product_resources" ENABLE ROW LEVEL SECURITY;
