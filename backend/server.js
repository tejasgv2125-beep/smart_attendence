// ============================================================
//  Smart Attendance System — Node.js/Express Backend
//  File: backend/server.js
// ============================================================
require('dotenv').config();

const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const moment = require('moment');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// ✅ middleware first
app.use(cors({ origin: '*' }));
app.use(express.json());

// ✅ THEN static + route (CORRECT POSITION)


app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});
// ─── MySQL Connection Pool ────────────────────────────────
const pool = mysql.createPool({
  host     : process.env.DB_HOST || 'localhost',
  user     : process.env.DB_USER || 'root',
  password : process.env.DB_PASS || '',
  database : process.env.DB_NAME || 'smart_attendance',
  waitForConnections: true,
  connectionLimit   : 10,
  queueLimit        : 0
});

// ─── DB Initializer ───────────────────────────────────────
async function initDB() {
  const conn = await pool.getConnection();
  try {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS students (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        student_id  VARCHAR(20)  UNIQUE NOT NULL,
        name        VARCHAR(100) NOT NULL,
        email       VARCHAR(120),
        department  VARCHAR(80),
        enrolled_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS attendance (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        student_id   VARCHAR(20) NOT NULL,
        student_name VARCHAR(100),
        date         DATE NOT NULL,
        time         TIME NOT NULL,
        status       ENUM('Present','Absent') DEFAULT 'Present',
        confidence   INT,
        marked_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY unique_daily (student_id, date),
        FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE
      )
    `);

    // Seed demo students if empty
    const [rows] = await conn.query('SELECT COUNT(*) AS cnt FROM students');
    if (rows[0].cnt === 0) {
      const demoStudents = [
        ['STU001', 'Alice Johnson',  'alice@school.edu',  'Computer Science'],
        ['STU002', 'Bob Williams',   'bob@school.edu',    'Mathematics'],
        ['STU003', 'Carol Smith',    'carol@school.edu',  'Physics'],
        ['STU004', 'David Brown',    'david@school.edu',  'Computer Science'],
        ['STU005', 'Eva Martinez',   'eva@school.edu',    'Chemistry'],
        ['STU006', 'Frank Lee',      'frank@school.edu',  'Mathematics'],
        ['STU007', 'Grace Chen',     'grace@school.edu',  'Physics'],
        ['STU008', 'Henry Park',     'henry@school.edu',  'Computer Science'],
        ['STU009', 'Ivy Thompson',   'ivy@school.edu',    'Biology'],
        ['STU010', 'James Wilson',   'james@school.edu',  'Chemistry'],
      ];
      for (const [sid, name, email, dept] of demoStudents) {
        await conn.query(
          'INSERT INTO students (student_id, name, email, department) VALUES (?,?,?,?)',
          [sid, name, email, dept]
        );
      }

      // Seed 7 days of attendance history
      const today = moment();
      for (let d = 6; d >= 1; d--) {
        const date = today.clone().subtract(d, 'days').format('YYYY-MM-DD');
        for (const [sid, name] of demoStudents) {
          const present = Math.random() > 0.2;
          if (present) {
            const h = 8 + Math.floor(Math.random() * 2);
            const m = Math.floor(Math.random() * 60);
            const timeStr = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:00`;
            const conf = Math.floor(Math.random() * 20 + 78);
            await conn.query(
              `INSERT IGNORE INTO attendance (student_id, student_name, date, time, status, confidence)
               VALUES (?,?,?,?,?,?)`,
              [sid, name, date, timeStr, 'Present', conf]
            );
          }
        }
      }
      console.log('✅ Demo data seeded');
    }

    console.log('✅ Database initialized');
  } finally {
    conn.release();
  }
}

// ═══════════════════════════════════════════════════════════
//  ROUTES
// ═══════════════════════════════════════════════════════════

// ─── Health Check ─────────────────────────────────────────
app.get('/health', (req, res) => res.json({ status: 'ok', time: new Date() }));

