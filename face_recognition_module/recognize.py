#!/usr/bin/env python3
"""
Smart Attendance System — Face Recognition Module
File: face_recognition_module/recognize.py

Dependencies:
    pip install opencv-python face_recognition numpy requests

Usage:
    python recognize.py
    python recognize.py --dataset ./dataset --backend http://localhost:3000

Dataset folder structure:
    dataset/
    ├── STU001_Alice_Johnson/
    │   ├── 1.jpg
    │   ├── 2.jpg
    │   └── ...
    └── STU002_Bob_Williams/
        └── 1.jpg
"""

import cv2
import face_recognition
import numpy as np
import requests
import os
import sys
import argparse
import time
import logging
from datetime import datetime
from pathlib import Path

# ─── Logging Setup ────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(message)s',
    datefmt='%H:%M:%S'
)
log = logging.getLogger(__name__)

# ─── Config ───────────────────────────────────────────────
BACKEND_URL  = os.environ.get('BACKEND_URL', 'http://localhost:3000')
DATASET_DIR  = os.environ.get('DATASET_DIR',  './dataset')
CONFIDENCE_THRESHOLD = 0.45   # Lower = stricter (0 = perfect match)
FRAME_SCALE  = 0.5            # Scale down for faster processing
MARK_COOLDOWN = 10            # seconds between re-detection alerts
DISPLAY_WIDTH = 960
DISPLAY_HEIGHT = 540


# ══════════════════════════════════════════════════════════
#  DATASET LOADER
# ══════════════════════════════════════════════════════════

def load_dataset(dataset_dir: str) -> tuple[list, list, list]:
    """
    Load face encodings from dataset directory.
    Returns: (known_encodings, known_names, known_ids)
    """
    known_encodings = []
    known_names     = []
    known_ids       = []

    dataset_path = Path(dataset_dir)
    if not dataset_path.exists():
        log.warning(f"Dataset directory '{dataset_dir}' not found. Creating demo dataset path.")
        dataset_path.mkdir(parents=True, exist_ok=True)
        return known_encodings, known_names, known_ids

    student_dirs = [d for d in dataset_path.iterdir() if d.is_dir()]
    if not student_dirs:
        log.warning("No student folders found in dataset. Format: dataset/STU001_Name/")
        return known_encodings, known_names, known_ids

    log.info(f"Loading dataset from '{dataset_dir}'...")

    for student_dir in student_dirs:
        # Parse folder name: STU001_Alice_Johnson → id=STU001, name=Alice Johnson
        parts = student_dir.name.split('_', 1)
        student_id   = parts[0]
        student_name = parts[1].replace('_', ' ') if len(parts) > 1 else student_dir.name

        images = list(student_dir.glob('*.jpg')) + \
                 list(student_dir.glob('*.jpeg')) + \
                 list(student_dir.glob('*.png'))

        if not images:
            log.warning(f"  No images found for {student_name}")
            continue

        encodings_for_student = []
        for img_path in images:
            img = face_recognition.load_image_file(str(img_path))
            encs = face_recognition.face_encodings(img)
            if encs:
                encodings_for_student.append(encs[0])

        if encodings_for_student:
            known_encodings.extend(encodings_for_student)
            known_names.extend([student_name] * len(encodings_for_student))
            known_ids.extend([student_id]    * len(encodings_for_student))
            log.info(f"  ✓ {student_name} ({student_id}) — {len(encodings_for_student)} face(s) loaded")
        else:
            log.warning(f"  ✗ No face found in images for {student_name}")

    log.info(f"Dataset loaded: {len(set(known_ids))} students, {len(known_encodings)} encodings\n")
    return known_encodings, known_names, known_ids


# ══════════════════════════════════════════════════════════
#  ATTENDANCE API
# ══════════════════════════════════════════════════════════

def mark_attendance(student_id: str, student_name: str, confidence: int) -> dict:
    """POST attendance record to Node.js backend."""
    try:
        resp = requests.post(
            f'{BACKEND_URL}/api/face/recognize',
            json={
                'student_id'   : student_id,
                'student_name' : student_name,
                'confidence'   : confidence
            },
            timeout=3
        )
        return resp.json()
    except requests.exceptions.ConnectionError:
        log.error("Cannot connect to backend. Is the server running?")
        return {'error': 'connection_failed'}
    except Exception as e:
        log.error(f"API error: {e}")
        return {'error': str(e)}


# ══════════════════════════════════════════════════════════
#  FRAME PROCESSOR
# ══════════════════════════════════════════════════════════

