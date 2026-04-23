import cv2
import os
import numpy as np
import requests
import time

dataset_path = "face_recognition_module/dataset"

# auto create dataset folder
if not os.path.exists(dataset_path):
    os.makedirs(dataset_path)

face_cascade = cv2.CascadeClassifier(
    cv2.data.haarcascades + 'haarcascade_frontalface_default.xml'
)

# 🔍 Simple face matching using histogram
def is_same_face(img1, img2):
    img1 = cv2.resize(img1, (100, 100))
    img2 = cv2.resize(img2, (100, 100))

    hist1 = cv2.calcHist([img1], [0], None, [256], [0,256])
    hist2 = cv2.calcHist([img2], [0], None, [256], [0,256])

    score = cv2.compareHist(hist1, hist2, cv2.HISTCMP_CORREL)
    return score > 0.8  # threshold

cap = cv2.VideoCapture(0)

last_mark_time = 0

while True:
    ret, frame = cap.read()
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

    faces = face_cascade.detectMultiScale(gray, 1.3, 5)

    for (x, y, w, h) in faces:
        face_img = frame[y:y+h, x:x+w]

        cv2.rectangle(frame, (x,y), (x+w,y+h), (0,255,0), 2)

        if time.time() - last_mark_time > 5:

            matched_id = None

            # 🔍 check existing dataset
            for file in os.listdir(dataset_path):
                path = os.path.join(dataset_path, file)
                saved_img = cv2.imread(path)

                if saved_img is not None and is_same_face(face_img, saved_img):
                    matched_id = file.split(".")[0]
                    break

            # 🆕 NEW STUDENT
            if matched_id is None:
                student_count = len(os.listdir(dataset_path)) + 1
                matched_id = f"STU{student_count:03d}"

                file_path = f"{dataset_path}/{matched_id}.jpg"
                cv2.imwrite(file_path, face_img)

                print(f"🆕 New student created: {matched_id}")

                # add to DB
                requests.post(
                    "http://localhost:3000/api/students",
                    json={
                        "student_id": matched_id,
                        "name": f"Student_{student_count}"
                    }
                )

            else:
                print(f"✅ Recognized: {matched_id}")

            # 📡 mark attendance
            try:
                res = requests.post(
                    "http://localhost:3000/api/attendance/mark",
                    json={
                        "student_id": matched_id,
                        "confidence": 90
                    }
                )
                print("SERVER:", res.json())

            except Exception as e:
                print("❌ Backend error:", e)

            last_mark_time = time.time()

    cv2.imshow("Auto Attendance System", frame)

    if cv2.waitKey(1) == 27:
        break

cap.release()
cv2.destroyAllWindows()