// ─── GET /api/students ────────────────────────────────────
app.get('/api/students', async (req, res) => {
  try {
    const [students] = await pool.query(`
      SELECT s.*,
        ROUND(
          (SELECT COUNT(*) FROM attendance a WHERE a.student_id = s.student_id AND a.status='Present')
          / GREATEST(
              (SELECT COUNT(DISTINCT date) FROM attendance),
              1
            ) * 100
        ) AS attendance_rate
      FROM students s
      ORDER BY s.name
    `);
    res.json(students);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/students ───────────────────────────────────
app.post('/api/students', async (req, res) => {
  const { student_id, name, email, department } = req.body;
  if (!student_id || !name) return res.status(400).json({ error: 'student_id and name required' });
  try {
    const [result] = await pool.query(
      'INSERT INTO students (student_id, name, email, department) VALUES (?,?,?,?)',
      [student_id, name, email || null, department || null]
    );
    res.status(201).json({ id: result.insertId, student_id, name, email, department });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Student ID already exists' });
    res.status(500).json({ error: err.message });
  }
});

// ─── DELETE /api/students/:id ─────────────────────────────
app.delete('/api/students/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM students WHERE student_id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── GET /api/attendance ──────────────────────────────────
app.get('/api/attendance', async (req, res) => {
  try {
    const { limit = 100, from, to, status, search, date } = req.query;
    let sql = 'SELECT * FROM attendance WHERE 1=1';
    const params = [];

    if (from)   { sql += ' AND date >= ?'; params.push(from); }
    if (to)     { sql += ' AND date <= ?'; params.push(to); }
    if (date)   { sql += ' AND date = ?';  params.push(date); }
    if (status) { sql += ' AND status = ?'; params.push(status); }
    if (search) {
      sql += ' AND (student_name LIKE ? OR student_id LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }

    sql += ' ORDER BY date DESC, time DESC';
    if (limit) { sql += ' LIMIT ?'; params.push(parseInt(limit)); }

    const [rows] = await pool.query(sql, params);
    const [total] = await pool.query('SELECT COUNT(*) AS cnt FROM attendance');

    res.json({ data: rows, total: total[0].cnt });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/attendance/mark ────────────────────────────
app.post('/api/attendance/mark', async (req, res) => {
  const { student_id, student_name, confidence } = req.body;
  if (!student_id) return res.status(400).json({ error: 'student_id required' });

  const today    = moment().format('YYYY-MM-DD');
  const timeNow  = moment().format('HH:mm:ss');

  try {
    // Check duplicate
    const [existing] = await pool.query(
      'SELECT id FROM attendance WHERE student_id = ? AND date = ?',
      [student_id, today]
    );

    if (existing.length > 0) {
      return res.json({ success: false, duplicate: true, message: 'Attendance already marked for today' });
    }

    // Resolve name if not provided
    let name = student_name;
    if (!name) {
      const [s] = await pool.query('SELECT name FROM students WHERE student_id = ?', [student_id]);
      name = s.length ? s[0].name : student_id;
    }

    const [result] = await pool.query(
      `INSERT INTO attendance (student_id, student_name, date, time, status, confidence)
       VALUES (?, ?, ?, ?, 'Present', ?)`,
      [student_id, name, today, timeNow, confidence || null]
    );

    res.status(201).json({ success: true, id: result.insertId, student_id, student_name: name, date: today, time: timeNow });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── DELETE /api/attendance/:id ───────────────────────────
app.delete('/api/attendance/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM attendance WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── GET /api/stats/today ─────────────────────────────────
app.get('/api/stats/today', async (req, res) => {
  try {
    const today = moment().format('YYYY-MM-DD');
    const [[{ total }]]   = await pool.query('SELECT COUNT(*) AS total FROM students');
    const [[{ present }]] = await pool.query(
      "SELECT COUNT(*) AS present FROM attendance WHERE date = ? AND status = 'Present'", [today]
    );
    const absent = total - present;
    res.json({ total, present, absent, date: today });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── GET /api/stats/weekly ────────────────────────────────
app.get('/api/stats/weekly', async (req, res) => {
  try {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      days.push(moment().subtract(i, 'days').format('YYYY-MM-DD'));
    }

    const labels  = days.map(d => moment(d).format('ddd'));
    const present = [];
    const absent  = [];

    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM students');

    for (const day of days) {
      const [[{ cnt }]] = await pool.query(
        "SELECT COUNT(*) AS cnt FROM attendance WHERE date = ? AND status = 'Present'", [day]
      );
      present.push(cnt);
      absent.push(Math.max(0, total - cnt));
    }

    res.json({ labels, present, absent });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── GET /api/stats/monthly ───────────────────────────────
app.get('/api/stats/monthly', async (req, res) => {
  try {
    const monthStart = moment().startOf('month').format('YYYY-MM-DD');
    const today      = moment().format('YYYY-MM-DD');
    const totalDays  = moment().date();

    const [students] = await pool.query('SELECT student_id, name FROM students ORDER BY name');

    const perStudent = [];
    const labels     = [];
    const values     = [];

    for (const s of students) {
      const [[{ cnt }]] = await pool.query(
        "SELECT COUNT(*) AS cnt FROM attendance WHERE student_id=? AND date BETWEEN ? AND ? AND status='Present'",
        [s.student_id, monthStart, today]
      );
      const pct = Math.round((cnt / totalDays) * 100);
      labels.push(s.name.split(' ')[0]);
      values.push(pct);
      perStudent.push({ name: s.name, student_id: s.student_id, days: cnt, pct });
    }

    res.json({ labels, values, perStudent });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Receive data from Python face recognition ─────────────
app.post('/api/face/recognize', async (req, res) => {
  /**
   * Called by Python script with: { student_id, student_name, confidence }
   * Returns mark result
   */
  const { student_id, student_name, confidence } = req.body;
  if (!student_id) return res.status(400).json({ error: 'student_id required' });

  // Forward to mark endpoint logic
  const today   = moment().format('YYYY-MM-DD');
  const timeNow = moment().format('HH:mm:ss');

  try {
    const [existing] = await pool.query(
      'SELECT id FROM attendance WHERE student_id = ? AND date = ?', [student_id, today]
    );

    if (existing.length > 0) {
      return res.json({ marked: false, duplicate: true });
    }

    await pool.query(
      `INSERT INTO attendance (student_id, student_name, date, time, status, confidence)
       VALUES (?,?,?,?,'Present',?)`,
      [student_id, student_name, today, timeNow, confidence]
    );

    res.json({ marked: true, student_id, time: timeNow });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Start Server ─────────────────────────────────────────
(async () => {
  try {
    await initDB();
    app.listen(PORT, () => {
      console.log(`\n🚀 Smart Attendance API running at http://localhost:${PORT}`);
      console.log(`📊 Dashboard at          http://localhost:${PORT}\n`);
    });
  } catch (err) {
    console.error('❌ Failed to start server:', err.message);
    console.error('   Make sure MySQL is running and credentials are correct.');
    process.exit(1);
  }
})();
