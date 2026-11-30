import Link from "next/link";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { Users, CheckSquare, Video, ArrowRight } from "lucide-react";

import Container from "../../../components/ui/Container";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getViewableTeamMember, getTeamMemberOverview } from "@/actions/crm/team/get-team-member-overview";

interface Props {
  params: Promise<{ userId: string }>;
}

const ROLE_LABELS: Record<string, string> = {
  regional_director: "Regional Director",
  area_director: "Area Director",
  channel_partner: "Channel Partner",
};

function ModuleBox({
  href,
  icon: Icon,
  title,
  count,
  subtitle,
  empty,
  children,
}: {
  href: string;
  icon: React.ElementType;
  title: string;
  count: number;
  subtitle: string;
  empty: string;
  children?: React.ReactNode;
}) {
  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-2">
        <Link href={href} className="group flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <Icon className="h-4 w-4 text-primary" />
            {title}
          </CardTitle>
          <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-1" />
        </Link>
        <Link href={href} className="block pt-2">
          <span className="text-3xl font-bold">{count}</span>
          <span className="ml-2 text-xs text-muted-foreground">{subtitle}</span>
        </Link>
      </CardHeader>
      <CardContent className="flex-1 space-y-2 text-sm">
        {children ?? <p className="text-muted-foreground">{empty}</p>}
        <Link href={href} className="inline-block pt-2 text-xs font-semibold text-primary hover:underline">
          View all
        </Link>
      </CardContent>
    </Card>
  );
}

const TeamMemberPage = async ({ params }: Props) => {
  const { userId } = await params;

  const member = await getViewableTeamMember(userId);
  if (!member) notFound();

  const overview = await getTeamMemberOverview(userId);
  const displayName = member.name || member.email;
  const roleLabel = member.role ? ROLE_LABELS[member.role] ?? member.role.replace(/_/g, " ") : "";

  return (
    <Container title={displayName} description={`${roleLabel} · ${member.email}`}>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <ModuleBox
          href={`/crm/leads/team/${userId}`}
          icon={Users}
          title="Leads"
          count={overview.leadCount}
          subtitle="assigned (incl. their team)"
          empty="No leads assigned."
        >
          {overview.recentLeads.length > 0 && (
            <ul className="space-y-1">
              {overview.recentLeads.map((l) => (
                <li key={l.id} className="flex justify-between gap-2">
                  <Link href={`/crm/leads/${l.id}`} className="truncate text-primary hover:underline">
                    {[l.firstName, l.lastName].filter(Boolean).join(" ") || l.company || "Lead"}
                  </Link>
                  <span className="shrink-0 text-xs text-muted-foreground">{l.lead_status?.name ?? ""}</span>
                </li>
              ))}
            </ul>
          )}
        </ModuleBox>

        <ModuleBox
          href={`/crm/team/${userId}/tasks`}
          icon={CheckSquare}
          title="Tasks"
          count={overview.openTaskCount}
          subtitle={`open of ${overview.taskCount} total`}
          empty="No open tasks."
        >
          {overview.recentTasks.length > 0 && (
            <ul className="space-y-1">
              {overview.recentTasks.map((t) => (
                <li key={t.id} className="flex justify-between gap-2">
                  <span className="truncate">
                    {t.title}
                    {t.lead && (
                      <>
                        {" · "}
                        <Link href={`/crm/leads/${t.lead.id}`} className="text-primary hover:underline">
                          {t.lead.name}
                        </Link>
                      </>
                    )}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {t.dueDateAt ? format(new Date(t.dueDateAt), "d MMM") : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ModuleBox>

        <ModuleBox
          href={`/crm/team/${userId}/meetings`}
          icon={Video}
          title="Meetings"
          count={overview.meetingCount}
          subtitle={`total · ${overview.upcomingMeetings.length} upcoming`}
          empty="No meetings yet."
        >
          {overview.upcomingMeetings.length > 0 && (
            <ul className="space-y-1">
              {overview.upcomingMeetings.map((m) => (
                <li key={m.id} className="flex justify-between gap-2">
                  <span className="truncate">{m.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {format(new Date(m.date), "d MMM, HH:mm")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ModuleBox>
      </div>
    </Container>
  );
};

export default TeamMemberPage;
