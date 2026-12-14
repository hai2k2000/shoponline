import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import type { z } from "zod";
import { hasPermission, type AdminPermission } from "@/lib/admin-api";
import { AdminFormError } from "@/lib/admin-form";
import { getCurrentUser } from "@/lib/auth";
import type { FeatureKey } from "@/lib/business-types";
import { adminFeatureResponse } from "@/lib/admin-feature";

type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/**
 * Shared shape for admin JSON endpoints: session + permission, JSON-only body (CSRF guard),
 * zod validation, AdminFormError → 422/404, unique violations → 422.
 */
export async function handleAdminJson<T extends z.ZodType>(
  request: NextRequest,
  /** One permission, or a list where any one is enough. */
  permission: AdminPermission | AdminPermission[],
  schema: T,
  run: (input: z.infer<T>, user: CurrentUser) => Promise<unknown>,
  messages: { forbidden: string; invalid: string; duplicate?: string; failed: string; feature?: FeatureKey },
) {
  const user = await getCurrentUser();
  if (!user || !(Array.isArray(permission) ? permission : [permission]).some((item) => hasPermission(user, item))) return NextResponse.json({ error: messages.forbidden }, { status: 403 });
  if (messages.feature) {
    const response = await adminFeatureResponse(messages.feature);
    if (response) return response;
  }
  if (!request.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 415 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: messages.invalid }, { status: 400 });
  try {
    // Mutations that return nothing (archive...) still answer with JSON.
    return NextResponse.json((await run(parsed.data, user)) ?? { ok: true });
  } catch (error) {
    if (error instanceof AdminFormError) return NextResponse.json({ error: error.message }, { status: error.code === "FEATURE_DISABLED" ? 403 : error.code === "NOT_FOUND" ? 404 : 422 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return NextResponse.json({ error: messages.duplicate || "Dữ liệu bị trùng." }, { status: 422 });
    console.error(messages.failed, error);
    return NextResponse.json({ error: messages.failed }, { status: 500 });
  }
}
