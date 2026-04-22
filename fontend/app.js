// ============================================================
//  Smart Attendance System — Frontend JS (app.js)
//  Connects to Node.js/Express backend at http://localhost:3000
// ============================================================

const API = 'http://localhost:3000/api';

// ─── State ────────────────────────────────────────────────
let allAttendance = [];
let allStudents   = [];
let currentPage   = 1;
const PAGE_SIZE   = 10;

let weeklyChart, donutChart, barChart, deptChart;
let stream = null;
let recogInterval = null;
let liveStats = { detected: 0, marked: 0, skip: 0 };

// ─── Init ─────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  startClock();
  setTopbarDate();
  initNavigation();
  loadDashboard();
  initCameraSection();
  initRecordsSection();
  initStudentsSection();
  initGlobalSearch();
});

// ─── Clock ────────────────────────────────────────────────
function startClock() {
  const el = document.getElementById('sidebar-time');
  const tick = () => { el.textContent = new Date().toLocaleTimeString(); };
  tick(); setInterval(tick, 1000);
}

function setTopbarDate() {
  const el = document.getElementById('topbar-date');
  el.textContent = new Date().toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
}

// ─── Navigation ───────────────────────────────────────────
function initNavigation() {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', e => {
      e.preventDefault();
      const sec = item.dataset.section;
      switchSection(sec);
    });
  });
  document.getElementById('btn-quick-capture').addEventListener('click', () => switchSection('live'));
}

function switchSection(name) {
  document.querySelectorAll('.nav-item').forEach(i => i.classList.toggle('active', i.dataset.section === name));
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.getElementById(`section-${name}`).classList.add('active');
  document.getElementById('page-title').textContent = {
    dashboard: 'Dashboard', live: 'Live Camera', records: 'Records', students: 'Students', analytics: 'Analytics'
  }[name] || name;
  document.getElementById('breadcrumb-sub').textContent = {
    dashboard: 'Overview', live: 'Face Recognition', records: 'All Logs', students: 'Management', analytics: 'Insights'
  }[name] || '';

  if (name === 'analytics') loadAnalytics();
  if (name === 'records')   loadRecords();
  if (name === 'students')  loadStudents();
}

