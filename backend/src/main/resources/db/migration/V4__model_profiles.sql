CREATE TABLE model_profiles (
 id VARCHAR(36) PRIMARY KEY, user_id VARCHAR(36) NOT NULL,
 name VARCHAR(80) NOT NULL, provider VARCHAR(24) NOT NULL, base_url VARCHAR(500) NOT NULL,
 model VARCHAR(160) NOT NULL, secret_cipher TEXT NOT NULL,
 format_mode VARCHAR(20) NOT NULL, created_at DATETIME(3) NOT NULL,
 CONSTRAINT fk_model_profile_user FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE INDEX idx_model_profile_user ON model_profiles(user_id);
CREATE TABLE model_routes (
 user_id VARCHAR(36) NOT NULL, purpose VARCHAR(20) NOT NULL, profile_id VARCHAR(36) NOT NULL,
 PRIMARY KEY(user_id,purpose)
);
