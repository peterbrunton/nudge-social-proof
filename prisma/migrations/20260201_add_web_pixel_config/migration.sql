-- CreateTable
CREATE TABLE "WebPixelConfig" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "webPixelId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebPixelConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WebPixelConfig_shop_key" ON "WebPixelConfig"("shop");
