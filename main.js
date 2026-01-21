// main.js - simple enrollment + recognition using face-api.js
// Works fully client-side. Student DB stored in localStorage as "studentDB".

const video = document.getElementById('video');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const enrollModeBtn = document.getElementById('enrollModeBtn');
const enrollForm = document.getElementById('enrollForm');
const enrollSection = document.getElementById('enrollSection');
const studentsList = document.getElementById('studentsList');
const detectedDetails = document.getElementById('studentDetails');
const exportBtn = document.getElementById('exportBtn');
const importBtn = document.getElementById('importBtn');
const fileInput = document.getElementById('fileInput');

// Attendance UI elements
const attendanceTable = document.getElementById('attendanceTable');
const clearAttendanceBtn = document.getElementById('clearAttendanceBtn');

let detectionInterval = null;
let running = false;
let enrollMode = false;
let faceMatcher = null;
let labeledDescriptors = []; // for face matcher

async function loadModels() {
  // Using public model files hosted by the original author
  const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models';
  await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
  await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
  await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL);
}

async function startVideo() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: {} });
    video.srcObject = stream;
    await video.play();
  } catch (err) {
    alert('Could not access camera: ' + err.message);
  }
}

function stopVideo() {
  const stream = video.srcObject;
  if (stream) {
    stream.getTracks().forEach(t => t.stop());
    video.srcObject = null;
  }
}

function saveDB() {
  localStorage.setItem('studentDB', JSON.stringify(labeledDescriptors.map(ld => ({
    label: ld.label,
    info: ld.info,
    descriptors: ld.descriptors.map(d => Array.from(d))
  }))));
}

function loadDB() {
  const raw = localStorage.getItem('studentDB');
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return arr.map(item => ({label: item.label, info: item.info, descriptors: item.descriptors.map(d => new Float32Array(d))}));
  } catch (e) {
    console.error('Failed to parse DB', e);
    return [];
  }
}

function rebuildMatcher() {
  const db = loadDB();
  labeledDescriptors = db.map(item => {
    return new faceapi.LabeledFaceDescriptors(item.label, item.descriptors);
  });
  if (labeledDescriptors.length) {
    faceMatcher = new faceapi.FaceMatcher(labeledDescriptors, 0.5);
  } else {
    faceMatcher = null;
  }
  renderStudentsList(db);
}

function renderStudentsList(db) {
  studentsList.innerHTML = '';
  db.forEach((s, idx) => {
    const li = document.createElement('li');
    li.innerHTML = `<div><strong>${escapeHtml(s.label)}</strong> — ${escapeHtml(s.info.studentId || '')}</div>`;
    const btns = document.createElement('div');
    const del = document.createElement('button');
    del.textContent = 'Delete';
    del.onclick = () => { if (confirm('Delete this student?')) { removeStudent(idx); } };
    btns.appendChild(del);
    li.appendChild(btns);
    studentsList.appendChild(li);
  });
}

function removeStudent(index) {
  const db = loadDB();
  db.splice(index, 1);
  localStorage.setItem('studentDB', JSON.stringify(db));
  rebuildMatcher();
}

function escapeHtml(s){ if(!s) return ''; return s.replace(/[&<>"]+/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"})[c]||c); }

// Attendance helpers
function loadAttendanceLog(){ const raw = localStorage.getItem('attendanceLog'); return raw ? JSON.parse(raw) : []; }
function saveAttendanceLog(log){ localStorage.setItem('attendanceLog', JSON.stringify(log)); }
function renderAttendanceLog(){ if(!attendanceTable) return; const log = loadAttendanceLog(); const tbody = attendanceTable.querySelector('tbody'); tbody.innerHTML = ''; log.slice().reverse().forEach(entry => { const tr = document.createElement('tr'); tr.innerHTML = `<td>${entry.date}</td><td>${entry.time}</td><td>${entry.day}</td><td>${escapeHtml(entry.name||'')}</td><td>${escapeHtml(entry.studentId||'')}</td><td class="status ${entry.status.toLowerCase()}">${escapeHtml(entry.status)}</td>`; tbody.appendChild(tr); }); }

function addAttendanceEntry({name, studentId, status}){ if(!attendanceTable) return; const now = new Date(); const date = now.toLocaleDateString(); const time = now.toLocaleTimeString(); const day = now.toLocaleDateString(undefined,{weekday:'long'}); window._lastAttendanceTimestamps = window._lastAttendanceTimestamps || {}; const key = `${name}::${status}`; const last = window._lastAttendanceTimestamps[key] || 0; if(Date.now() - last < 60000) return; window._lastAttendanceTimestamps[key] = Date.now(); const log = loadAttendanceLog(); log.push({date,time,day,name,studentId,status}); saveAttendanceLog(log); renderAttendanceLog(); }

if (clearAttendanceBtn) clearAttendanceBtn.onclick = () => { if (confirm('Clear attendance log?')) { localStorage.removeItem('attendanceLog'); renderAttendanceLog(); } };

async function enrollFromVideo(formValues) {
  const options = new faceapi.TinyFaceDetectorOptions();
  const detection = await faceapi.detectSingleFace(video, options).withFaceLandmarks().withFaceDescriptor();
  if (!detection) throw new Error('No face detected. Make sure your face is visible and well-lit.');
  const desc = detection.descriptor;
  const db = loadDB();
  db.push({ label: formValues.name, info: formValues, descriptors: [Array.from(desc)] });
  localStorage.setItem('studentDB', JSON.stringify(db));
  rebuildMatcher();
}

