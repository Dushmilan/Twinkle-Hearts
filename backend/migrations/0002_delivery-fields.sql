-- Delivery fields on Order (D1 mirror of prisma/migrations/20261202092339_delivery_fields).
-- Plain ALTERs (D1-safe) instead of Prisma's table rebuild; equivalent result.
-- Fresh DBs get this via `wrangler d1 migrations apply`; live D1 (0 orders)
-- runs the same statements with zero data risk.
ALTER TABLE "Order" ADD COLUMN "deliveryFee" REAL NOT NULL DEFAULT 0;
ALTER TABLE "Order" ADD COLUMN "deliverySpeed" TEXT NOT NULL DEFAULT 'standard';
ALTER TABLE "Order" ADD COLUMN "deliveryAddress" TEXT;
