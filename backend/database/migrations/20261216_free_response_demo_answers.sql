-- Back up the database, then run this once against brain_battel_2026.
-- Widening the answer column preserves existing A/B/C/D values.
ALTER TABLE demo_questions
    MODIFY COLUMN correct_answer TEXT NOT NULL;

CREATE TABLE IF NOT EXISTS team_question_scores (
    question_id INT NOT NULL PRIMARY KEY,
    team_id INT NOT NULL,
    round_number TINYINT UNSIGNED NOT NULL,
    marks INT NOT NULL DEFAULT 5,
    awarded TINYINT(1) NOT NULL DEFAULT 1,
    KEY idx_team_question_scores_team_round (team_id, round_number)
);
