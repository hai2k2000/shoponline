/** Ô tìm ở thu ngân: "3*mã" hoặc "3x mã" = thêm 3 cái. Không có tiền tố thì count = 1. */
export function parseQuantityPrefix(text: string) {
  const value = text.trim();
  const match = /^(\d{1,4})\s*(?:\*|[xX]\s)\s*(\S.*)$/.exec(value);
  if (!match) return { count: 1, term: value };
  return { count: Number(match[1]), term: match[2].trim() };
}
