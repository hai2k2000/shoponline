// Kiểm thử thuần các hàm hàng cân (tem cân, đổi kg ↔ gram).
import assert from "node:assert/strict";
import { formatGrams, kgTextToGrams, parseScaleBarcode, perGram, perKg } from "../apps/web/src/lib/weight";

/** Builds a valid scale label: "20" + PLU + grams + EAN-13 check digit. */
function label(plu: string, grams: number) {
  const body = `20${plu}${String(grams).padStart(5, "0")}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(body[i]) * (i % 2 ? 3 : 1);
  return body + ((10 - (sum % 10)) % 10);
}

let checks = 0;
function check(name: string, run: () => void) {
  run();
  checks++;
  console.log(`PASS ${name}`);
}

check("Tem cân hợp lệ", () => assert.deepEqual(parseScaleBarcode(label("00123", 350)), { scaleCode: "00123", grams: 350 }));
check("Tem cân 12,5 kg", () => assert.deepEqual(parseScaleBarcode(label("98765", 12500)), { scaleCode: "98765", grams: 12500 }));
check("Sai số kiểm tra bị bỏ qua", () => {
  const code = label("00123", 350);
  assert.equal(parseScaleBarcode(code.slice(0, 12) + ((Number(code[12]) + 1) % 10)), null);
});
check("Không bắt đầu bằng 2 thì không phải tem cân", () => assert.equal(parseScaleBarcode("8934567890123"), null));
check("Khối lượng 0 bị bỏ qua", () => assert.equal(parseScaleBarcode(label("00123", 0)), null));
check("Mã ngắn không phải tem cân", () => assert.equal(parseScaleBarcode("200123003501"), null));
check("kg có dấu phẩy", () => assert.equal(kgTextToGrams("0,35"), 350));
check("kg có dấu chấm", () => assert.equal(kgTextToGrams("1.25"), 1250));
check("kg không hợp lệ", () => assert.equal(kgTextToGrams("abc"), null));
check("kg âm không hợp lệ", () => assert.equal(kgTextToGrams("-1"), null));
check("Hiển thị kg", () => assert.equal(formatGrams(350), "0,35 kg"));
check("Giá kg ↔ gram", () => {
  assert.equal(perGram(125_500), 125.5);
  assert.equal(perKg(125.5), 125_500);
});
console.log(`Weighing: ${checks} checks passed`);
