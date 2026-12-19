-- Archivo entregable del pedido (canción final)
ALTER TABLE "Order" ADD COLUMN "deliverableKey" TEXT;
ALTER TABLE "Order" ADD COLUMN "deliverableName" TEXT;
ALTER TABLE "Order" ADD COLUMN "deliverableMime" TEXT;
ALTER TABLE "Order" ADD COLUMN "deliverableSize" INTEGER;
ALTER TABLE "Order" ADD COLUMN "deliveredAt" TIMESTAMP(3);
