CREATE TABLE coach_documents (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    kind VARCHAR(24) NOT NULL,
    payload MEDIUMTEXT NOT NULL,
    version BIGINT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    CONSTRAINT fk_coach_user FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX idx_coach_owner_kind ON coach_documents(user_id, kind, updated_at);
