import assert from "node:assert/strict";
import { BUSINESS_TYPES, FEATURE_LABELS, hasFeature, type FeatureKey } from "../apps/web/src/lib/business-types";

const expected: Record<string, FeatureKey[]> = {
  FNB: ["tables", "kitchen", "reservations", "dishOptions", "qrOrdering", "productions"],
  GROCERY: ["barcodeLabels", "customerOrders", "batches", "weighing", "quickSale"],
  FASHION: ["variants", "barcodeLabels", "customerOrders"],
  HOMESTAY: ["rooms"],
};
let checks = 0;
for (const key of Object.keys(FEATURE_LABELS) as FeatureKey[]) {
  assert.equal(hasFeature(null, key), true);
  checks++;
  for (const [industry, features] of Object.entries(expected)) {
    assert.equal(hasFeature(industry, key), features.includes(key));
    checks++;
  }
  for (const unknown of ["UNKNOWN", "", "toString", "constructor", "__proto__"]) {
    assert.equal(hasFeature(unknown, key), false);
    checks++;
  }
}
BUSINESS_TYPES.SMOKE_NEW = { label: "Ngành thử nghiệm", features: ["reservations"] };
assert.equal(hasFeature("SMOKE_NEW", "reservations"), true);
assert.equal(hasFeature("SMOKE_NEW", "tables"), false);
delete BUSINESS_TYPES.SMOKE_NEW;
console.log(`business-types: ${checks + 2} checks passed`);
