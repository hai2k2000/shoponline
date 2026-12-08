import "dotenv/config";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";

const prisma = newPrismaClient();

type TextColumn = {
  table_name: string;
  column_name: string;
};

type MojibakeHit = {
  row_ref: string;
  value: string;
};

const mojibakeMarkers = [
  "S?n ph?m",
  "Danh m?c",
  "m?u ??",
  "quy tr?nh",
  "b?n h?ng",
  "t?n kho",
  "ban ??u",
  "d? li?u",
  "kh?i t?o",
  "??ng nh?p",
  "qu?n tr?",
  "\u00c3",
  "\u00c2",
  "\u00c4",
  "\u00e1\u00ba",
  "\u00e1\u00bb",
  "\ufffd",
];

function quoteIdentifier(value: string) {
  return `"${value.replace(/"/g, '""')}"`;
}

async function main() {
  const columns = await prisma.$queryRaw<TextColumn[]>`
    SELECT c.table_name, c.column_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema
     AND t.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND t.table_type = 'BASE TABLE'
      AND c.table_name <> '_prisma_migrations'
      AND c.data_type IN ('text', 'character varying')
    ORDER BY c.table_name, c.ordinal_position
  `;

  const hits: Array<{ table: string; column: string; rowRef: string; value: string }> = [];

  for (const column of columns) {
    const tableSql = quoteIdentifier(column.table_name);
    const columnSql = quoteIdentifier(column.column_name);
    const conditions = mojibakeMarkers.map((_, index) => `position($${index + 1} in ${columnSql}::text) > 0`).join(" OR ");
    const rows = await prisma.$queryRawUnsafe<MojibakeHit[]>(
      `SELECT ctid::text AS row_ref, left(${columnSql}::text, 220) AS value
       FROM ${tableSql}
       WHERE ${columnSql} IS NOT NULL
         AND (${conditions})
       LIMIT 8`,
      ...mojibakeMarkers,
    );

    for (const row of rows) {
      hits.push({ table: column.table_name, column: column.column_name, rowRef: row.row_ref, value: row.value });
    }
  }

  if (hits.length > 0) {
    console.error("Vietnamese data mojibake check failed:");
    for (const hit of hits) {
      console.error(`- ${hit.table}.${hit.column} row ${hit.rowRef}: ${hit.value}`);
    }
    throw new Error(`Found ${hits.length} text values with mojibake markers.`);
  }

  console.log(`ShopOnline Vietnamese data smoke passed (${columns.length} text columns checked)`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
