# 🎯 Smart Attendance System Using Face Recognition

A full-stack automated attendance system with a modern dashboard, real-time face recognition, and MySQL-backed data storage.

---

## 🏗 Project Structure

```
smart-attendance-system/
├── frontend/
│   ├── index.html          # Dashboard UI
│   ├── style.css           # Dark industrial styling
│   └── app.js              # Frontend logic + Chart.js
├── backend/
│   ├── server.js           # Node.js/Express API
│   └── package.json
├── face_recognition_module/
│   ├── recognize.py        # Python OpenCV + face_recognition
│   ├── requirements.txt
│   └── dataset/            # Add student face images here
│       └── STU001_Alice_Johnson/
│           ├── 1.jpg
│           └── 2.jpg
└── database/
    └── schema.sql          # MySQL schema + sample data
```

---

## ⚙️ Prerequisites

| Tool | Version |
|------|---------|
| Node.js | ≥ 16.x |
| Python | ≥ 3.8 |
| MySQL | ≥ 8.0 |
| Webcam | Any USB/built-in |

---

## 🚀 Setup & Installation

### 1️⃣ Database Setup (MySQL)

```bash
# Login to MySQL
mysql -u root -p

# Run the schema
source database/schema.sql
```

Or directly:
```bash
mysql -u root -p < database/schema.sql
```

### 2️⃣ Backend Setup (Node.js)

```bash
cd backend

# Install dependencies
npm install

# Configure environment (optional)
export DB_HOST=localhost
export DB_USER=root
export DB_PASS=yourpassword
export DB_NAME=smart_attendance

# Start server
npm start
# OR with auto-reload
npm run dev
```

The API runs at **http://localhost:3000**

### 3️⃣ Frontend

Open `frontend/index.html` in your browser, or serve it:

```bash
# Using Python HTTP server
cd frontend
python -m http.server 8080
# Visit http://localhost:8080
```

> The frontend serves via the Node.js server too at `http://localhost:3000`

### 4️⃣ Python Face Recognition

```bash
cd face_recognition_module

# Install dependencies (Linux/Mac)
pip install -r requirements.txt

# On Ubuntu, you may need:
sudo apt-get install python3-dev cmake libopenblas-dev

# Run face recognition
python recognize.py

# With custom options
python recognize.py --dataset ./dataset --backend http://localhost:3000 --camera 0
```

---

## 📸 Adding Students to Dataset

### Option A: Manual (recommended for accuracy)
```
Create folder: dataset/STU001_Alice_Johnson/
Add 10-30 clear face photos: 1.jpg, 2.jpg, ...
```

### Option B: Capture via webcam
```bash
python recognize.py --capture STU011 "John Doe" --count 20
# Press SPACE to capture, Q when done
```

**Tips for good recognition:**
- Use 15-30 images per student
- Vary lighting, angles, expressions
- Clear, unobscured face shots
- Minimum 150×150px

---

## 🔌 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/students` | List all students with attendance rate |
| POST | `/api/students` | Register new student |
| DELETE | `/api/students/:id` | Remove student |
| GET | `/api/attendance` | Get records (filter: `from`, `to`, `status`, `search`) |
| POST | `/api/attendance/mark` | Mark attendance manually |
| DELETE | `/api/attendance/:id` | Delete a record |
| POST | `/api/face/recognize` | Called by Python to mark attendance |
| GET | `/api/stats/today` | Today's present/absent counts |
| GET | `/api/stats/weekly` | Last 7 days data |
| GET | `/api/stats/monthly` | Per-student monthly stats |

### Example: Mark Attendance via API
```bash
curl -X POST http://localhost:3000/api/attendance/mark \
  -H "Content-Type: application/json" \
  -d '{"student_id":"STU001","student_name":"Alice Johnson","confidence":89}'
```

---

## 🎨 Dashboard Features

| Feature | Description |
|---------|-------------|
| 📊 Stats Cards | Real-time present/absent/rate |
| 📈 Weekly Chart | 7-day bar chart |
| 🍩 Donut Chart | Today's present/absent split |
| 📋 Records Table | Searchable, filterable, paginated |
| 🎥 Live Camera | Webcam feed with face detection overlay |
| 👥 Students Grid | Attendance rate per student |
| 📉 Analytics | Monthly bar + department pie chart |
| ⬇️ CSV Export | Export any filtered view |
| 🔍 Global Search | Search across all records |

---

## 🔧 Configuration

### Backend `.env` (create `backend/.env`)
```env
PORT=3000
DB_HOST=localhost
DB_USER=root
DB_PASS=yourpassword
DB_NAME=smart_attendance
```

### Recognition Thresholds (`recognize.py`)
```python
CONFIDENCE_THRESHOLD = 0.45   # Lower = stricter (try 0.4–0.6)
FRAME_SCALE = 0.5             # 0.25 for faster, 1.0 for accurate
MARK_COOLDOWN = 10            # Seconds between re-detection
```

---

## 🛠 Troubleshooting

**Camera not opening:**
```bash
python -c "import cv2; print(cv2.VideoCapture(0).isOpened())"
# Try index 1 or 2 if 0 fails
```

**face_recognition install fails:**
```bash
# Ubuntu
sudo apt-get install build-essential cmake
pip install dlib --no-cache-dir
pip install face_recognition

# macOS
brew install cmake
pip install face_recognition
```

**MySQL connection error:**
- Ensure MySQL is running: `sudo service mysql start`
- Verify credentials in `server.js` or environment variables

**Frontend shows mock data:**
- Ensure backend server is running at port 3000
- Check browser console for CORS errors

---

## 📄 License

MIT License — free for educational and personal use.
