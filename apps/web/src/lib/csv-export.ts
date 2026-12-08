import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { featureLabel } from "@/lib/activity-log";
import { prisma } from "@/lib/prisma";

export type CsvValue = string | number | boolean | null | undefined;

export function csvCell(value: CsvValue) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

export function csvDocument(rows: CsvValue[][]) {
  return rows.map((line) => line.map(csvCell).join(",")).join("\n");
}

const exportEntityTypes: Record<string, string> = {
  audit: "ActivityLog",
  automation: "System",
  categories: "Category",
  "customer-timeline": "CustomerTimeline",
  customers: "Customer",
  debts: "Debt",
  expenses: "Expense",
  inventory: "Inventory",
  notifications: "Notification",
  orders: "Order",
  payments: "PaymentTransaction",
  products: "Product",
  promotions: "Promotion",
  purchases: "PurchaseOrder",
  returns: "ReturnRequest",
  shipments: "Shipment",
  suppliers: "Supplier",
  users: "User",
};

function exportEntityType(filenameBase: string) {
  const key = filenameBase.replace(/^shoponline-/, "");
  return exportEntityTypes[key] || "Report";
}

/** Records an EXPORT_FILE entry so file exports show up in "Lịch sử thao tác". Never blocks the download. */
async function logExport(filenameBase: string, rowCount: number) {
  try {
    const user = await getCurrentUser();
    const entityType = exportEntityType(filenameBase);
    await prisma.activityLog.create({
      data: {
        userId: user?.id ?? null,
        action: "EXPORT_FILE",
        entityType,
        description: `Xuất file ${featureLabel(entityType).toLowerCase()} (${rowCount} dòng)`,
      },
    });
  } catch (error) {
    console.error("Could not record export activity", error);
  }
}

export async function csvExportResponse(filenameBase: string, rows: CsvValue[][]) {
  await logExport(filenameBase, Math.max(0, rows.length - 1));
  return new NextResponse(`﻿${csvDocument(rows)}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filenameBase}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
