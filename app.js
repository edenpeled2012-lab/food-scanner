const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-2.0-flash-exp',
];
const geminiUrl = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

const $ = (id) => document.getElementById(id);

const els = {
  video: $('video'),
  canvas: $('canvas'),
  photoPreview: $('photo-preview'),
  captureBtn: $('capture-btn'),
  uploadBtn: $('upload-btn'),
  fileInput: $('file-input'),
  retakeBtn: $('retake-btn'),
  analyzeBtn: $('analyze-btn'),
  captureSection: $('capture-section'),
  resultsSection: $('results-section'),
  historySection: $('history-section'),
  loading: $('loading'),
  resultsContent: $('results-content'),
  errorMessage: $('error-message'),
  errorText: $('error-text'),
  retryBtn: $('retry-btn'),
  saveBtn: $('save-btn'),
  newScanBtn: $('new-scan-btn'),
  foodName: $('food-name'),
  portionInfo: $('portion-info'),
  notesContainer: $('notes-container'),
  notes: $('notes'),
  settingsBtn: $('settings-btn'),
  settingsDialog: $('settings-dialog'),
  apiKeyInput: $('api-key-input'),
  saveKeyBtn: $('save-key-btn'),
  closeSettingsBtn: $('close-settings-btn'),
  historyList: $('history-list'),
  clearHistoryBtn: $('clear-history-btn'),
  totalCalories: $('total-calories'),
  totalProtein: $('total-protein'),
  totalCarbs: $('total-carbs'),
  totalFat: $('total-fat'),
};

let stream = null;
let capturedImageData = null;
let lastResult = null;

function getApiKey() {
  return localStorage.getItem('gemini_api_key') || '';
}

function setApiKey(key) {
  localStorage.setItem('gemini_api_key', key.trim());
}

async function startCamera() {
  try {
    if (stream) return;
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false,
    });
    els.video.srcObject = stream;
  } catch (err) {
    console.warn('Camera unavailable:', err);
  }
}

function stopCamera() {
  if (stream) {
    stream.getTracks().forEach(t => t.stop());
    stream = null;
    els.video.srcObject = null;
  }
}

function capturePhoto() {
  const video = els.video;
  const canvas = els.canvas;
  if (!video.videoWidth) {
    showError('המצלמה עדיין לא מוכנה');
    return;
  }
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);
  capturedImageData = canvas.toDataURL('image/jpeg', 0.85);
  showPreview(capturedImageData);
}

function showPreview(dataUrl) {
  els.photoPreview.src = dataUrl;
  els.photoPreview.classList.add('visible');
  els.video.classList.add('hidden');
  els.captureBtn.hidden = true;
  els.uploadBtn.hidden = true;
  els.retakeBtn.hidden = false;
  els.analyzeBtn.hidden = false;
  stopCamera();
}

function resetCapture() {
  capturedImageData = null;
  els.photoPreview.classList.remove('visible');
  els.photoPreview.src = '';
  els.video.classList.remove('hidden');
  els.captureBtn.hidden = false;
  els.uploadBtn.hidden = false;
  els.retakeBtn.hidden = true;
  els.analyzeBtn.hidden = true;
  startCamera();
}

function handleFileUpload(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (evt) => {
    capturedImageData = evt.target.result;
    showPreview(capturedImageData);
  };
  reader.readAsDataURL(file);
}