// ─── API Helpers ──────────────────────────────────────────
async function apiFetch(path, opts = {}) {
  try {
    const res = await fetch(`${API}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...opts
    });
    if (!res.ok) throw new Error(await res.text());
    return await res.json();
  } catch (err) {
    console.warn('API error:', err.message);
    return null;
  }
}

// ─── DASHBOARD ────────────────────────────────────────────
async function loadDashboard() {
  const [stats, records, weekly] = await Promise.all([
    apiFetch('/stats/today'),
    apiFetch('/attendance?limit=50'),
    apiFetch('/stats/weekly')
  ]);

  // Use mock data if backend isn't running
  const s = stats || mockStats();
  const r = (records && records.data) ? records.data : mockAttendance();
  const w = weekly || mockWeekly();

  allAttendance = r;
  renderStatCards(s);
  renderWeeklyChart(w);
  renderDonutChart(s);
  renderAttendanceTable(r);
  buildPagination(r.length);
}

function renderStatCards(s) {
  document.getElementById('stat-total').textContent   = s.total || 0;
  document.getElementById('stat-present').textContent = s.present || 0;
  document.getElementById('stat-absent').textContent  = s.absent || 0;
  const rate = s.total ? Math.round((s.present / s.total) * 100) : 0;
  document.getElementById('stat-rate').textContent    = `${rate}%`;
  document.getElementById('trend-present').textContent = `${s.present} / ${s.total} students`;
  document.getElementById('trend-absent').textContent  = `${s.absent} not in`;
}

function renderWeeklyChart(w) {
  const ctx = document.getElementById('weeklyChart').getContext('2d');
  if (weeklyChart) weeklyChart.destroy();
  weeklyChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: w.labels,
      datasets: [
        {
          label: 'Present',
          data: w.present,
          backgroundColor: 'rgba(124,111,255,0.75)',
          borderRadius: 6,
          barThickness: 20,
        },
        {
          label: 'Absent',
          data: w.absent,
          backgroundColor: 'rgba(248,113,113,0.5)',
          borderRadius: 6,
          barThickness: 20,
        }
      ]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        x: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#6b7280', font: { family: 'DM Mono', size: 10 } }
        },
        y: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#6b7280', font: { family: 'DM Mono', size: 10 }, stepSize: 1 }
        }
      }
    }
  });
}

function renderDonutChart(s) {
  const ctx = document.getElementById('donutChart').getContext('2d');
  if (donutChart) donutChart.destroy();
  const present = s.present || 0, absent = s.absent || 0;
  const rate = s.total ? Math.round((present / s.total) * 100) : 0;
  donutChart = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['Present', 'Absent'],
      datasets: [{
        data: [present, absent || 1],
        backgroundColor: ['rgba(124,111,255,0.9)', 'rgba(248,113,113,0.6)'],
        borderWidth: 0,
        hoverOffset: 4
      }]
    },
    options: {
      cutout: '72%',
      plugins: { legend: { display: false } },
      responsive: true
    }
  });
  document.getElementById('donut-label').textContent = `${rate}%`;
}

// ─── Attendance Table ──────────────────────────────────────
function renderAttendanceTable(data, page = 1) {
  currentPage = page;
  const start = (page - 1) * PAGE_SIZE;
  const slice = data.slice(start, start + PAGE_SIZE);
  const tbody = document.getElementById('attendance-tbody');

  if (!slice.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="loading-cell">No records found</td></tr>';
    return;
  }

  tbody.innerHTML = slice.map((r, i) => `
    <tr>
      <td><span style="color:var(--text-muted);font-family:var(--font-mono)">${start + i + 1}</span></td>
      <td><strong>${r.student_name}</strong></td>
      <td><span style="font-family:var(--font-mono);color:var(--accent)">${r.student_id}</span></td>
      <td>${formatDate(r.date)}</td>
      <td><span style="font-family:var(--font-mono)">${r.time || '—'}</span></td>
      <td><span class="badge badge-${r.status?.toLowerCase()}">${r.status}</span></td>
      <td><span class="${confClass(r.confidence)}" style="font-family:var(--font-mono)">${r.confidence != null ? r.confidence + '%' : '—'}</span></td>
    </tr>
  `).join('');

  document.getElementById('table-count').textContent = `Showing ${slice.length} of ${data.length} records`;
  buildPagination(data.length, data);
}

function buildPagination(total, data) {
  const pages = Math.ceil(total / PAGE_SIZE);
  const pg = document.getElementById('pagination');
  if (!pg) return;
  pg.innerHTML = Array.from({ length: pages }, (_, i) => `
    <button class="page-btn ${i + 1 === currentPage ? 'active' : ''}" data-page="${i + 1}">${i + 1}</button>
  `).join('');
  pg.querySelectorAll('.page-btn').forEach(btn => {
    btn.addEventListener('click', () => renderAttendanceTable(data || allAttendance, +btn.dataset.page));
  });
}

function confClass(v) {
  if (v == null) return '';
  if (v >= 80) return 'conf-high';
  if (v >= 60) return 'conf-med';
  return 'conf-low';
}

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ─── Log filter ───────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const logFilter = document.getElementById('log-filter');
  if (logFilter) {
    logFilter.addEventListener('input', () => {
      const q = logFilter.value.toLowerCase();
      const filtered = allAttendance.filter(r =>
        r.student_name?.toLowerCase().includes(q) ||
        r.student_id?.toLowerCase().includes(q)
      );
      renderAttendanceTable(filtered, 1);
    });
  }

  // Export CSV
  const btnExport = document.getElementById('btn-export-csv');
  if (btnExport) btnExport.addEventListener('click', () => exportCSV(allAttendance, 'attendance'));
});

// ─── LIVE CAMERA ──────────────────────────────────────────
function initCameraSection() {
  const btnStart  = document.getElementById('btn-start-cam');
  const btnStop   = document.getElementById('btn-stop-cam');
  const btnMark   = document.getElementById('btn-mark-attendance');
  const video     = document.getElementById('webcam-feed');
  const frame     = document.querySelector('.camera-frame');

  btnStart.addEventListener('click', async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: true });
      video.srcObject = stream;
      btnStart.disabled = true;
      btnStop.disabled = false;
      btnMark.disabled = false;
      document.getElementById('cam-status-text').textContent = 'Camera Active — Scanning...';
      frame.classList.add('scanning');
      document.querySelector('.recog-status').innerHTML = '<span class="status-dot active"></span> Detecting...';
      startSimulatedRecognition();
      toast('Camera started successfully', 'success');
    } catch (err) {
      toast('Camera access denied: ' + err.message, 'error');
    }
  });

  btnStop.addEventListener('click', () => {
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    video.srcObject = null;
    btnStart.disabled = false;
    btnStop.disabled = true;
    btnMark.disabled = true;
    frame.classList.remove('scanning');
    document.getElementById('cam-status-text').textContent = 'Camera Stopped';
    document.querySelector('.recog-status').innerHTML = '<span class="status-dot"></span> Idle';
    stopSimulatedRecognition();
    toast('Camera stopped', 'info');
  });

  btnMark.addEventListener('click', () => markAttendanceManual());
}

// Simulated recognition (replace with actual Python API calls)
let recogPool = [];
function startSimulatedRecognition() {
  recogPool = allStudents.length
    ? [...allStudents]
    : mockStudents();

  let idx = 0;
  recogInterval = setInterval(() => {
    if (!recogPool.length) return;
    const student = recogPool[idx % recogPool.length];
    const confidence = Math.floor(Math.random() * 30) + 70;
    simulateDetection(student, confidence);
    idx++;
  }, 3000);
}

function stopSimulatedRecognition() {
  clearInterval(recogInterval);
  resetDetectedCard();
}

function simulateDetection(student, confidence) {
  liveStats.detected++;
  document.getElementById('mini-detected').textContent = liveStats.detected;

  const avatar   = document.getElementById('detected-avatar');
  const nameEl   = document.getElementById('detected-name');
  const idEl     = document.getElementById('detected-id');
  const bar      = document.getElementById('confidence-bar');
  const label    = document.getElementById('confidence-label');
  const card     = document.getElementById('detected-face-card');

  avatar.textContent   = student.name ? student.name[0].toUpperCase() : '?';
  nameEl.textContent   = student.name || 'Unknown';
  idEl.textContent     = student.student_id || '—';
  bar.style.width      = `${confidence}%`;
  label.textContent    = `Confidence: ${confidence}%`;
  card.classList.add('recognized');

  // Auto-mark via API
  if (confidence >= 70) {
    callMarkAttendance(student.student_id, student.name, confidence);
  }

  setTimeout(() => card.classList.remove('recognized'), 2500);
}

async function callMarkAttendance(student_id, student_name, confidence) {
  const result = await apiFetch('/attendance/mark', {
    method: 'POST',
    body: JSON.stringify({ student_id, student_name, confidence })
  });

  const now = new Date();
  const timeStr = now.toLocaleTimeString();

  if (result && result.duplicate) {
    addLiveLog(student_name, timeStr, 'skipped');
    liveStats.skip++;
    document.getElementById('mini-skip').textContent = liveStats.skip;
  } else {
    addLiveLog(student_name, timeStr, 'marked');
    liveStats.marked++;
    document.getElementById('mini-marked').textContent = liveStats.marked;
    toast(`✓ Attendance marked: ${student_name}`, 'success');
  }
}

async function markAttendanceManual() {
  const name = document.getElementById('detected-name').textContent;
  const id   = document.getElementById('detected-id').textContent;
  if (name === 'No Face Detected' || id === 'Waiting for camera input...') {
    toast('No student detected yet', 'error'); return;
  }
  await callMarkAttendance(id, name, 95);
}

function addLiveLog(name, time, type) {
  const list = document.getElementById('live-log-list');
  const empty = list.querySelector('.live-log-empty');
  if (empty) empty.remove();

  const item = document.createElement('div');
  item.className = `live-log-item ${type}`;
  item.innerHTML = `
    <span class="log-time">${time}</span>
    <span class="log-name">${name}</span>
    <span class="log-tag ${type}">${type === 'marked' ? 'MARKED' : 'SKIPPED'}</span>
  `;
  list.prepend(item);

  // Max 20 items
  const items = list.querySelectorAll('.live-log-item');
  if (items.length > 20) items[items.length - 1].remove();
}

function resetDetectedCard() {
  document.getElementById('detected-avatar').textContent  = '?';
  document.getElementById('detected-name').textContent    = 'No Face Detected';
  document.getElementById('detected-id').textContent      = 'Waiting for camera input...';
  document.getElementById('confidence-bar').style.width   = '0%';
  document.getElementById('confidence-label').textContent = 'Confidence: 0%';
}

// ─── RECORDS SECTION ──────────────────────────────────────
function initRecordsSection() {
  document.getElementById('btn-apply-filters').addEventListener('click', async () => {
    const from   = document.getElementById('filter-date-from').value;
    const to     = document.getElementById('filter-date-to').value;
    const status = document.getElementById('filter-status').value;
    const name   = document.getElementById('filter-name').value;

    let qs = '?limit=200';
    if (from)   qs += `&from=${from}`;
    if (to)     qs += `&to=${to}`;
    if (status) qs += `&status=${status}`;
    if (name)   qs += `&search=${name}`;

    const data = await apiFetch(`/attendance${qs}`);
    const records = (data && data.data) ? data.data : allAttendance;
    renderRecordsTable(records);
  });

  document.getElementById('btn-export-all').addEventListener('click', () => exportCSV(allAttendance, 'all-records'));
}

async function loadRecords() {
  const data = await apiFetch('/attendance?limit=200');
  const records = (data && data.data) ? data.data : allAttendance;
  renderRecordsTable(records);
}

function renderRecordsTable(data) {
  const tbody = document.getElementById('records-tbody');
  tbody.innerHTML = data.map((r, i) => `
    <tr>
      <td><span style="color:var(--text-muted);font-family:var(--font-mono)">${i + 1}</span></td>
      <td><strong>${r.student_name}</strong></td>
      <td><span style="font-family:var(--font-mono);color:var(--accent)">${r.student_id}</span></td>
      <td>${formatDate(r.date)}</td>
      <td><span style="font-family:var(--font-mono)">${r.time || '—'}</span></td>
      <td><span class="badge badge-${r.status?.toLowerCase()}">${r.status}</span></td>
      <td><span class="${confClass(r.confidence)}">${r.confidence != null ? r.confidence + '%' : '—'}</span></td>
      <td><button class="btn-action" onclick="deleteRecord(${r.id})">Delete</button></td>
    </tr>
  `).join('') || '<tr><td colspan="8" class="loading-cell">No records</td></tr>';
}

async function deleteRecord(id) {
  if (!confirm('Delete this record?')) return;
  const res = await apiFetch(`/attendance/${id}`, { method: 'DELETE' });
  if (res) { toast('Record deleted', 'info'); loadRecords(); }
}

// ─── STUDENTS SECTION ──────────────────────────────────────
function initStudentsSection() {
  document.getElementById('btn-add-student').addEventListener('click', () => {
    document.getElementById('add-student-form').style.display = 'block';
  });
  document.getElementById('btn-cancel-add').addEventListener('click', () => {
    document.getElementById('add-student-form').style.display = 'none';
  });
  document.getElementById('btn-save-student').addEventListener('click', saveStudent);
}

async function loadStudents() {
  const data = await apiFetch('/students');
  allStudents = data || mockStudents();
  renderStudentsGrid(allStudents);
}

async function saveStudent() {
  const name  = document.getElementById('new-name').value.trim();
  const id    = document.getElementById('new-id').value.trim();
  const email = document.getElementById('new-email').value.trim();
  const dept  = document.getElementById('new-dept').value.trim();

  if (!name || !id) { toast('Name and ID are required', 'error'); return; }

  const res = await apiFetch('/students', {
    method: 'POST',
    body: JSON.stringify({ name, student_id: id, email, department: dept })
  });

  if (res) {
    toast(`Student ${name} registered!`, 'success');
    document.getElementById('add-student-form').style.display = 'none';
    ['new-name','new-id','new-email','new-dept'].forEach(f => document.getElementById(f).value = '');
    loadStudents();
  } else {
    toast('Failed to register student', 'error');
  }
}

function renderStudentsGrid(students) {
  const grid = document.getElementById('students-grid');
  if (!students.length) { grid.innerHTML = '<div class="loading-cell">No students found</div>'; return; }

  grid.innerHTML = students.map(s => {
    const pct = s.attendance_rate || Math.floor(Math.random() * 40 + 60);
    return `
    <div class="student-card">
      <div class="student-avatar">${(s.name || s.student_name || '?')[0].toUpperCase()}</div>
      <div class="student-name">${s.name || s.student_name}</div>
      <div class="student-meta">${s.student_id} · ${s.department || 'N/A'}</div>
      <div class="student-rate">${pct}%</div>
      <div class="student-rate-label">Attendance Rate</div>
      <div class="rate-bar-wrap">
        <div class="rate-bar" style="width:${pct}%"></div>
      </div>
    </div>`;
  }).join('');
}

// ─── ANALYTICS ────────────────────────────────────────────
async function loadAnalytics() {
  const students = allStudents.length ? allStudents : mockStudents();
  const monthly  = await apiFetch('/stats/monthly') || mockMonthly(students);

  renderBarChart(monthly);
  renderDeptChart(students);
  renderTopLow(monthly.perStudent || mockPerStudent(students));
}

function renderBarChart(monthly) {
  const ctx = document.getElementById('barChart').getContext('2d');
  if (barChart) barChart.destroy();
  barChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: monthly.labels || [],
      datasets: [{
        label: 'Attendance %',
        data: monthly.values || [],
        backgroundColor: monthly.values?.map(v => v >= 75 ? 'rgba(74,222,128,0.7)' : v >= 50 ? 'rgba(250,204,21,0.7)' : 'rgba(248,113,113,0.7)'),
        borderRadius: 6,
        barThickness: 28
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        x: { max: 100, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#6b7280', font: { family: 'DM Mono', size: 10 } } },
        y: { grid: { display: false }, ticks: { color: '#9ca3af', font: { family: 'Outfit', size: 12 } } }
      }
    }
  });
}

function renderDeptChart(students) {
  const ctx = document.getElementById('deptChart').getContext('2d');
  if (deptChart) deptChart.destroy();
  const depts = {};
  students.forEach(s => { const d = s.department || 'Other'; depts[d] = (depts[d] || 0) + 1; });
  const colors = ['rgba(124,111,255,0.8)', 'rgba(94,234,212,0.8)', 'rgba(250,204,21,0.8)', 'rgba(248,113,113,0.8)', 'rgba(74,222,128,0.8)'];
  deptChart = new Chart(ctx, {
    type: 'pie',
    data: {
      labels: Object.keys(depts),
      datasets: [{ data: Object.values(depts), backgroundColor: colors, borderWidth: 0 }]
    },
    options: {
      responsive: true,
      plugins: { legend: { position: 'bottom', labels: { color: '#9ca3af', font: { size: 10, family: 'DM Mono' }, boxWidth: 10, padding: 8 } } }
    }
  });
}

function renderTopLow(perStudent) {
  const sorted = [...perStudent].sort((a, b) => b.pct - a.pct);
  const top = sorted.slice(0, 5);
  const low = sorted.reverse().slice(0, 5);

  const render = (list, tbodyId) => {
    document.getElementById(tbodyId).innerHTML = list.map((s, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${s.name}</td>
        <td style="font-family:var(--font-mono);color:var(--accent)">${s.student_id}</td>
        <td>${s.days}</td>
        <td><span class="${confClass(s.pct)}" style="font-family:var(--font-mono)">${s.pct}%</span></td>
      </tr>
    `).join('');
  };

  render(top, 'top-tbody');
  render(low, 'low-tbody');
}

