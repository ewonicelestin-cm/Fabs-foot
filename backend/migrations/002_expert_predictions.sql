CREATE TABLE IF NOT EXISTS expert_predictions (
    id BIGSERIAL PRIMARY KEY,
    source_name VARCHAR(200) NOT NULL,
    source_url TEXT NOT NULL,
    match_id VARCHAR(100) NOT NULL DEFAULT '',
    home_team VARCHAR(150) NOT NULL,
    away_team VARCHAR(150) NOT NULL,
    market VARCHAR(150) NOT NULL,
    choice VARCHAR(250) NOT NULL,
    published_at TIMESTAMPTZ NOT NULL,
    confidence NUMERIC(5, 2),
    odds NUMERIC(8, 3),
    analysis TEXT,
    received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (source_name, match_id, home_team, away_team, market, published_at)
);

CREATE INDEX IF NOT EXISTS idx_expert_predictions_match
    ON expert_predictions (match_id, home_team, away_team);
CREATE INDEX IF NOT EXISTS idx_expert_predictions_published_at
    ON expert_predictions (published_at DESC);