async function analyzeImage() {
  const apiKey = getApiKey();
  if (!apiKey) {
    openSettings();
    showError('הזן מפתח API בהגדרות');
    return;
  }
  if (!capturedImageData) {
    showError('אין תמונה לניתוח');
    return;
  }

  switchToResults();
  showLoading();

  const base64 = capturedImageData.split(',')[1];

  const prompt = `נתח את התמונה הזו של אוכל. אם יש מספר פריטים זהה אותם יחד.
החזר תשובה אך ורק בפורמט JSON תקין, ללא טקסט נוסף, ללא markdown, ללא backticks. הפורמט:
{
  "food_name": "שם האוכל בעברית",
  "portion": "תיאור גודל המנה (למשל: צלחת אחת, 200 גרם, כוס)",
  "calories": מספר,
  "protein_g": מספר,
  "carbs_g": מספר,
  "fat_g": מספר,
  "fiber_g": מספר,
  "sugar_g": מספר,
  "notes": "הערות קצרות על הניתוח, כולל רמת ביטחון בהערכה"
}
אם זו לא תמונה של אוכל, החזר {"error": "התמונה אינה מכילה אוכל"}.`;

  const body = {
    contents: [{
      parts: [
        { text: prompt },
        { inline_data: { mime_type: 'image/jpeg', data: base64 } },
      ],
    }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
    },
  };

  let lastErr = null;
  for (const model of GEMINI_MODELS) {
    try {
      const res = await fetch(`${geminiUrl(model)}?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (res.status === 429) {
        lastErr = new Error(`חרגת מהמכסה החינמית של ${model}. ננסה מודל אחר...`);
        console.warn(`429 on ${model}, trying next`);
        continue;
      }

      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`API שגיאה (${res.status}): ${errBody.slice(0, 300)}`);
      }

      const json = await res.json();
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('תשובה ריקה מהשרת');

      const parsed = JSON.parse(text);
      if (parsed.error) {
        showError(parsed.error);
        return;
      }
      lastResult = parsed;
      showResult(parsed);
      return;
    } catch (err) {
      console.error(`${model}:`, err);
      lastErr = err;
    }
  }
  showError((lastErr?.message || 'שגיאה') + '\n\nאם כל המודלים חרגו - נסה שוב מחר, או צור מפתח חדש בפרויקט אחר ב-Google Cloud.');
}

function showLoading() {
  els.loading.hidden = false;
  els.resultsContent.hidden = true;
  els.errorMessage.hidden = true;
}

function showResult(data) {
  els.loading.hidden = true;
  els.errorMessage.hidden = true;
  els.resultsContent.hidden = false;

  els.foodName.textContent = data.food_name || 'לא ידוע';
  els.portionInfo.textContent = data.portion ? `מנה: ${data.portion}` : '';
  $('calories').textContent = Math.round(data.calories ?? 0);
  $('protein').textContent = (data.protein_g ?? 0).toFixed(1);
  $('carbs').textContent = (data.carbs_g ?? 0).toFixed(1);
  $('fat').textContent = (data.fat_g ?? 0).toFixed(1);
  $('fiber').textContent = (data.fiber_g ?? 0).toFixed(1);
  $('sugar').textContent = (data.sugar_g ?? 0).toFixed(1);

  if (data.notes) {
    els.notesContainer.hidden = false;
    els.notes.textContent = data.notes;
  } else {
    els.notesContainer.hidden = true;
  }
}

function showError(message) {
  els.loading.hidden = true;
  els.resultsContent.hidden = true;
  els.errorMessage.hidden = false;
  els.errorText.textContent = message;
}

function switchToResults() {
  els.captureSection.hidden = true;
  els.resultsSection.hidden = false;
  els.historySection.hidden = true;
}

function switchToCapture() {
  els.captureSection.hidden = false;
  els.resultsSection.hidden = true;
  els.historySection.hidden = true;
  resetCapture();
  setActiveNav('capture');
}

function switchToHistory() {
  els.captureSection.hidden = true;
  els.resultsSection.hidden = true;
  els.historySection.hidden = false;
  renderHistory();
  setActiveNav('history');
  stopCamera();
}

function setActiveNav(view) {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
}

function getHistory() {
  try {
    return JSON.parse(localStorage.getItem('food_history') || '[]');
  } catch {
    return [];
  }
}

function saveToHistory() {
  if (!lastResult) return;
  const history = getHistory();
  history.unshift({
    ...lastResult,
    timestamp: Date.now(),
    id: crypto.randomUUID(),
  });
  localStorage.setItem('food_history', JSON.stringify(history.slice(0, 200)));
  els.saveBtn.textContent = '✓ נשמר';
  els.saveBtn.disabled = true;
  setTimeout(() => {
    els.saveBtn.textContent = '💾 שמור בהיסטוריה';
    els.saveBtn.disabled = false;
  }, 1500);
}

function deleteHistoryItem(id) {
  const history = getHistory().filter(item => item.id !== id);
  localStorage.setItem('food_history', JSON.stringify(history));
  renderHistory();
}

function clearHistory() {
  if (!confirm('למחוק את כל ההיסטוריה?')) return;
  localStorage.removeItem('food_history');
  renderHistory();
}

function isToday(ts) {
  const d = new Date(ts);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() &&
         d.getMonth() === now.getMonth() &&
         d.getDate() === now.getDate();
}

function renderHistory() {
  const history = getHistory();
  const todayItems = history.filter(item => isToday(item.timestamp));

  const totals = todayItems.reduce((acc, item) => ({
    calories: acc.calories + (item.calories || 0),
    protein: acc.protein + (item.protein_g || 0),
    carbs: acc.carbs + (item.carbs_g || 0),
    fat: acc.fat + (item.fat_g || 0),
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 });

  els.totalCalories.textContent = Math.round(totals.calories);
  els.totalProtein.textContent = totals.protein.toFixed(1);
  els.totalCarbs.textContent = totals.carbs.toFixed(1);
  els.totalFat.textContent = totals.fat.toFixed(1);

  els.historyList.innerHTML = history.length === 0
    ? '<li style="text-align:center;color:var(--text-muted);padding:1rem">אין רשומות עדיין</li>'
    : history.map(item => {
        const d = new Date(item.timestamp);
        const dateStr = d.toLocaleDateString('he-IL') + ' ' + d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
        return `
          <li class="history-item">
            <div class="info">
              <div class="name">${escapeHtml(item.food_name || 'לא ידוע')}</div>
              <div class="meta">${Math.round(item.calories || 0)} קל' · ${(item.protein_g || 0).toFixed(1)}ג חלבון · ${dateStr}</div>
            </div>
            <button class="delete" data-id="${item.id}" aria-label="מחק">🗑️</button>
          </li>
        `;
      }).join('');

  els.historyList.querySelectorAll('.delete').forEach(btn => {
    btn.addEventListener('click', () => deleteHistoryItem(btn.dataset.id));
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function openSettings() {
  els.apiKeyInput.value = getApiKey();
  els.settingsDialog.showModal();
}

function closeSettings() {
  els.settingsDialog.close();
}

function saveSettings() {
  const key = els.apiKeyInput.value.trim();
  if (key) setApiKey(key);
  closeSettings();
}

els.captureBtn.addEventListener('click', capturePhoto);
els.uploadBtn.addEventListener('click', () => els.fileInput.click());
els.fileInput.addEventListener('change', handleFileUpload);
els.retakeBtn.addEventListener('click', resetCapture);
els.analyzeBtn.addEventListener('click', analyzeImage);
els.retryBtn.addEventListener('click', analyzeImage);
els.saveBtn.addEventListener('click', saveToHistory);
els.newScanBtn.addEventListener('click', switchToCapture);
els.settingsBtn.addEventListener('click', openSettings);
els.saveKeyBtn.addEventListener('click', saveSettings);
els.closeSettingsBtn.addEventListener('click', closeSettings);
els.clearHistoryBtn.addEventListener('click', clearHistory);

document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.view === 'capture') switchToCapture();
    else if (btn.dataset.view === 'history') switchToHistory();
  });
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW registration failed:', err));
}

if (!getApiKey()) {
  setTimeout(openSettings, 300);
}

startCamera();
