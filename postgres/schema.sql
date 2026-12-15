-- Generated from src/lib/db-schema.ts; no credentials or user data.



    -- 1. users
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      is_banned INTEGER NOT NULL DEFAULT 0 CHECK (is_banned IN (0, 1)),
      banned_at TEXT,
      ban_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
      updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    -- Server sessions
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    -- 2. user_settings
    CREATE TABLE IF NOT EXISTS user_settings (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      ai_provider TEXT NOT NULL DEFAULT 'gemini',
      ai_model TEXT NOT NULL DEFAULT 'gemini-3.5-flash-lite',
      encrypted_api_key TEXT,
      custom_base_url TEXT,
      theme TEXT NOT NULL DEFAULT 'light',
      daily_reminder INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    -- 3. study_projects
    CREATE TABLE IF NOT EXISTS study_projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      description TEXT DEFAULT '',
      start_date TEXT NOT NULL,
      deadline TEXT NOT NULL,
      hours_per_day REAL NOT NULL DEFAULT 2.0,
      knowledge_level TEXT NOT NULL DEFAULT 'Beginner',
      off_days_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'draft',
      analysis_json TEXT,
      warning_message TEXT,
      created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
      updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    -- 4. documents
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      storage_path TEXT NOT NULL,
      file_data BYTEA,
      status TEXT NOT NULL DEFAULT 'uploaded',
      extracted_text TEXT,
      structure_json TEXT,
      page_count INTEGER DEFAULT 0,
      word_count INTEGER DEFAULT 0,
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    -- 5. document_chunks
    CREATE TABLE IF NOT EXISTS document_chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
      chunk_index INTEGER NOT NULL,
      section_title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      token_estimate INTEGER NOT NULL DEFAULT 0,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    -- 6. study_plans
    CREATE TABLE IF NOT EXISTS study_plans (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
      version INTEGER NOT NULL DEFAULT 1,
      total_days INTEGER NOT NULL,
      available_study_days INTEGER NOT NULL,
      total_estimated_hours REAL NOT NULL DEFAULT 0,
      feasibility_status TEXT NOT NULL DEFAULT 'feasible',
      feasibility_note TEXT DEFAULT '',
      summary TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    -- 7. study_days
    CREATE TABLE IF NOT EXISTS study_days (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
      day_number INTEGER NOT NULL,
      study_date TEXT NOT NULL,
      title TEXT NOT NULL,
      day_type TEXT NOT NULL DEFAULT 'learning',
      topics_json TEXT NOT NULL DEFAULT '[]',
      objectives_json TEXT NOT NULL DEFAULT '[]',
      estimated_hours REAL NOT NULL DEFAULT 2.0,
      difficulty TEXT NOT NULL DEFAULT 'intermediate',
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'not_started',
      source_chunk_ids_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    -- 8. lessons
    CREATE TABLE IF NOT EXISTS lessons (
      id TEXT PRIMARY KEY,
      study_day_id TEXT UNIQUE NOT NULL REFERENCES study_days(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      objectives_json TEXT NOT NULL DEFAULT '[]',
      key_points_json TEXT NOT NULL DEFAULT '[]',
      detailed_sections_json TEXT NOT NULL DEFAULT '[]',
      key_concepts_json TEXT NOT NULL DEFAULT '[]',
      examples_json TEXT NOT NULL DEFAULT '[]',
      takeaways_json TEXT NOT NULL DEFAULT '[]',
      summary TEXT NOT NULL DEFAULT '',
      external_notes_json TEXT NOT NULL DEFAULT '[]',
      bookmarks_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
      updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    -- 9. quizzes
    CREATE TABLE IF NOT EXISTS quizzes (
      id TEXT PRIMARY KEY,
      lesson_id TEXT REFERENCES lessons(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      quiz_type TEXT NOT NULL DEFAULT 'lesson',
      total_questions INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    -- 10. quiz_questions
    CREATE TABLE IF NOT EXISTS quiz_questions (
      id TEXT PRIMARY KEY,
      quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
      question_index INTEGER NOT NULL,
      question_type TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      topic_tag TEXT NOT NULL DEFAULT '',
      question_text TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '[]',
      correct_answer TEXT NOT NULL,
      explanation TEXT NOT NULL
    );

    -- 11. quiz_attempts
    CREATE TABLE IF NOT EXISTS quiz_attempts (
      id TEXT PRIMARY KEY,
      quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
      answers_json TEXT NOT NULL DEFAULT '{}',
      results_json TEXT NOT NULL DEFAULT '[]',
      score REAL NOT NULL DEFAULT 0,
      max_score REAL NOT NULL DEFAULT 100,
      weak_topics_json TEXT NOT NULL DEFAULT '[]',
      feedback TEXT DEFAULT '',
      completed_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    -- 12. learning_progress
    CREATE TABLE IF NOT EXISTS learning_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
      study_day_id TEXT REFERENCES study_days(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL,
      minutes_spent INTEGER NOT NULL DEFAULT 0,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      recorded_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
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
  
    CREATE TABLE IF NOT EXISTS admin_actions (
      id TEXT PRIMARY KEY,
      admin_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      target_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL CHECK (action IN ('ban', 'unban')),
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );
    CREATE INDEX IF NOT EXISTS idx_admin_actions_created ON admin_actions(created_at);

