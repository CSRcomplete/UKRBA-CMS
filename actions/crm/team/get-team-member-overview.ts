"use server";

import { prismadb } from "@/lib/prisma";
import { requireAuthenticated, AuthenticationError } from "@/lib/authz";
import { getSubordinateUserIds } from "@/lib/authz/scopes/crm";

const ALL_ACCESS_ROLES = ["ceo", "coo", "admin", "operations_director"];
const SUPERVISOR_ROLES = ["regional_director", "area_director"];

export type TeamMemberInfo = {
  id: string;
  name: string | null;
  email: string;
  role: string | null;
};

/**
 * Resolves the person being viewed, or null if the current user may not see them.
 * Admin-level roles can see anyone; RDs/ADs can only see people in their reporting subtree.
 */
export async function getViewableTeamMember(targetUserId: string): Promise<TeamMemberInfo | null> {
  let viewer;
  try {
    viewer = await requireAuthenticated();
  } catch (e) {
    if (e instanceof AuthenticationError) return null;
    throw e;
  }

  if (!ALL_ACCESS_ROLES.includes(viewer.role)) {
    if (!SUPERVISOR_ROLES.includes(viewer.role)) return null;
    const subtree = await getSubordinateUserIds(viewer.id);
    if (!subtree.includes(targetUserId)) return null;
  }

  return prismadb.users.findUnique({
    where: { id: targetUserId },
    select: { id: true, name: true, email: true, role: true },
  });
}

const meetingWhere = (userId: string) => ({
  type: "meeting" as const,
  deletedAt: null,
  OR: [
    { createdBy: userId },
    { links: { some: { entityType: "user", entityId: userId } } },
  ],
});

export type TeamMemberTask = {
  id: string;
  title: string;
  priority: string;
  status: string | null;
  dueDateAt: Date | null;
  kind: "task" | "account_task";
  createdByName: string | null;
  lead: { id: string; name: string } | null;
};

export async function getTeamMemberTasks(userId: string): Promise<TeamMemberTask[]> {
  const select = {
    id: true,
    title: true,
    priority: true,
    taskStatus: true,
    dueDateAt: true,
    createdBy: true,
  } as const;
  const [tasks, accountTasks] = await Promise.all([
    prismadb.tasks.findMany({ where: { user: userId }, select: { ...select, tags: true } }),
    prismadb.crm_Accounts_Tasks.findMany({ where: { user: userId }, select }),
  ]);

  // Tasks created from a lead (manually or automatically) keep the lead id in tags.leadId.
  const leadIdOf = (tags: unknown): string | null => {
    const id = (tags as { leadId?: unknown } | null)?.leadId;
    return typeof id === "string" ? id : null;
  };
  const leadIds = Array.from(
    new Set(tasks.map((t) => leadIdOf(t.tags)).filter((id): id is string => !!id)),
  );
  const creatorIds = Array.from(
    new Set([...tasks, ...accountTasks].map((t) => t.createdBy).filter((id): id is string => !!id)),
  );

  const [leads, creators] = await Promise.all([
    leadIds.length
      ? prismadb.crm_Leads.findMany({
          where: { id: { in: leadIds } },
          select: { id: true, firstName: true, lastName: true, company: true },
        })
      : [],
    creatorIds.length
      ? prismadb.users.findMany({ where: { id: { in: creatorIds } }, select: { id: true, name: true, email: true } })
      : [],
  ]);
  const leadById = new Map(leads.map((l) => [l.id, l]));
  const creatorById = new Map(creators.map((c) => [c.id, c.name || c.email]));

  const build = (t: any, kind: TeamMemberTask["kind"], tags?: unknown): TeamMemberTask => {
    const leadId = leadIdOf(tags);
    const lead = leadId ? leadById.get(leadId) : undefined;
    return {
      id: t.id,
      title: t.title,
      priority: t.priority,
      status: t.taskStatus,
      dueDateAt: t.dueDateAt,
      kind,
      createdByName: t.createdBy ? creatorById.get(t.createdBy) ?? null : null,
      lead: lead
        ? { id: lead.id, name: [lead.firstName, lead.lastName].filter(Boolean).join(" ") || lead.company || "Lead" }
        : null,
    };
  };

  return [
    ...tasks.map((t) => build(t, "task", t.tags)),
    ...accountTasks.map((t) => build(t, "account_task")),
  ].sort((a, b) => (b.dueDateAt?.getTime() ?? 0) - (a.dueDateAt?.getTime() ?? 0));
}

export type TeamMemberMeeting = {
  id: string;
  title: string;
  date: Date;
  status: string;
  outcome: string | null;
};

export async function getTeamMemberMeetings(userId: string): Promise<TeamMemberMeeting[]> {
  return prismadb.crm_Activities.findMany({
    where: meetingWhere(userId),
    select: { id: true, title: true, date: true, status: true, outcome: true },
    orderBy: { date: "desc" },
  });
}

export async function getTeamMemberOverview(userId: string) {
  const leadOwnerIds = [userId, ...(await getSubordinateUserIds(userId))];
  const now = new Date();

  const [leadCount, recentLeads, tasks, meetings, upcomingMeetings] = await Promise.all([
    prismadb.crm_Leads.count({ where: { deletedAt: null, assigned_to: { in: leadOwnerIds } } }),
    prismadb.crm_Leads.findMany({
      where: { deletedAt: null, assigned_to: { in: leadOwnerIds } },
      select: { id: true, firstName: true, lastName: true, company: true, lead_status: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    getTeamMemberTasks(userId),
    prismadb.crm_Activities.count({ where: meetingWhere(userId) }),
    prismadb.crm_Activities.findMany({
      where: { ...meetingWhere(userId), date: { gte: now } },
      select: { id: true, title: true, date: true },
      orderBy: { date: "asc" },
      take: 5,
    }),
  ]);

  const openTasks = tasks.filter((t) => t.status !== "COMPLETE");

  return {
    leadCount,
    recentLeads,
    taskCount: tasks.length,
    openTaskCount: openTasks.length,
    recentTasks: openTasks.slice(0, 5),
    meetingCount: meetings,
    upcomingMeetings,
  };
}
