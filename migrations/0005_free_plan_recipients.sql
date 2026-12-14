-- Owner decision 2026-12-12: the free plan allows up to 5 verified recipients per form (was 1).
UPDATE plans SET recipients_per_form = 5 WHERE id = 'free';
