import { prismadb } from "@/lib/prisma";

/** Lowercase, strip punctuation and company suffixes so "Acme Ltd." matches "ACME Limited". */
export function normaliseBusinessName(name: string | null | undefined): string {
  return (name || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(limited|ltd|llp|plc|inc|co|company|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalisePostcode(pc: string | null | undefined): string {
  return (pc || "").toUpperCase().replace(/\s+/g, "");
}

function postcodeVariants(pc: string | null | undefined): string[] {
  const compact = normalisePostcode(pc);
  if (compact.length < 5) return compact ? [compact] : [];
  return [compact, `${compact.slice(0, -3)} ${compact.slice(-3)}`];
}

const sameName = (a?: string | null, b?: string | null) => {
  const x = (a || "").toLowerCase().replace(/[^a-z]/g, "");
  const y = (b || "").toLowerCase().replace(/[^a-z]/g, "");
  return !!x && x === y;
};

/**
 * Finds the existing lead an assessment belongs to (most leads are already in the CRM).
 * 1. Business name (normalised, exact) + postcode (normalised, exact). This is the primary match.
 *    The email is NOT required: the person may use a different address for the assessment.
 *    If several leads match, prefer one that already has an owner, then one with the same
 *    email, then one with the same contact name, then the most recently updated.
 * 2. Fallback: exact email match (case-insensitive), most recently updated.
 * Returns null when there is no confident match; the caller then creates and postcode-routes a lead.
 */
export async function findLeadForAssessment(input: {
  email?: string | null;
  businessName?: string | null;
  postcode?: string | null;
  contactName?: string | null;
}): Promise<{ id: string; matchedBy: "business_postcode" | "email"; candidates: number } | null> {
  const name = normaliseBusinessName(input.businessName);
  const variants = postcodeVariants(input.postcode);
  const email = input.email?.trim().toLowerCase() || "";

  if (name && variants.length) {
    const candidates = await prismadb.crm_Leads.findMany({
      where: {
        deletedAt: null,
        OR: variants.map((v) => ({ postcode: { equals: v, mode: "insensitive" as const } })),
      },
      select: { id: true, company: true, email: true, firstName: true, lastName: true, assigned_to: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 500,
    });
    const matches = candidates.filter((l) => normaliseBusinessName(l.company) === name);
    if (matches.length) {
      const rank = (l: (typeof matches)[number]) =>
        (l.assigned_to ? 4 : 0) +
        (email && l.email?.toLowerCase() === email ? 2 : 0) +
        (input.contactName && sameName(`${l.firstName || ""} ${l.lastName || ""}`, input.contactName) ? 1 : 0);
      const best = [...matches].sort((a, b) => rank(b) - rank(a))[0]; // sort is stable: ties keep latest updated first
      return { id: best.id, matchedBy: "business_postcode", candidates: matches.length };
    }
  }

  if (email) {
    const byEmail = await prismadb.crm_Leads.findFirst({
      where: { email: { equals: email, mode: "insensitive" }, deletedAt: null },
      orderBy: { updatedAt: "desc" },
      select: { id: true },
    });
    if (byEmail) return { id: byEmail.id, matchedBy: "email", candidates: 1 };
  }

  return null;
}
