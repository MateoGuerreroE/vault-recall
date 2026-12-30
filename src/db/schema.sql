CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT NOT NULL UNIQUE,
  project TEXT NOT NULL,
  ticket TEXT,
  branch TEXT,
  repository TEXT,
  session_date DATE NOT NULL,
  topics TEXT[] NOT NULL DEFAULT '{}',
  decisions TEXT[] NOT NULL DEFAULT '{}',
  summary TEXT NOT NULL,
  session_path TEXT NOT NULL,
  files_touched TEXT[] NOT NULL DEFAULT '{}',
  embedding_text TEXT NOT NULL,
  embedding VECTOR(384),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sessions_embedding_idx
  ON sessions USING hnsw (embedding vector_cosine_ops);