class AttendanceProcessor:
    def __init__(self, known_encodings, known_names, known_ids):
        self.known_encodings = known_encodings
        self.known_names     = known_names
        self.known_ids       = known_ids
        self.marked_today    = set()      # student_ids marked in this session
        self.last_seen       = {}         # student_id → timestamp of last alert
        self.frame_count     = 0

    def process_frame(self, frame: np.ndarray) -> np.ndarray:
        """Detect and recognize faces in a single frame."""
        self.frame_count += 1

        # Process every 2nd frame for performance
        if self.frame_count % 2 != 0:
            return frame

        # Downscale for recognition
        small = cv2.resize(frame, (0, 0), fx=FRAME_SCALE, fy=FRAME_SCALE)
        rgb_small = cv2.cvtColor(small, cv2.COLOR_BGR2RGB)

        # Detect faces
        face_locations  = face_recognition.face_locations(rgb_small, model='hog')
        face_encodings  = face_recognition.face_encodings(rgb_small, face_locations)

        for (top, right, bottom, left), enc in zip(face_locations, face_encodings):
            # Scale back to original frame
            top    = int(top    / FRAME_SCALE)
            right  = int(right  / FRAME_SCALE)
            bottom = int(bottom / FRAME_SCALE)
            left   = int(left   / FRAME_SCALE)

            name        = "Unknown"
            student_id  = None
            color       = (100, 100, 255)   # red for unknown
            label_text  = "Unknown"
            conf_pct    = 0

            if self.known_encodings:
                distances = face_recognition.face_distance(self.known_encodings, enc)
                best_idx  = int(np.argmin(distances))
                best_dist = distances[best_idx]
                conf_pct  = int((1 - best_dist) * 100)

                if best_dist <= CONFIDENCE_THRESHOLD:
                    name       = self.known_names[best_idx]
                    student_id = self.known_ids[best_idx]
                    color      = (80, 220, 80) if student_id in self.marked_today else (100, 220, 255)
                    label_text = f"{name} ({conf_pct}%)"

                    # Mark attendance
                    now = time.time()
                    last = self.last_seen.get(student_id, 0)
                    if student_id not in self.marked_today and (now - last) > MARK_COOLDOWN:
                        self.last_seen[student_id] = now
                        result = mark_attendance(student_id, name, conf_pct)
                        if result.get('marked'):
                            log.info(f"✅ Marked: {name} ({student_id}) — {conf_pct}%")
                            self.marked_today.add(student_id)
                        elif result.get('duplicate'):
                            log.info(f"⏭  Already marked today: {name}")
                            self.marked_today.add(student_id)
                        else:
                            log.warning(f"⚠  API response: {result}")

                    if student_id in self.marked_today:
                        label_text = f"✓ {name}"
                        color = (80, 220, 80)

            # Draw bounding box
            cv2.rectangle(frame, (left, top), (right, bottom), color, 2)

            # Draw label background
            label_h = 24
            cv2.rectangle(frame, (left, bottom), (right, bottom + label_h), color, cv2.FILLED)

            # Draw label text
            cv2.putText(
                frame, label_text,
                (left + 6, bottom + 17),
                cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1, cv2.LINE_AA
            )

            # Confidence bar
            if conf_pct > 0:
                bar_width = right - left
                filled = int(bar_width * conf_pct / 100)
                cv2.rectangle(frame, (left, top - 6), (left + filled, top - 2), color, cv2.FILLED)

        return frame

    def draw_overlay(self, frame: np.ndarray) -> np.ndarray:
        """Draw HUD overlay with stats."""
        h, w = frame.shape[:2]
        overlay = frame.copy()

        # Top status bar
        cv2.rectangle(overlay, (0, 0), (w, 40), (15, 15, 25), cv2.FILLED)
        cv2.addWeighted(overlay, 0.8, frame, 0.2, 0, frame)

        now_str = datetime.now().strftime('%Y-%m-%d  %H:%M:%S')
        cv2.putText(frame, f"Smart Attendance System  |  {now_str}",
                    (10, 26), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (200, 200, 200), 1, cv2.LINE_AA)

        cv2.putText(frame, f"Marked: {len(self.marked_today)}",
                    (w - 130, 26), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (80, 220, 80), 1, cv2.LINE_AA)

        # Corner decorations
        L = 20
        thick = 2
        clr = (100, 220, 255)
        # TL
        cv2.line(frame, (50, 50), (50 + L, 50), clr, thick)
        cv2.line(frame, (50, 50), (50, 50 + L), clr, thick)
        # TR
        cv2.line(frame, (w - 50, 50), (w - 50 - L, 50), clr, thick)
        cv2.line(frame, (w - 50, 50), (w - 50, 50 + L), clr, thick)
        # BL
        cv2.line(frame, (50, h - 50), (50 + L, h - 50), clr, thick)
        cv2.line(frame, (50, h - 50), (50, h - 50 - L), clr, thick)
        # BR
        cv2.line(frame, (w - 50, h - 50), (w - 50 - L, h - 50), clr, thick)
        cv2.line(frame, (w - 50, h - 50), (w - 50, h - 50 - L), clr, thick)

        return frame


# ══════════════════════════════════════════════════════════
#  MAIN LOOP
# ══════════════════════════════════════════════════════════

