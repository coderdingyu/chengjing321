CREATE TABLE users (
    id VARCHAR(36) PRIMARY KEY,
    email VARCHAR(190) NOT NULL UNIQUE,
    password_hash VARCHAR(120) NOT NULL,
    display_name VARCHAR(80) NOT NULL,
    created_at DATETIME(3) NOT NULL
);

CREATE TABLE user_roles (
    user_id VARCHAR(36) NOT NULL,
    role VARCHAR(32) NOT NULL,
    PRIMARY KEY (user_id, role),
    CONSTRAINT fk_user_roles_user FOREIGN KEY (user_id) REFERENCES users (id)
);

CREATE TABLE consent_records (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    mode VARCHAR(32) NOT NULL,
    version VARCHAR(40) NOT NULL,
    mic_ok TINYINT NOT NULL,
    camera_ok TINYINT NOT NULL,
    transcript_ok TINYINT NOT NULL,
    metrics_ok TINYINT NOT NULL,
    recording_ok TINYINT NOT NULL,
    created_at DATETIME(3) NOT NULL,
    revoked_at DATETIME(3) NULL,
    CONSTRAINT fk_consent_user FOREIGN KEY (user_id) REFERENCES users (id)
);

CREATE INDEX idx_consent_user_mode ON consent_records (user_id, mode, created_at);

CREATE TABLE resumes (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    filename VARCHAR(255) NOT NULL,
    raw_text MEDIUMTEXT NOT NULL,
    profile_json TEXT NULL,
    created_at DATETIME(3) NOT NULL,
    CONSTRAINT fk_resume_user FOREIGN KEY (user_id) REFERENCES users (id)
);

CREATE TABLE job_roles (
    id VARCHAR(36) PRIMARY KEY,
    owner_id VARCHAR(36) NOT NULL,
    title VARCHAR(160) NOT NULL,
    level VARCHAR(40) NOT NULL,
    jd MEDIUMTEXT NOT NULL,
    duration_minutes INT NOT NULL,
    pass_line DECIMAL(5,2) NOT NULL DEFAULT 70.00,
    created_at DATETIME(3) NOT NULL,
    CONSTRAINT fk_job_owner FOREIGN KEY (owner_id) REFERENCES users (id)
);

CREATE TABLE competencies (
    id VARCHAR(36) PRIMARY KEY,
    job_role_id VARCHAR(36) NOT NULL,
    code VARCHAR(40) NOT NULL,
    name VARCHAR(80) NOT NULL,
    definition TEXT NOT NULL,
    weight DECIMAL(5,2) NOT NULL,
    bars_1 TEXT NOT NULL,
    bars_3 TEXT NOT NULL,
    bars_5 TEXT NOT NULL,
    coverage_target INT NOT NULL DEFAULT 1,
    CONSTRAINT fk_comp_job FOREIGN KEY (job_role_id) REFERENCES job_roles (id)
);

CREATE TABLE interviews (
    id VARCHAR(36) PRIMARY KEY,
    candidate_id VARCHAR(36) NOT NULL,
    job_role_id VARCHAR(36) NULL,
    resume_id VARCHAR(36) NULL,
    mode VARCHAR(32) NOT NULL,
    status VARCHAR(32) NOT NULL,
    stage VARCHAR(32) NOT NULL,
    target_title VARCHAR(160) NULL,
    target_jd MEDIUMTEXT NULL,
    started_at DATETIME(3) NULL,
    ended_at DATETIME(3) NULL,
    restore_deadline DATETIME(3) NULL,
    degraded_flags_json TEXT NULL,
    baseline_json TEXT NULL,
    created_at DATETIME(3) NOT NULL,
    CONSTRAINT fk_iv_candidate FOREIGN KEY (candidate_id) REFERENCES users (id),
    CONSTRAINT fk_iv_job FOREIGN KEY (job_role_id) REFERENCES job_roles (id),
    CONSTRAINT fk_iv_resume FOREIGN KEY (resume_id) REFERENCES resumes (id)
);

CREATE INDEX idx_iv_candidate ON interviews (candidate_id, created_at);
CREATE INDEX idx_iv_job ON interviews (job_role_id, status);

