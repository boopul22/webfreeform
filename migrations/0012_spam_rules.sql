-- =============================================================================
-- 0012_spam_rules: per-form spam rules (W1-B, docs/plan/12-full-parity-roadmap.md).
--
-- Additive only. One nullable JSON column; NULL = no rules, today's behaviour. The shape is validated in code
-- (src/server/spamRules.ts): blocked words, emails, email domains, blocked and allowed-only countries, the
-- duplicate filter (window in minutes) and the AI check switch. Duplicate hashes live in KV with a TTL, never here.
-- The older spam_keywords / blocked_emails columns from 0001 stay unused.
-- =============================================================================

ALTER TABLE forms ADD COLUMN spam_rules TEXT CHECK (spam_rules IS NULL OR json_valid(spam_rules));
