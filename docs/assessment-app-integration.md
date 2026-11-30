# Standalone assessment app (assessment.ukrba.org)

The free assessment now runs outside Wix as its own Railway app. Full contract, env vars, deploy and DNS steps live in that
app's README (`C:\Users\Cybertronia\Documents\UKRBA Assessment\README.md`).

CRM side:

- `POST /api/v1/webhooks/assessments` (Bearer `ASSESSMENT_WEBHOOK_TOKEN`, no default; 503 if unset). Events `submitted` and `report`.
- Matching (`lib/assessments.ts`): normalised business name + postcode first, email only as a tie-breaker or fallback.
  A match attaches the assessment to the existing lead and never changes its owner. No match creates a `5GBP Free Assessment` lead
  routed by business postcode (`routeByPostcode`).
- `crm_Assessments` gained `briefing_url`, `outcome`, `initial_score`, `verified_score`, `review_flag_count`
  (migration `20261130120000_assessment_outcome_fields`).
- The old `wix-assessments` webhook still works and now uses the same matching.
