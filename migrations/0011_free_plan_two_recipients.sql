-- Owner decision 2026-12-13: the free plan allows up to 2 verified recipients per form (was 5). Pro stays at 5.
-- Enforced when a form's recipients are saved; no live form had more than 2 when this ran.
UPDATE plans SET recipients_per_form = 2 WHERE id = 'free';
