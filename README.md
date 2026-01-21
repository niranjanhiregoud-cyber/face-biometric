Facial Biometric Student Info (Client-side)

Overview
- This is a small demo web app that uses face-api.js to perform face detection and recognition in the browser using the webcam.
- You can enroll students from the webcam (captures a face descriptor) and later recognize them in realtime. Student data is saved to localStorage and can be exported/imported as JSON.

How to use
1. Open `index.html` in a modern browser (Chrome/Edge/Firefox) that supports getUserMedia.
2. Click "Start Recognition" to begin the camera and detection.
3. To enroll a student: click "Enter Enroll Mode", fill the form, ensure your face is visible and click "Enroll From Video".
4. Once enrolled, the app will recognize that student and show their information below the video.

Notes & Limitations
- This demo uses remote model files hosted at https://justadudewhohacks.github.io/face-api.js/models. You can download models and host them locally by changing the MODEL_URL in `main.js`.
- All student data is stored in localStorage on your browser; it's not encrypted nor synced.
- Face recognition is not perfect—use only for demonstration or small, trusted setups.

Files
- `index.html` — main UI
- `styles.css` — basic styling
- `main.js` — detection, enrollment, storage logic
- `README.md` — usage notes

Security & Privacy
- The camera stream never leaves your browser. Model files are fetched from a public host.
- Do not use this as a secure authentication mechanism in production.

License
- Open source demo (use at your own risk).