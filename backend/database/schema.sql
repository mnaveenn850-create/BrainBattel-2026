CREATE DATABASE IF NOT EXISTS brain_battel_2026;
USE brain_battel_2026;

-- Admin accounts
CREATE TABLE admins (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(100) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Competition details
CREATE TABLE competitions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(150) NOT NULL DEFAULT 'BRAIN BATTEL',
    department VARCHAR(150),
    status ENUM('upcoming','active','completed') DEFAULT 'upcoming',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Quiz rounds
CREATE TABLE rounds (
    id INT AUTO_INCREMENT PRIMARY KEY,
    competition_id INT NOT NULL,
    round_number INT NOT NULL,
    round_name VARCHAR(100) NOT NULL,
    difficulty ENUM('Easy','Medium','Hard') NOT NULL,
    total_questions INT DEFAULT 0,
    status ENUM('locked','active','completed') DEFAULT 'locked',
    FOREIGN KEY (competition_id) REFERENCES competitions(id)
);

-- Registered teams
CREATE TABLE teams (
    id INT AUTO_INCREMENT PRIMARY KEY,
    competition_id INT NOT NULL,
    team_code VARCHAR(30) UNIQUE NOT NULL,
    team_name VARCHAR(150) NOT NULL,
    total_score INT DEFAULT 0,
    questions_answered INT DEFAULT 0,
    is_qualified BOOLEAN DEFAULT TRUE,
    eliminated_after_round INT DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (competition_id) REFERENCES competitions(id)
);

-- Team members
CREATE TABLE team_members (
    id INT AUTO_INCREMENT PRIMARY KEY,
    team_id INT NOT NULL,
    member_name VARCHAR(150) NOT NULL,
    member_number INT NOT NULL,
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
);

-- Quiz questions
CREATE TABLE questions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    round_id INT NOT NULL,
    question_number INT NOT NULL,
    question_text TEXT NOT NULL,
    option_a TEXT,
    option_b TEXT,
    option_c TEXT,
    option_d TEXT,
    correct_answer TEXT,
    marks INT DEFAULT 5,
    FOREIGN KEY (round_id) REFERENCES rounds(id) ON DELETE CASCADE
);

-- Score history
CREATE TABLE score_records (
    id INT AUTO_INCREMENT PRIMARY KEY,
    team_id INT NOT NULL,
    round_id INT NOT NULL,
    question_id INT,
    marks_awarded INT DEFAULT 0,
    result ENUM('correct','incorrect','unanswered') DEFAULT 'unanswered',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (team_id) REFERENCES teams(id),
    FOREIGN KEY (round_id) REFERENCES rounds(id),
    FOREIGN KEY (question_id) REFERENCES questions(id)
);

-- Default competition
INSERT INTO competitions (title, department, status)
VALUES ('BRAIN BATTEL 2026', 'Department of Computer Application', 'upcoming');

-- Default rounds
INSERT INTO rounds
(competition_id, round_number, round_name, difficulty, total_questions, status)
VALUES
(1, 1, 'Round 1', 'Easy', 20, 'active'),
(1, 2, 'Round 2', 'Medium', 15, 'locked'),
(1, 3, 'Round 3', 'Hard', 10, 'locked');