async function startRecognitionLoop() {
  if (!video.srcObject) {
    await startVideo();
  }
  running = true;
  startBtn.disabled = true; stopBtn.disabled = false;

  const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.5 });
  detectionInterval = setInterval(async () => {
    if (video.paused || video.ended) return;
    const detections = await faceapi.detectAllFaces(video, options).withFaceLandmarks().withFaceDescriptors();
    if (!detections.length) {
      detectedDetails.innerHTML = 'No face detected';
      addAttendanceEntry({ name: 'No face', studentId: '', status: 'Absent' });
      drawOverlay([]);
      return;
    }

    drawOverlay(detections.map(d => d.detection));

    if (!faceMatcher) {
      detectedDetails.innerHTML = 'No enrolled students';
      return;
    }

    const best = detections.map(d => faceMatcher.findBestMatch(d.descriptor));
    const db = loadDB();
    
    // Display ALL detected faces
    let foundAny = false;
    const cardsHTML = best.map((match, idx) => {
      if (match && match.label !== 'unknown') {
        foundAny = true;
        const student = db.find(s => s.label === match.label);
        if (student) {
          addAttendanceEntry({ name: match.label, studentId: student.info.studentId || '', status: 'Present' });
          const confidence = Math.max(0, Math.min(100, (100 - match.distance * 100))).toFixed(1);
          return `<div class="student-card">
            <strong>${escapeHtml(match.label)}</strong>
            <div class="info-item"><span class="confidence">✓ ${confidence}%</span></div>
            <div class="info-item"><strong>ID:</strong> ${escapeHtml(student.info.studentId || 'N/A')}</div>
            <div class="info-item"><strong>Class:</strong> ${escapeHtml(student.info.className || 'N/A')}</div>
            ${student.info.extra ? `<div class="info-item"><strong>Info:</strong> ${escapeHtml(student.info.extra)}</div>` : ''}
          </div>`;
        }
      } else {
        return `<div class="student-card unknown">
          <strong>Unknown Face ${idx + 1}</strong>
          <div class="info-item">Not Enrolled</div>
        </div>`;
      }
    }).join('');
    
    detectedDetails.innerHTML = foundAny || best.length > 0 ? cardsHTML : 'No face detected';

  }, 400);
}

function drawOverlay(detections) {
  const canvas = document.getElementById('overlay');
  const displaySize = { width: video.videoWidth, height: video.videoHeight };
  faceapi.matchDimensions(canvas, displaySize);
  const ctx = canvas.getContext('2d');
  canvas.width = displaySize.width; canvas.height = displaySize.height;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  detections.forEach(det => {
    const box = det.box;
    ctx.strokeStyle = '#00b4d8';
    ctx.lineWidth = 2; ctx.strokeRect(box.x, box.y, box.width, box.height);
  });
}

function stopRecognition() {
  running = false; startBtn.disabled = false; stopBtn.disabled = true;
  clearInterval(detectionInterval); detectionInterval = null;
  detectedDetails.innerHTML = 'Stopped';
}

// Wire UI
startBtn.onclick = async () => {
  try {
    await startRecognitionLoop();
  } catch (e) {
    alert('Failed to start recognition: ' + e.message);
  }
};
stopBtn.onclick = () => { stopRecognition(); stopVideo(); };
enrollModeBtn.onclick = () => { enrollMode = !enrollMode; enrollSection.style.display = enrollMode ? 'block' : 'none'; enrollModeBtn.textContent = enrollMode ? 'Exit Enroll Mode' : 'Enter Enroll Mode'; };

enrollForm.onsubmit = async (e) => {
  e.preventDefault();
  const name = document.getElementById('name').value.trim();
  const studentId = document.getElementById('studentId').value.trim();
  const className = document.getElementById('className').value.trim();
  const extra = document.getElementById('extra').value.trim();
  if (!name || !studentId) { alert('Please provide name and student id'); return; }
  try {
    await enrollFromVideo({ name, studentId, className, extra });
    alert('Enrolled ' + name);
    enrollForm.reset();
  } catch (err) {
    alert(err.message);
  }
};

exportBtn.onclick = () => {
  const raw = localStorage.getItem('studentDB') || '[]';
  const blob = new Blob([raw], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'studentDB.json'; a.click(); URL.revokeObjectURL(url);
};

importBtn.onclick = () => fileInput.click();
fileInput.onchange = async () => {
  const files = fileInput.files;
  if (files.length === 0) return;
  
  const existingDB = loadDB();
  let mergedDB = JSON.parse(JSON.stringify(existingDB));
  let importedCount = 0;
  
  for (let file of files) {
    try {
      const content = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(file);
      });
      
      const parsed = JSON.parse(content);
      if (!Array.isArray(parsed)) {
        alert(`File ${file.name} has invalid format`);
        continue;
      }
      
      // Merge students from this file
      parsed.forEach(importedStudent => {
        const existingIdx = mergedDB.findIndex(s => 
          s.label === importedStudent.label && 
          s.info.studentId === importedStudent.info.studentId
        );
        
        if (existingIdx >= 0) {
          // Merge descriptors for duplicate student
          mergedDB[existingIdx].descriptors = [
            ...mergedDB[existingIdx].descriptors,
            ...importedStudent.descriptors
          ];
        } else {
          // Add new student
          mergedDB.push(importedStudent);
          importedCount++;
        }
      });
    } catch(e) {
      alert(`Error reading file ${file.name}: ` + e.message);
    }
  }
  
  localStorage.setItem('studentDB', JSON.stringify(mergedDB));
  rebuildMatcher();
  alert(`Import complete! Added ${importedCount} new students. Total: ${mergedDB.length} students.`);
  fileInput.value = '';
};

// Init
(async function init(){
  document.getElementById('enrollSection').style.display = 'none';
  try {
    await loadModels();
  } catch (e) {
    alert('Failed to load models: ' + e.message);
    return;
  }
  rebuildMatcher();
  renderAttendanceLog();
})();
