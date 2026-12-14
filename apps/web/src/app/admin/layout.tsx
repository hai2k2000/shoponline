import { getCurrentUser } from "@/lib/auth";
import { currentBranch } from "@/lib/current-branch";
import { AdminFrame } from "./AdminFrame";
import { prisma } from "@/lib/prisma";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const [branch, setting] = await Promise.all([user ? currentBranch(user) : null, prisma.storeSetting.findUnique({ where: { id: "default" }, select: { businessType: true } })]);
  return (
    <AdminFrame
      user={user ? { name: user.name, email: user.email, role: user.role } : null}
      businessType={setting?.businessType}
      branch={branch ? { currentId: branch.current?.id ?? null, options: branch.branches.map((item) => ({ id: item.id, name: item.name })) } : null}
    >
      {children}
    </AdminFrame>
  );
}
