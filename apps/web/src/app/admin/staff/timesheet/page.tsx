import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { vnDateFromIso, vnTodayIso } from "@/lib/store-settings";
import { isIsoDate, shiftWindow } from "@/server/services/work-schedule-service";
import { TimesheetClient } from "./TimesheetClient";

export const dynamic = "force-dynamic";

export default async function TimesheetPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const user = await requireAdminPageUser("users:read", "/admin/staff/timesheet");
  const params = await searchParams;
  const today = vnTodayIso();
  const date = params.date && isIsoDate(params.date) ? params.date : today;
  const { current } = await currentBranch(user);
  const rows = await prisma.workSchedule.findMany({
    where: { date: vnDateFromIso(date), ...(current ? { OR: [{ branchId: current.id }, { branchId: null }] } : {}) },
    include: { user: { select: { name: true } }, workShift: { select: { name: true, startTime: true, endTime: true } } },
    take: 1000,
  });
  rows.sort((a, b) => a.workShift.startTime.localeCompare(b.workShift.startTime) || a.user.name.localeCompare(b.user.name, "vi"));
  return (
    <TimesheetClient
      canWrite={hasPermission(user, "users:write")}
      date={date}
      today={today}
      rows={rows.map((row) => {
        const window = shiftWindow(row.date, row.workShift);
        return {
          id: row.id,
          userName: row.user.name,
          shiftName: row.workShift.name,
          startTime: row.workShift.startTime,
          endTime: row.workShift.endTime,
          shiftStart: window.start.toISOString(),
          shiftEnd: window.end.toISOString(),
          status: row.status,
          checkIn: row.checkIn?.toISOString() || null,
          checkOut: row.checkOut?.toISOString() || null,
          workedMinutes: row.workedMinutes,
          note: row.note,
        };
      })}
    />
  );
}
