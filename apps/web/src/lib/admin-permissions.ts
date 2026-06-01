export type AdminPagePermission =
  | "dashboard:read"
  | "orders:read"
  | "shipments:read"
  | "returns:read"
  | "promotions:read"
  | "products:read"
  | "categories:read"
  | "inventory:read"
  | "purchases:read"
  | "customers:read"
  | "suppliers:read"
  | "finance:read"
  | "reports:read"
  | "notifications:read"
  | "system:read"
  | "users:read"
  | "settings:read";

const allRoles = ["ADMIN", "MANAGER", "SALES", "WAREHOUSE", "ACCOUNTANT", "MARKETING"];

const pagePermissionRoles: Record<AdminPagePermission, string[]> = {
  "dashboard:read": allRoles,
  "orders:read": ["ADMIN", "MANAGER", "SALES"],
  "shipments:read": ["ADMIN", "MANAGER", "SALES", "WAREHOUSE"],
  "returns:read": ["ADMIN", "MANAGER", "SALES", "WAREHOUSE", "ACCOUNTANT"],
  "promotions:read": ["ADMIN", "MANAGER", "MARKETING"],
  "products:read": ["ADMIN", "MANAGER", "WAREHOUSE"],
  "categories:read": ["ADMIN", "MANAGER", "WAREHOUSE"],
  "inventory:read": ["ADMIN", "MANAGER", "WAREHOUSE"],
  "purchases:read": ["ADMIN", "MANAGER", "WAREHOUSE"],
  "customers:read": ["ADMIN", "MANAGER", "SALES"],
  "suppliers:read": ["ADMIN", "MANAGER", "WAREHOUSE", "ACCOUNTANT"],
  "finance:read": ["ADMIN", "MANAGER", "ACCOUNTANT"],
  "reports:read": ["ADMIN", "MANAGER", "ACCOUNTANT", "MARKETING"],
  "notifications:read": allRoles,
  "system:read": ["ADMIN", "MANAGER"],
  "users:read": ["ADMIN", "MANAGER"],
  "settings:read": ["ADMIN", "MANAGER"],
};

export function canReadAdminPage(role: string | null | undefined, permission: AdminPagePermission) {
  return !!role && pagePermissionRoles[permission].includes(role);
}
