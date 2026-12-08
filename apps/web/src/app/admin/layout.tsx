import { getCurrentUser } from "@/lib/auth";
import { currentBranch } from "@/lib/current-branch";
import { AdminFrame } from "./AdminFrame";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const branch = user ? await currentBranch(user) : null;
  return (
    <AdminFrame
      user={user ? { name: user.name, email: user.email, role: user.role } : null}
      branch={branch ? { currentId: branch.current?.id ?? null, options: branch.branches.map((item) => ({ id: item.id, name: item.name })) } : null}
    >
      {children}
    </AdminFrame>
  );
}
