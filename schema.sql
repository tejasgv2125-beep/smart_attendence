-- ============================================================
--  Smart Attendance System — MySQL Schema
--  File: database/schema.sql
--  Run: mysql -u root -p < schema.sql
-- ============================================================

CREATE DATABASE IF NOT EXISTS smart_attendance
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE smart_attendance;

-- ─── Students Table ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS students (
  id           INT          AUTO_INCREMENT PRIMARY KEY,
  student_id   VARCHAR(20)  UNIQUE NOT NULL COMMENT 'e.g. STU001',
  name         VARCHAR(100) NOT NULL,
  email        VARCHAR(120),
  department   VARCHAR(80),
  photo_path   VARCHAR(255) COMMENT 'Path to face dataset folder',
  enrolled_at  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_student_id (student_id)
) ENGINE=InnoDB;

-- ─── Attendance Table ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS attendance (
  id           INT          AUTO_INCREMENT PRIMARY KEY,
  student_id   VARCHAR(20)  NOT NULL,
  student_name VARCHAR(100),
  date         DATE         NOT NULL,
  time         TIME         NOT NULL,
  status       ENUM('Present', 'Absent') DEFAULT 'Present',
  confidence   TINYINT UNSIGNED          COMMENT '0-100 recognition confidence',
  marked_at    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_daily (student_id, date)   COMMENT 'Prevent duplicate daily entries',
  FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE,
  INDEX idx_date (date),
  INDEX idx_student_date (student_id, date)
) ENGINE=InnoDB;

-- ─── Useful Views ────────────────────────────────────────

-- Today's summary
CREATE OR REPLACE VIEW v_today_summary AS
SELECT
  s.student_id,
  s.name,
  s.department,
  COALESCE(a.status, 'Absent')          AS status,
  a.time                                AS check_in_time,
  a.confidence
FROM students s
LEFT JOIN attendance a
  ON a.student_id = s.student_id
  AND a.date = CURDATE();

-- Monthly attendance rate per student
CREATE OR REPLACE VIEW v_monthly_rate AS
SELECT
  s.student_id,
  s.name,
  s.department,
  COUNT(a.id)                           AS days_present,
  DAY(LAST_DAY(CURDATE()))              AS total_days,
  ROUND(COUNT(a.id) / DAY(LAST_DAY(CURDATE())) * 100, 1) AS rate_pct
FROM students s
LEFT JOIN attendance a
  ON a.student_id = s.student_id
  AND MONTH(a.date) = MONTH(CURDATE())
  AND YEAR(a.date)  = YEAR(CURDATE())
  AND a.status = 'Present'
GROUP BY s.student_id, s.name, s.department;

-- Weekly attendance
CREATE OR REPLACE VIEW v_weekly_attendance AS
SELECT
  DATE(a.date)   AS day,
  DAYNAME(a.date) AS day_name,
  COUNT(CASE WHEN a.status = 'Present' THEN 1 END)    AS present_count,
  (SELECT COUNT(*) FROM students)
    - COUNT(CASE WHEN a.status = 'Present' THEN 1 END) AS absent_count
FROM attendance a
WHERE a.date >= CURDATE() - INTERVAL 7 DAY
GROUP BY DATE(a.date)
ORDER BY day;

-- ─── Sample Data ──────────────────────────────────────────
INSERT IGNORE INTO students (student_id, name, email, department) VALUES
  ('STU001', 'Alice Johnson',  'alice@school.edu',  'Computer Science'),
  ('STU002', 'Bob Williams',   'bob@school.edu',    'Mathematics'),
  ('STU003', 'Carol Smith',    'carol@school.edu',  'Physics'),
  ('STU004', 'David Brown',    'david@school.edu',  'Computer Science'),
  ('STU005', 'Eva Martinez',   'eva@school.edu',    'Chemistry'),
  ('STU006', 'Frank Lee',      'frank@school.edu',  'Mathematics'),
  ('STU007', 'Grace Chen',     'grace@school.edu',  'Physics'),
  ('STU008', 'Henry Park',     'henry@school.edu',  'Computer Science'),
  ('STU009', 'Ivy Thompson',   'ivy@school.edu',    'Biology'),
  ('STU010', 'James Wilson',   'james@school.edu',  'Chemistry');
