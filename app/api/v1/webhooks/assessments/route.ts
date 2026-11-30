import crypto from "crypto";
import { NextResponse } from "next/server";
import { prismadb } from "@/lib/prisma";
import { findLeadForAssessment } from "@/lib/assessments";
import { logOwnershipChange } from "@/lib/ownership";
import { routeByPostcode } from "@/lib/postcode-routing";

/**
 * Receives submissions from the standalone UKRBA assessment app (assessment.ukrba.org).
 *
 * Called twice per submission, keyed by `submission_id`:
 *   event "submitted"  answers + business/contact details. The CRM matches an existing lead
 *                      (business name + postcode, email as support/fallback). If one exists the
 *                      assessment is attached to it and ownership is NEVER changed. If none
 *                      exists a new lead is created and assigned by business postcode.
 *   event "report"     report link, consultant briefing link, outcome and scores (or failed).
 * Both calls are idempotent, so the app can safely retry.
 *
 * Auth: `Authorization: Bearer <ASSESSMENT_WEBHOOK_TOKEN or WIX_WEBHOOK_TOKEN>`. There is deliberately no default token.
 */

const LEAD_TYPE = "5GBP Free Assessment"; // legacy name, still what dashboards and filters key on
const LEAD_SOURCE = "Assessment Website";

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

function authorised(req: Request): boolean | "unconfigured" {
  // ASSESSMENT_WEBHOOK_TOKEN, or the existing WIX_WEBHOOK_TOKEN so the UKRBA Railway project can reuse its
  // current CRM_WEBHOOK_TOKEN. There is deliberately no built-in default token.
  const expected = [process.env.ASSESSMENT_WEBHOOK_TOKEN, process.env.WIX_WEBHOOK_TOKEN]
    .map((t) => t?.trim())
    .filter((t): t is string => !!t);
  if (expected.length === 0) return "unconfigured";
  const header = req.headers.get("authorization");
  const given = Buffer.from(header?.startsWith("Bearer ") ? header.slice(7).trim() : "");
  return expected.some((t) => {
    const b = Buffer.from(t);
    return given.length === b.length && crypto.timingSafeEqual(given, b);
  });
}