// ─── GLOBAL SEARCH ────────────────────────────────────────
function initGlobalSearch() {
  document.getElementById('global-search').addEventListener('input', function() {
    const q = this.value.toLowerCase().trim();
    if (!q) return;
    const found = allAttendance.filter(r =>
      r.student_name?.toLowerCase().includes(q) || r.student_id?.toLowerCase().includes(q)
    );
    renderAttendanceTable(found, 1);
    switchSection('dashboard');
  });
}

// ─── EXPORT CSV ───────────────────────────────────────────
function exportCSV(data, name) {
  const headers = ['Name', 'Student ID', 'Date', 'Time', 'Status', 'Confidence'];
  const rows = data.map(r => [
    r.student_name, r.student_id, r.date, r.time, r.status, r.confidence ?? ''
  ]);
  const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = `${name}-${Date.now()}.csv`;
  a.click(); URL.revokeObjectURL(url);
  toast('CSV exported!', 'success');
}

// ─── TOAST ────────────────────────────────────────────────
function toast(msg, type = 'info') {
  const c = document.getElementById('toast-container');
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `
    <span>${type === 'success' ? '✓' : type === 'error' ? '✕' : 'ℹ'}</span>
    <span>${msg}</span>
  `;
  c.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

// ─── MOCK DATA (fallback when backend is offline) ─────────
function mockStats() {
  return { total: 28, present: 21, absent: 7 };
}

function mockStudents() {
  return [
    { name: 'Alice Johnson', student_id: 'STU001', department: 'Computer Science' },
    { name: 'Bob Williams', student_id: 'STU002', department: 'Mathematics' },
    { name: 'Carol Smith',  student_id: 'STU003', department: 'Physics' },
    { name: 'David Brown',  student_id: 'STU004', department: 'Computer Science' },
    { name: 'Eva Martinez', student_id: 'STU005', department: 'Chemistry' },
    { name: 'Frank Lee',    student_id: 'STU006', department: 'Mathematics' },
    { name: 'Grace Chen',   student_id: 'STU007', department: 'Physics' },
    { name: 'Henry Park',   student_id: 'STU008', department: 'Computer Science' },
  ];
}

function mockAttendance() {
  const students = mockStudents();
  const dates = ['2025-01-14','2025-01-13','2025-01-12','2025-01-11','2025-01-10'];
  const rows = [];
  let id = 1;
  dates.forEach(date => {
    students.forEach(s => {
      const present = Math.random() > 0.25;
      rows.push({
        id: id++,
        student_name: s.name,
        student_id: s.student_id,
        date,
        time: present ? `0${8 + Math.floor(Math.random() * 3)}:${String(Math.floor(Math.random() * 60)).padStart(2, '0')}:00` : null,
        status: present ? 'Present' : 'Absent',
        confidence: present ? Math.floor(Math.random() * 20 + 78) : null
      });
    });
  });
  return rows;
}

function mockWeekly() {
  const days = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  return {
    labels: days,
    present: days.map(() => Math.floor(Math.random() * 10 + 15)),
    absent:  days.map(() => Math.floor(Math.random() * 5 + 3))
  };
}

function mockMonthly(students) {
  return {
    labels: students.map(s => s.name.split(' ')[0]),
    values: students.map(() => Math.floor(Math.random() * 40 + 55)),
    perStudent: mockPerStudent(students)
  };
}

function mockPerStudent(students) {
  return students.map(s => ({
    name: s.name,
    student_id: s.student_id,
    days: Math.floor(Math.random() * 10 + 10),
    pct: Math.floor(Math.random() * 40 + 55)
  }));
}
