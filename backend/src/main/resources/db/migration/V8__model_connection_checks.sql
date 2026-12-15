-- FR-DEF-04: explicit, account-scoped connection checks; credentials are never stored here.
CREATE TABLE model_connection_checks (
    user_id VARCHAR(36) NOT NULL,
    purpose VARCHAR(16) NOT NULL,
    fingerprint VARCHAR(64) NOT NULL,
    state VARCHAR(16) NOT NULL,
    error_code VARCHAR(80) NOT NULL,
    checked_at DATETIME(3) NOT NULL,
    PRIMARY KEY (user_id, purpose, fingerprint),
    CONSTRAINT fk_model_check_user FOREIGN KEY (user_id) REFERENCES users(id)
);
