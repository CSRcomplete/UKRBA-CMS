import Link from "next/link";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { ArrowLeft } from "lucide-react";

import Container from "../../../../components/ui/Container";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  getViewableTeamMember,
  getTeamMemberTasks,
  getTeamMemberMeetings,
} from "@/actions/crm/team/get-team-member-overview";

// Same wording as the Tasks section so both pages read the same.
const TASK_STATUS_LABELS: Record<string, string> = {
  PENDING: "Assigned",
  ACTIVE: "In Progress",
  COMPLETE: "Complete",
};

interface Props {
  params: Promise<{ userId: string; section: string }>;
}

const TeamMemberSectionPage = async ({ params }: Props) => {
  const { userId, section } = await params;
  if (section !== "tasks" && section !== "meetings") notFound();

  const member = await getViewableTeamMember(userId);
  if (!member) notFound();

  const displayName = member.name || member.email;
  const back = (
    <Link href={`/crm/team/${userId}`} className="mb-4 inline-flex items-center gap-1 text-sm text-primary hover:underline">
      <ArrowLeft className="h-4 w-4" /> Back to {displayName}
    </Link>
  );

  if (section === "tasks") {
    const tasks = await getTeamMemberTasks(userId);
    return (
      <Container title={`${displayName}'s Tasks`} description={`${tasks.length} task(s) assigned to ${displayName}.`}>
        {back}
        <Card>
          <CardContent className="p-0">
            {tasks.length === 0 ? (
              <p className="p-6 text-center text-muted-foreground">No tasks assigned.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="p-3 font-medium">Task</th>
                    <th className="p-3 font-medium">Lead</th>
                    <th className="p-3 font-medium">Created by</th>
                    <th className="p-3 font-medium">Priority</th>
                    <th className="p-3 font-medium">Status</th>
                    <th className="p-3 font-medium">Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tasks.map((t) => (
                    <tr key={`${t.kind}-${t.id}`}>
                      <td className="p-3 font-medium">{t.title}</td>
                      <td className="p-3">
                        {t.lead ? (
                          <Link href={`/crm/leads/${t.lead.id}`} className="text-primary hover:underline">
                            {t.lead.name}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="p-3 text-muted-foreground">{t.createdByName ?? "—"}</td>
                      <td className="p-3 capitalize">{t.priority}</td>
                      <td className="p-3"><Badge variant="secondary">{t.status ? TASK_STATUS_LABELS[t.status] ?? t.status : "—"}</Badge></td>
                      <td className="p-3 text-muted-foreground">
                        {t.dueDateAt ? format(new Date(t.dueDateAt), "d MMM yyyy") : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </Container>
    );
  }

  const meetings = await getTeamMemberMeetings(userId);
  const now = Date.now();
  const upcoming = meetings.filter((m) => new Date(m.date).getTime() >= now && m.status !== "cancelled").reverse();
  const past = meetings.filter((m) => !upcoming.includes(m));

  const renderGroup = (title: string, rows: typeof meetings) => (
    <Card>
      <CardContent className="p-0">
        <h2 className="border-b p-3 font-semibold">{title} ({rows.length})</h2>
        {rows.length === 0 ? (
          <p className="p-6 text-center text-muted-foreground">None.</p>
        ) : (
          <ul className="divide-y text-sm">
            {rows.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div>
                  <p className="font-medium">{m.title}</p>
                  {m.outcome && <p className="text-xs text-muted-foreground">Outcome: {m.outcome}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">{m.status}</Badge>
                  <span className="text-xs text-muted-foreground">{format(new Date(m.date), "d MMM yyyy, HH:mm")}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );

  return (
    <Container title={`${displayName}'s Meetings`} description={`Meetings ${displayName} has taken or will take.`}>
      {back}
      <div className="space-y-4">
        {renderGroup("Upcoming", upcoming)}
        {renderGroup("Past", past)}
      </div>
    </Container>
  );
};

export default TeamMemberSectionPage;