export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ message: "Invalid content-type" }, { status: 400 });
  }
  const auth = authorised(req);
  if (auth === "unconfigured") {
    console.error("Neither ASSESSMENT_WEBHOOK_TOKEN nor WIX_WEBHOOK_TOKEN is set; refusing assessment webhook calls.");
    return NextResponse.json({ message: "Endpoint not configured" }, { status: 503 });
  }
  if (!auth) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const submissionId = str(body.submission_id);
    if (!submissionId) return NextResponse.json({ message: "submission_id is required" }, { status: 400 });
    const event = body.event === "report" ? "report" : "submitted";

    let existing = await prismadb.crm_Assessments.findUnique({ where: { submission_id: submissionId } });

    // ---- Report callback -------------------------------------------------------------------
    if (event === "report") {
      const failed = body.report_status === "failed";
      const data = {
        report_status: failed ? "failed" : "ready",
        ...(failed ? {} : { report_url: str(body.report_url), report_ready_at: new Date() }),
        ...(str(body.briefing_url) ? { briefing_url: str(body.briefing_url) } : {}),
        ...(str(body.outcome) ? { outcome: str(body.outcome) } : {}),
        ...(num(body.initial_score) !== null ? { initial_score: num(body.initial_score) } : {}),
        ...(num(body.verified_score) !== null ? { verified_score: num(body.verified_score) } : {}),
        ...(num(body.review_flag_count) !== null ? { review_flag_count: Math.round(num(body.review_flag_count)!) } : {}),
      };
      const a = existing
        ? await prismadb.crm_Assessments.update({ where: { id: existing.id }, data })
        : await prismadb.crm_Assessments.create({
            data: { submission_id: submissionId, assessment_type: "Free Assessment", email: str(body.email), ...data },
          });
      return NextResponse.json({ message: "Report recorded", assessment_id: a.id, lead_id: a.lead_id });
    }

    // ---- Submission ------------------------------------------------------------------------
    const businessName = str(body.business_name);
    const postcode = str(body.postcode);
    const email = str(body.email);
    const contactName = str(body.contact_name);
    if (!businessName || !postcode) {
      return NextResponse.json({ message: "business_name and postcode are required" }, { status: 400 });
    }
    const answers = body.answers && typeof body.answers === "object" ? body.answers : undefined;

    const details = {
      business_name: businessName,
      contact_name: contactName,
      email,
      phone: str(body.phone),
      postcode,
      website: str(body.website),
      referred_by: str(body.referred_by_rd),
      assessment_type: str(body.assessment_type) || "Free Assessment",
      ...(answers ? { answers } : {}),
    };

    let assessment = existing;
    if (existing) {
      assessment = await prismadb.crm_Assessments.update({ where: { id: existing.id }, data: details });
    } else {
      try {
        assessment = await prismadb.crm_Assessments.create({ data: { submission_id: submissionId, ...details } });
      } catch (e: any) {
        if (e?.code !== "P2002") throw e; // concurrent retry created it first
        assessment = await prismadb.crm_Assessments.findUniqueOrThrow({ where: { submission_id: submissionId } });
      }
    }

    // Retry safety: already linked to a lead, nothing more to do.
    if (assessment!.lead_id) {
      return NextResponse.json({ message: "Assessment already linked", assessment_id: assessment!.id, lead_id: assessment!.lead_id, matched_by: "existing" });
    }

    // 1. Match an existing lead. Existing leads keep their owner; this never reassigns.
    const match = await findLeadForAssessment({ email, businessName, postcode, contactName });
    let leadId: string | null = match?.id ?? null;
    let matchedBy: string | null = match?.matchedBy ?? null;
    let created = false;

    if (match) {
      await prismadb.crm_Leads.update({
        where: { id: match.id },
        data: { freeAssessmentAt: new Date() },
      });
      await prismadb.sys_audit_logs.create({
        data: {
          entity_type: "crm_Leads",
          entity_id: match.id,
          field_mutated: "ASSESSMENT_RECEIVED",
          new_value: JSON.stringify({ assessment_id: assessment!.id, matchedBy, candidates: match.candidates }),
        },
      });
    } else {
      // 2. No lead yet: create one and assign it by business postcode.
      const opsDirector = await prismadb.users.findFirst({
        where: { OR: [{ name: { contains: "Operations", mode: "insensitive" } }, { email: { contains: "ops", mode: "insensitive" } }] },
      });
      const routed = await routeByPostcode(postcode, opsDirector?.id ?? null);

      const leadType =
        (await prismadb.crm_Lead_Types.findFirst({ where: { name: LEAD_TYPE } })) ??
        (await prismadb.crm_Lead_Types.create({ data: { name: LEAD_TYPE } }));
      const leadSource = await prismadb.crm_Lead_Sources.upsert({
        where: { name: str(body.lead_source) || LEAD_SOURCE },
        create: { name: str(body.lead_source) || LEAD_SOURCE },
        update: {},
      });

      const parts = (contactName || "").split(/\s+/).filter(Boolean);
      const lead = await prismadb.crm_Leads.create({
        data: {
          v: 1,
          firstName: parts[0] || "",
          lastName: parts.slice(1).join(" ") || "",
          company: businessName,
          email: email || undefined,
          phone: str(body.phone),
          website: str(body.website),
          postcode,
          lead_type_id: leadType.id,
          lead_source_id: leadSource.id,
          assigned_to: routed.ownerId,
          assigned_area_director_id: routed.areaDirectorId,
          assigned_regional_director_id: routed.regionalDirectorId,
          refered_by: str(body.referred_by_rd),
          description: `Free Assessment via assessment.ukrba.org${str(body.job_title) ? `. Contact is ${str(body.job_title)}` : ""}`,
          freeAssessmentAt: new Date(),
        },
      });
      await logOwnershipChange({
        entityType: "lead",
        entityId: lead.id,
        previousOwnerId: null,
        newOwnerId: routed.ownerId,
        areaDirectorId: routed.areaDirectorId,
        regionalDirectorId: routed.regionalDirectorId,
        changedById: null,
        changeReason: `Free Assessment (new lead) - routed by postcode ${postcode}`,
      });
      await prismadb.sys_audit_logs.create({
        data: {
          entity_type: "crm_Leads",
          entity_id: lead.id,
          field_mutated: "ALL",
          new_value: JSON.stringify({ id: lead.id, company: businessName, lead_type: LEAD_TYPE, assessment_id: assessment!.id }),
        },
      });
      leadId = lead.id;
      matchedBy = "created_new_lead";
      created = true;
    }

    await prismadb.crm_Assessments.update({ where: { id: assessment!.id }, data: { lead_id: leadId } });

    return NextResponse.json(
      {
        message: created ? "New lead created and assigned by postcode" : "Assessment attached to existing lead",
        assessment_id: assessment!.id,
        lead_id: leadId,
        matched_by: matchedBy,
        created_lead: created,
      },
      { status: created ? 201 : 200 },
    );
  } catch (error) {
    console.error("Assessments webhook error:", error);
    return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
  }
}
