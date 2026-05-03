@echo off
REM Run a local HTTPS server so the camera works on phones (browsers require HTTPS for camera access).
REM First time: pip install pyOpenSSL
echo Starting server on http://localhost:8000
echo From your phone, open: http://YOUR_PC_IP:8000  (run "ipconfig" to find your IP)
echo Note: For camera to work on phone, you may need HTTPS or use Chrome's localhost exception.
python -m http.server 8000
