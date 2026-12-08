-- AlterTable
ALTER TABLE "CashVoucher" ADD COLUMN     "branchId" TEXT;

-- AlterTable
ALTER TABLE "CashierShift" ADD COLUMN     "branchId" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "branchId" TEXT;

-- CreateTable
CREATE TABLE "Branch" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "address" TEXT,
    "phone" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_BranchUsers" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_BranchUsers_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "Branch_name_key" ON "Branch"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Branch_code_key" ON "Branch"("code");

-- CreateIndex
CREATE INDEX "_BranchUsers_B_index" ON "_BranchUsers"("B");

-- AddForeignKey
ALTER TABLE "CashierShift" ADD CONSTRAINT "CashierShift_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashVoucher" ADD CONSTRAINT "CashVoucher_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BranchUsers" ADD CONSTRAINT "_BranchUsers_A_fkey" FOREIGN KEY ("A") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BranchUsers" ADD CONSTRAINT "_BranchUsers_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Every shop starts with one default branch; existing documents belong to it.
INSERT INTO "Branch" ("id", "name", "code", "isDefault", "status", "createdAt", "updatedAt")
SELECT 'branch_default', COALESCE((SELECT "storeName" FROM "StoreSetting" WHERE "id" = 'default'), 'Chi nhánh trung tâm'), 'CN01', true, 'ACTIVE', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "Branch");
UPDATE "Order" SET "branchId" = 'branch_default' WHERE "branchId" IS NULL AND EXISTS (SELECT 1 FROM "Branch" WHERE "id" = 'branch_default');
UPDATE "CashierShift" SET "branchId" = 'branch_default' WHERE "branchId" IS NULL AND EXISTS (SELECT 1 FROM "Branch" WHERE "id" = 'branch_default');
UPDATE "CashVoucher" SET "branchId" = 'branch_default' WHERE "branchId" IS NULL AND EXISTS (SELECT 1 FROM "Branch" WHERE "id" = 'branch_default');
