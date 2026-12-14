-- One-time correction: forms.submission_count / spam_count could drift from the stored rows when a move or
-- delete failed between two statements (now a single batch that recounts). Recount every form from its rows.
UPDATE forms SET
  submission_count = (SELECT COUNT(*) FROM submissions s WHERE s.form_id = forms.id AND s.is_spam = 0),
  spam_count       = (SELECT COUNT(*) FROM submissions s WHERE s.form_id = forms.id AND s.is_spam = 1);
