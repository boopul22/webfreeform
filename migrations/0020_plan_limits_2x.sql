-- =============================================================================
-- 0020_plan_limits_2x: no "early access" phase (owner decision 2026-12-14).
--
-- Monthly submissions are at least 2x Web3Forms' plans (web3forms.com/llms.txt, read 14 Dec 2026:
-- Free 250, Pro 10,000, Agency 20,000): Free 500 (unchanged), Pro 20,000, Agency 50,000 (unchanged).
-- Free keeps every feature; the feature gates live in src/server/app/features.ts. The legacy `features` JSON on
-- each row is not read by the code; it is updated so it no longer says Free lacks integrations, uploads or the API.
-- =============================================================================

UPDATE plans SET monthly_submissions = 20000 WHERE id = 'pro';
UPDATE plans SET features = '{"turnstile":true,"webhooks":true,"uploads":true,"csv":true,"allowlist":true,"integrations":true,"api":true,"autoresponder":true}'
 WHERE id = 'free';