CREATE TABLE questions (
    id VARCHAR(36) PRIMARY KEY,
    interview_id VARCHAR(36) NOT NULL,
    competency_id VARCHAR(36) NULL,
    seq INT NOT NULL,
    qtype VARCHAR(32) NOT NULL,
    prompt TEXT NOT NULL,
    bars_snapshot_json TEXT NULL,
    CONSTRAINT fk_q_iv FOREIGN KEY (interview_id) REFERENCES interviews (id)
);

CREATE TABLE answer_turns (
    id VARCHAR(36) PRIMARY KEY,
    interview_id VARCHAR(36) NOT NULL,
    question_id VARCHAR(36) NOT NULL,
    turn_no INT NOT NULL,
    speaker VARCHAR(16) NOT NULL,
    text MEDIUMTEXT NOT NULL,
    started_ms BIGINT NOT NULL,
    ended_ms BIGINT NOT NULL,
    CONSTRAINT fk_turn_iv FOREIGN KEY (interview_id) REFERENCES interviews (id),
    CONSTRAINT fk_turn_q FOREIGN KEY (question_id) REFERENCES questions (id)
);

CREATE TABLE session_events (
    id VARCHAR(36) PRIMARY KEY,
    interview_id VARCHAR(36) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    payload_json TEXT NOT NULL,
    created_at DATETIME(3) NOT NULL,
    CONSTRAINT fk_ev_iv FOREIGN KEY (interview_id) REFERENCES interviews (id)
);

CREATE TABLE score_ledgers (
    id VARCHAR(36) PRIMARY KEY,
    interview_id VARCHAR(36) NOT NULL,
    kind VARCHAR(16) NOT NULL,
    total DECIMAL(6,2) NULL,
    created_at DATETIME(3) NOT NULL,
    CONSTRAINT fk_led_iv FOREIGN KEY (interview_id) REFERENCES interviews (id),
    CONSTRAINT uk_led UNIQUE (interview_id, kind)
);

CREATE TABLE score_items (
    id VARCHAR(36) PRIMARY KEY,
    ledger_id VARCHAR(36) NOT NULL,
    competency_id VARCHAR(36) NULL,
    dimension VARCHAR(32) NOT NULL,
    score DECIMAL(5,2) NULL,
    rationale TEXT NULL,
    status VARCHAR(24) NOT NULL,
    model_score DECIMAL(5,2) NULL,
    override_score DECIMAL(5,2) NULL,
    override_reason TEXT NULL,
    CONSTRAINT fk_item_led FOREIGN KEY (ledger_id) REFERENCES score_ledgers (id)
);

CREATE TABLE evidence_refs (
    id VARCHAR(36) PRIMARY KEY,
    score_item_id VARCHAR(36) NOT NULL,
    start_ms BIGINT NOT NULL,
    end_ms BIGINT NOT NULL,
    source VARCHAR(24) NOT NULL,
    quote TEXT NOT NULL,
    signal_name VARCHAR(40) NULL,
    CONSTRAINT fk_evi_item FOREIGN KEY (score_item_id) REFERENCES score_items (id)
);

CREATE TABLE audit_logs (
    id VARCHAR(36) PRIMARY KEY,
    actor_id VARCHAR(36) NULL,
    action VARCHAR(64) NOT NULL,
    target_type VARCHAR(40) NOT NULL,
    target_id VARCHAR(36) NOT NULL,
    detail_json TEXT NULL,
    created_at DATETIME(3) NOT NULL
);

CREATE INDEX idx_audit_target ON audit_logs (target_type, target_id);

CREATE TABLE share_links (
    id VARCHAR(36) PRIMARY KEY,
    interview_id VARCHAR(36) NOT NULL,
    token VARCHAR(80) NOT NULL UNIQUE,
    scope VARCHAR(40) NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    created_by VARCHAR(36) NOT NULL,
    CONSTRAINT fk_share_iv FOREIGN KEY (interview_id) REFERENCES interviews (id)
);

CREATE TABLE shortlist_items (
    id VARCHAR(36) PRIMARY KEY,
    job_role_id VARCHAR(36) NOT NULL,
    interview_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    CONSTRAINT uk_short UNIQUE (job_role_id, interview_id)
);

CREATE TABLE token_blacklist (
    jti VARCHAR(80) PRIMARY KEY,
    expires_at DATETIME(3) NOT NULL
);
