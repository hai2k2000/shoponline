-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "note" TEXT;

-- AlterTable
ALTER TABLE "TableOrderItem" ADD COLUMN     "options" TEXT;

-- CreateTable
CREATE TABLE "DishOptionGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "multiple" BOOLEAN NOT NULL DEFAULT true,
    "allProducts" BOOLEAN NOT NULL DEFAULT false,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DishOptionGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DishOption" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DishOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_DishOptionGroupCategories" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_DishOptionGroupCategories_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_DishOptionGroupProducts" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_DishOptionGroupProducts_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "DishOption_groupId_idx" ON "DishOption"("groupId");

-- CreateIndex
CREATE INDEX "_DishOptionGroupCategories_B_index" ON "_DishOptionGroupCategories"("B");

-- CreateIndex
CREATE INDEX "_DishOptionGroupProducts_B_index" ON "_DishOptionGroupProducts"("B");

-- AddForeignKey
ALTER TABLE "DishOption" ADD CONSTRAINT "DishOption_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "DishOptionGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DishOptionGroupCategories" ADD CONSTRAINT "_DishOptionGroupCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DishOptionGroupCategories" ADD CONSTRAINT "_DishOptionGroupCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "DishOptionGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DishOptionGroupProducts" ADD CONSTRAINT "_DishOptionGroupProducts_A_fkey" FOREIGN KEY ("A") REFERENCES "DishOptionGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DishOptionGroupProducts" ADD CONSTRAINT "_DishOptionGroupProducts_B_fkey" FOREIGN KEY ("B") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