def main(args):
    log.info("=" * 55)
    log.info("  Smart Attendance System — Face Recognition")
    log.info("=" * 55)
    log.info(f"Backend: {args.backend}")
    log.info(f"Dataset: {args.dataset}")
    log.info(f"Confidence threshold: {CONFIDENCE_THRESHOLD}")
    log.info("")

    # Load known faces
    known_encodings, known_names, known_ids = load_dataset(args.dataset)

    if not known_encodings:
        log.warning("No face data loaded. Running in detection-only mode.")
        log.warning("Add student images to the dataset/ folder and restart.")

    processor = AttendanceProcessor(known_encodings, known_names, known_ids)

    # Open webcam
    cap = cv2.VideoCapture(args.camera)
    if not cap.isOpened():
        log.error(f"Cannot open camera index {args.camera}")
        sys.exit(1)

    cap.set(cv2.CAP_PROP_FRAME_WIDTH,  1280)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)

    log.info("Camera started. Press 'q' to quit, 's' to show stats.")
    log.info("")

    fps_time   = time.time()
    fps_frames = 0
    fps        = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            log.error("Failed to read frame from camera")
            break

        # Process recognition
        frame = processor.process_frame(frame)
        frame = processor.draw_overlay(frame)

        # FPS counter
        fps_frames += 1
        elapsed = time.time() - fps_time
        if elapsed >= 1.0:
            fps = fps_frames / elapsed
            fps_frames = 0
            fps_time = time.time()

        cv2.putText(frame, f"FPS: {fps:.1f}",
                    (10, frame.shape[0] - 12),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.45, (100, 100, 100), 1, cv2.LINE_AA)

        # Resize for display
        display = cv2.resize(frame, (DISPLAY_WIDTH, DISPLAY_HEIGHT))
        cv2.imshow('Smart Attendance System', display)

        key = cv2.waitKey(1) & 0xFF
        if key == ord('q'):
            log.info("Quit requested")
            break
        elif key == ord('s'):
            log.info(f"\n📊 Session Stats:")
            log.info(f"   Marked today: {processor.marked_today}")
            log.info(f"   Total marked: {len(processor.marked_today)}\n")

    cap.release()
    cv2.destroyAllWindows()
    log.info("\n✅ Session complete.")
    log.info(f"   Students marked: {len(processor.marked_today)}")
    if processor.marked_today:
        for sid in processor.marked_today:
            idx = processor.known_ids.index(sid) if sid in processor.known_ids else -1
            name = processor.known_names[idx] if idx >= 0 else sid
            log.info(f"   · {name} ({sid})")


# ══════════════════════════════════════════════════════════
#  DATASET BUILDER UTILITY
# ══════════════════════════════════════════════════════════

def capture_student_images(student_id: str, student_name: str, count: int = 20):
    """
    Capture facial images for a new student and save to dataset.
    Usage: python recognize.py --capture STU011 "John Doe" --count 20
    """
    safe_name = student_name.replace(' ', '_')
    save_dir  = Path(DATASET_DIR) / f"{student_id}_{safe_name}"
    save_dir.mkdir(parents=True, exist_ok=True)

    cap = cv2.VideoCapture(0)
    saved = 0

    log.info(f"Capturing {count} images for {student_name}. Press SPACE to capture, Q to quit.")

    while saved < count:
        ret, frame = cap.read()
        if not ret: break

        small = cv2.resize(frame, (0, 0), fx=0.5, fy=0.5)
        rgb   = cv2.cvtColor(small, cv2.COLOR_BGR2RGB)
        locs  = face_recognition.face_locations(rgb)

        display = frame.copy()
        for (t, r, b, l) in locs:
            t, r, b, l = int(t/0.5), int(r/0.5), int(b/0.5), int(l/0.5)
            cv2.rectangle(display, (l, t), (r, b), (80, 220, 80), 2)

        cv2.putText(display, f"Captured: {saved}/{count} | SPACE=capture Q=quit",
                    (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
        cv2.imshow('Capture Mode', display)

        key = cv2.waitKey(1) & 0xFF
        if key == ord(' ') and locs:
            fname = save_dir / f"{saved + 1}.jpg"
            cv2.imwrite(str(fname), frame)
            saved += 1
            log.info(f"Saved {fname}")
        elif key == ord('q'):
            break

    cap.release()
    cv2.destroyAllWindows()
    log.info(f"\n✅ Captured {saved} images for {student_name}")
    log.info(f"   Saved to: {save_dir}")


# ══════════════════════════════════════════════════════════
#  ENTRY POINT
# ══════════════════════════════════════════════════════════

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Smart Attendance — Face Recognition')
    parser.add_argument('--dataset',  default=DATASET_DIR,  help='Dataset directory path')
    parser.add_argument('--backend',  default=BACKEND_URL,  help='Node.js backend URL')
    parser.add_argument('--camera',   default=0, type=int,  help='Camera device index')
    parser.add_argument('--capture',  nargs=2, metavar=('ID', 'NAME'),
                        help='Capture mode: --capture STU001 "Alice Johnson"')
    parser.add_argument('--count',    default=20, type=int, help='Images to capture per student')

    args = parser.parse_args()

    if args.capture:
        capture_student_images(args.capture[0], args.capture[1], args.count)
    else:
        main(args)
