import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { isoFromVnDate, vnDateFromIso, vnTodayIso } from "@/lib/store-settings";
import { addDaysIso, isIsoDate, weekStartIso } from "@/server/services/work-schedule-service";
import { ScheduleClient } from "./ScheduleClient";

export const dynamic = "force-dynamic";

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const user = await requireAdminPageUser("users:read", "/admin/staff/schedule");
  const params = await searchParams;
  const today = vnTodayIso();
  const week = weekStartIso(params.week && isIsoDate(params.week) ? params.week : today);
  const { current } = await currentBranch(user);
  const [staff, shifts, schedules] = await Promise.all([
    prisma.user.findMany({
      where: { status: { not: "ARCHIVED" }, ...(current ? { OR: [{ branches: { none: {} } }, { branches: { some: { id: current.id } } }] } : {}) },
      orderBy: { name: "asc" },
      select: { id: true, name: true, role: true },
    }),
    prisma.workShift.findMany({ where: { status: "ACTIVE" }, orderBy: { startTime: "asc" }, select: { id: true, name: true, startTime: true, endTime: true } }),
    prisma.workSchedule.findMany({
      where: { date: { gte: vnDateFromIso(week), lt: vnDateFromIso(addDaysIso(week, 7)) }, ...(current ? { OR: [{ branchId: current.id }, { branchId: null }] } : {}) },
      select: { id: true, userId: true, workShiftId: true, date: true, status: true, workShift: { select: { name: true, startTime: true, endTime: true } } },
    }),
  ]);
  return (
    <ScheduleClient
      canWrite={hasPermission(user, "users:write")}
      week={week}
      today={today}
      branchId={current?.id || null}
      branchName={current?.name || null}
      staff={staff}
      shifts={shifts}
      schedules={schedules.map((row) => ({ id: row.id, userId: row.userId, workShiftId: row.workShiftId, date: isoFromVnDate(row.date), status: row.status, shiftName: row.workShift.name, startTime: row.workShift.startTime, endTime: row.workShift.endTime }))}
    />
  );
}
