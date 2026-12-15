-- FR-DEF-03: query summaries without fetching resumes, transcripts or future questions.
ALTER TABLE coach_documents ADD COLUMN activity_title VARCHAR(512) NOT NULL DEFAULT '';
ALTER TABLE coach_documents ADD COLUMN activity_role VARCHAR(160) NOT NULL DEFAULT '';
ALTER TABLE coach_documents ADD COLUMN activity_status VARCHAR(24) NOT NULL DEFAULT '';
ALTER TABLE coach_documents ADD COLUMN activity_rubric VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE coach_documents ADD COLUMN answer_count INT NOT NULL DEFAULT 0;
ALTER TABLE coach_documents ADD COLUMN assessed_count INT NOT NULL DEFAULT 0;
ALTER TABLE coach_documents ADD COLUMN pending_grade_count INT NOT NULL DEFAULT 0;
ALTER TABLE coach_documents ADD COLUMN failed_grade_count INT NOT NULL DEFAULT 0;
CREATE INDEX idx_coach_history ON coach_documents(user_id, updated_at, id);
CREATE INDEX idx_coach_history_status ON coach_documents(user_id, activity_status, updated_at, id);
