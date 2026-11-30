-- Outcome, scores and consultant briefing link sent by the standalone assessment app.
ALTER TABLE "crm_Assessments" ADD COLUMN "briefing_url" TEXT,
ADD COLUMN "outcome" TEXT,
ADD COLUMN "initial_score" DOUBLE PRECISION,
ADD COLUMN "verified_score" DOUBLE PRECISION,
ADD COLUMN "review_flag_count" INTEGER;
