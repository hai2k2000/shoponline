import "dotenv/config";
import { UserRole } from "../src/generated/prisma/client";
import { newPrismaClient } from "../src/lib/prisma-client";
import bcrypt from "bcryptjs";

const prisma = newPrismaClient();
const blockedSetupPasswords = new Set(["123456", "shoponline@2026"]);

async function main() {
  const adminEmail = process.env.ADMIN_EMAIL || "admin@shoponline.local";
  const adminPassword = process.env.ADMIN_PASSWORD?.trim() || "";
  if (adminPassword && adminPassword.length < 8) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters.");
  }
  if (blockedSetupPasswords.has(adminPassword.toLowerCase())) {
    throw new Error("ADMIN_PASSWORD must not use the default setup password.");
  }
  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!existingAdmin && !adminPassword) throw new Error("ADMIN_PASSWORD is required when creating the first admin user.");
  const passwordHash = adminPassword ? await bcrypt.hash(adminPassword, 10) : null;

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: { name: "admin", role: UserRole.ADMIN, ...(passwordHash ? { passwordHash } : {}) },
    create: { name: "admin", email: adminEmail, role: UserRole.ADMIN, passwordHash: passwordHash! },
  });

  const category = await prisma.category.upsert({
    where: { slug: "san-pham-moi" },
    update: { name: "Sản phẩm mới", description: "Danh mục demo", status: "ACTIVE" },
    create: { name: "Sản phẩm mới", slug: "san-pham-moi", description: "Danh mục demo", status: "ACTIVE" },
  });

  const product = await prisma.product.upsert({
    where: { sku: "SKU-DEMO-001" },
    update: {
      categoryId: category.id,
      name: "Sản phẩm demo",
      slug: "san-pham-demo",
      shortDescription: "Sản phẩm mẫu để kiểm tra quy trình bán hàng",
      status: "ACTIVE",
      minStock: 5,
    },
    create: {
      categoryId: category.id,
      name: "Sản phẩm demo",
      slug: "san-pham-demo",
      sku: "SKU-DEMO-001",
      shortDescription: "Sản phẩm mẫu để kiểm tra quy trình bán hàng",
      costPrice: 70000,
      salePrice: 120000,
      status: "ACTIVE",
      minStock: 5,
      inventory: { create: { quantity: 20, reservedQuantity: 0 } },
      transactions: { create: { type: "IMPORT", quantity: 20, beforeQuantity: 0, afterQuantity: 20, note: "Seed tồn kho ban đầu" } },
    },
  });

  await prisma.storeSetting.upsert({
    where: { id: "default" },
    update: process.env.SEED_BUSINESS_TYPE === undefined ? {} : { businessType: process.env.SEED_BUSINESS_TYPE.trim() || null },
    create: { id: "default", storeName: "ShopOnline", email: "admin@shoponline.local", shippingFee: 30000, businessType: process.env.SEED_BUSINESS_TYPE?.trim() || null },
  });

  await prisma.activityLog.create({
    data: { userId: admin.id, action: "SEED", entityType: "System", entityId: product.id, description: "Seed dữ liệu khởi tạo ShopOnline" },
  });
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
