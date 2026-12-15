-- AI Study Planner - Complete PostgreSQL Schema for Supabase
-- Includes all 12 core tables with foreign keys, constraints, and indexes

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. user_settings
CREATE TABLE IF NOT EXISTS user_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ai_provider TEXT NOT NULL DEFAULT 'gemini',
  ai_model TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
  encrypted_api_key TEXT,
  custom_base_url TEXT,
  theme TEXT NOT NULL DEFAULT 'light',
  daily_reminder BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. study_projects
CREATE TABLE IF NOT EXISTS study_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  description TEXT DEFAULT '',
  start_date DATE NOT NULL,
  deadline DATE NOT NULL,
  hours_per_day NUMERIC(4,2) NOT NULL DEFAULT 2.0,
  knowledge_level TEXT NOT NULL CHECK (knowledge_level IN ('Beginner', 'Intermediate', 'Advanced')),
  off_days_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft',
  analysis_json JSONB,
  warning_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. documents
CREATE TABLE IF NOT EXISTS documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  storage_path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'uploaded',
  extracted_text TEXT,
  structure_json JSONB,
  page_count INTEGER DEFAULT 0,
  word_count INTEGER DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. document_chunks
CREATE TABLE IF NOT EXISTS document_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  section_title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  token_estimate INTEGER NOT NULL DEFAULT 0,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. study_plans
CREATE TABLE IF NOT EXISTS study_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1,
  total_days INTEGER NOT NULL,
  available_study_days INTEGER NOT NULL,
  total_estimated_hours NUMERIC(6,2) NOT NULL DEFAULT 0,
  feasibility_status TEXT NOT NULL DEFAULT 'feasible',
  feasibility_note TEXT DEFAULT '',
  summary TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. study_days
CREATE TABLE IF NOT EXISTS study_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  day_number INTEGER NOT NULL,
  study_date DATE NOT NULL,
  title TEXT NOT NULL,
  day_type TEXT NOT NULL DEFAULT 'learning' CHECK (day_type IN ('learning', 'review', 'exam', 'final_review')),
  topics_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  objectives_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  estimated_hours NUMERIC(4,2) NOT NULL DEFAULT 2.0,
  difficulty TEXT NOT NULL DEFAULT 'intermediate' CHECK (difficulty IN ('basic', 'intermediate', 'advanced')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
  status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'completed')),
  source_chunk_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. lessons
CREATE TABLE IF NOT EXISTS lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  study_day_id UUID UNIQUE NOT NULL REFERENCES study_days(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  objectives_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  key_points_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  detailed_sections_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  key_concepts_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  examples_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  takeaways_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  summary TEXT NOT NULL DEFAULT '',
  external_notes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  bookmarks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. quizzes
CREATE TABLE IF NOT EXISTS quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id UUID REFERENCES lessons(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  quiz_type TEXT NOT NULL DEFAULT 'lesson' CHECK (quiz_type IN ('lesson', 'comprehensive')),
  total_questions INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. quiz_questions
CREATE TABLE IF NOT EXISTS quiz_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  question_index INTEGER NOT NULL,
  question_type TEXT NOT NULL CHECK (question_type IN ('multiple_choice', 'true_false', 'short_answer', 'fill_blank')),
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  topic_tag TEXT NOT NULL DEFAULT '',
  question_text TEXT NOT NULL,
  options_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  correct_answer TEXT NOT NULL,
  explanation TEXT NOT NULL
);

-- 11. quiz_attempts
CREATE TABLE IF NOT EXISTS quiz_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  answers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  results_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  score NUMERIC(5,2) NOT NULL DEFAULT 0,
  max_score NUMERIC(5,2) NOT NULL DEFAULT 100,
  weak_topics_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  feedback TEXT DEFAULT '',
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. learning_progress
CREATE TABLE IF NOT EXISTS learning_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  study_day_id UUID REFERENCES study_days(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  minutes_spent INTEGER NOT NULL DEFAULT 0,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_projects_user ON study_projects(user_id);
CREATE INDEX IF NOT EXISTS idx_documents_project ON documents(project_id);
CREATE INDEX IF NOT EXISTS idx_chunks_document ON document_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_chunks_project ON document_chunks(project_id);
CREATE INDEX IF NOT EXISTS idx_plans_project ON study_plans(project_id);
CREATE INDEX IF NOT EXISTS idx_days_plan ON study_days(plan_id);
CREATE INDEX IF NOT EXISTS idx_lessons_day ON lessons(study_day_id);
CREATE INDEX IF NOT EXISTS idx_quizzes_project ON quizzes(project_id);
CREATE INDEX IF NOT EXISTS idx_attempts_user ON quiz_attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_progress_user ON learning_progress(user_id);
