ALTER TABLE users ADD COLUMN auth_version INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE account_tokens (
 token_hash VARCHAR(64) PRIMARY KEY, user_id VARCHAR(36) NOT NULL,
 purpose VARCHAR(20) NOT NULL, expires_at DATETIME(3) NOT NULL,
 created_at DATETIME(3) NOT NULL,
 CONSTRAINT fk_account_token_user FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE TABLE coach_jobs (
 id VARCHAR(36) PRIMARY KEY, user_id VARCHAR(36) NOT NULL, subject_id VARCHAR(36) NOT NULL,
 kind VARCHAR(24) NOT NULL, request_key VARCHAR(80) NOT NULL, payload MEDIUMTEXT NOT NULL,
 status VARCHAR(24) NOT NULL, result MEDIUMTEXT NULL, error VARCHAR(500) NULL,
 created_at DATETIME(3) NOT NULL, updated_at DATETIME(3) NOT NULL,
 CONSTRAINT uk_coach_job_request UNIQUE(user_id, request_key),
 CONSTRAINT fk_coach_job_user FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE INDEX idx_jobs_status ON coach_jobs(status, updated_at);
CREATE TABLE daily_usage (
 user_id VARCHAR(36) NOT NULL, usage_day VARCHAR(10) NOT NULL, units INT NOT NULL,
 PRIMARY KEY(user_id, usage_day)
);
