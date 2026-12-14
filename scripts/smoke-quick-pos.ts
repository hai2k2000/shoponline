// Kiểm thử thuần ô tìm thu ngân bán nhanh: tiền tố số lượng.
import assert from "node:assert/strict";
import { parseQuantityPrefix } from "../apps/web/src/lib/pos-search";

const cases: Array<[string, { count: number; term: string }]> = [
  ["8934567890123", { count: 1, term: "8934567890123" }],
  ["3*8934567890123", { count: 3, term: "8934567890123" }],
  ["12 * SP001", { count: 12, term: "SP001" }],
  ["5x SP001", { count: 5, term: "SP001" }],
  ["2X coca", { count: 2, term: "coca" }],
  ["3xabc", { count: 1, term: "3xabc" }],
  ["  mì tôm  ", { count: 1, term: "mì tôm" }],
  ["0*SP001", { count: 0, term: "SP001" }],
  ["12345*SP001", { count: 1, term: "12345*SP001" }],
];
for (const [input, expected] of cases) assert.deepEqual(parseQuantityPrefix(input), expected, input);
console.log(`Quick POS: ${cases.length} checks passed`);
