-- Fab's Foot Initial PostgreSQL Database Schema

CREATE TABLE IF NOT EXISTS competitions (
    id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    country VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS matches (
    id_event VARCHAR(100) PRIMARY KEY,
    competition_id VARCHAR(50) REFERENCES competitions(id),
    home_team VARCHAR(150) NOT NULL,
    away_team VARCHAR(150) NOT NULL,
    date_event DATE NOT NULL,
    str_time VARCHAR(20),
    status VARCHAR(50) DEFAULT 'Not Started',
    home_score INT,
    away_score INT,
    source_name VARCHAR(100),
    source_url TEXT,
    verified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS team_stats (
    team_name VARCHAR(150) PRIMARY KEY,
    played INT DEFAULT 0,
    wins INT DEFAULT 0,
    draws INT DEFAULT 0,
    losses INT DEFAULT 0,
    goals_for INT DEFAULT 0,
    goals_against INT DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS predictions (
    id SERIAL PRIMARY KEY,
    id_event VARCHAR(100) REFERENCES matches(id_event),
    model_name VARCHAR(100) DEFAULT 'FabFoot-Poisson-AI',
    predicted_winner VARCHAR(50),
    confidence INT,
    value_score INT,
    score_exact VARCHAR(20),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id SERIAL PRIMARY KEY,
    source_id VARCHAR(100),
    status VARCHAR(50),
    response_time_ms INT,
    predictions_count INT,
    error_detail TEXT,
    checked_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_matches_date ON matches(date_event);
CREATE INDEX IF NOT EXISTS idx_matches_status ON matches(status);
