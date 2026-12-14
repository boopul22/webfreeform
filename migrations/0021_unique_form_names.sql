-- Form names are unique per account (live forms only), compared without case.
-- Existing duplicates keep the oldest form's name; later ones get " (2)", " (3)"… and, in the rare case that
-- name is taken too, a short id suffix. Then a unique index stops new duplicates, including two saves racing.

UPDATE forms SET name = substr(forms.name, 1, 112) || ' (' || d.rn || ')'
  FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY owner_id, lower(name) ORDER BY created_at, id) AS rn
          FROM forms WHERE deleted_at IS NULL) AS d
 WHERE forms.id = d.id AND d.rn > 1;

UPDATE forms SET name = substr(forms.name, 1, 110) || ' (' || substr(forms.id, -6) || ')'
  FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY owner_id, lower(name) ORDER BY created_at, id) AS rn
          FROM forms WHERE deleted_at IS NULL) AS d
 WHERE forms.id = d.id AND d.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_forms_owner_name ON forms(owner_id, lower(name)) WHERE deleted_at IS NULL;
