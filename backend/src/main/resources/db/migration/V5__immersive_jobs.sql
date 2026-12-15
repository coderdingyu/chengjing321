CREATE TABLE immersive_jobs (
 id VARCHAR(36) PRIMARY KEY, user_id VARCHAR(36) NOT NULL, subject_id VARCHAR(36) NOT NULL,
 kind VARCHAR(16) NOT NULL, request_key VARCHAR(80) NOT NULL, payload MEDIUMTEXT NOT NULL,
 status VARCHAR(20) NOT NULL, error VARCHAR(500) NULL, created_at DATETIME(3) NOT NULL, updated_at DATETIME(3) NOT NULL,
 CONSTRAINT uk_immersive_request UNIQUE(user_id,request_key)
);
CREATE INDEX idx_immersive_jobs_status ON immersive_jobs(status,kind,created_at);
