const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-2.0-flash-exp',
];
const geminiUrl = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

const MEAL_TYPES = [
  { id: 'breakfast', label: 'בוקר',   emoji: '🌅' },
  { id: 'lunch',     label: 'צהריים', emoji: '☀️' },
  { id: 'dinner',    label: 'ערב',    emoji: '🌙' },
  { id: 'snack',     label: 'חטיף',   emoji: '🍿' },
];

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
  prepBadge: $('prep-badge'),
  confidenceBadge: $('confidence-badge'),
  itemsContainer: $('items-container'),
  itemsList: $('items-list'),
  mealSelector: $('meal-selector'),
  notesContainer: $('notes-container'),
  notes: $('notes'),
  settingsBtn: $('settings-btn'),
  settingsDialog: $('settings-dialog'),
  apiKeyInput: $('api-key-input'),
  calorieGoalInput: $('calorie-goal-input'),
  saveKeyBtn: $('save-key-btn'),
  closeSettingsBtn: $('close-settings-btn'),
  historyList: $('history-list'),
  clearHistoryBtn: $('clear-history-btn'),
  totalCalories: $('total-calories'),
  totalProtein: $('total-protein'),
  totalCarbs: $('total-carbs'),
  totalFat: $('total-fat'),
  goalProgressFill: $('goal-progress-fill'),
  goalProgressText: $('goal-progress-text'),
  goalRemaining: $('goal-remaining'),
  macroBarProtein: $('macro-bar-protein'),
  macroBarCarbs: $('macro-bar-carbs'),
  macroBarFat: $('macro-bar-fat'),
  macroLegendProtein: $('macro-legend-protein'),
  macroLegendCarbs: $('macro-legend-carbs'),
  macroLegendFat: $('macro-legend-fat'),
  mealFilter: $('meal-filter'),
};

let stream = null;
let capturedImageData = null;
let lastResult = null;
let selectedMeal = autoMealByTime();
let historyFilter = 'all';

function autoMealByTime(date = new Date()) {
  const h = date.getHours();
  if (h >= 5  && h <= 10) return 'breakfast';
  if (h >= 11 && h <= 15) return 'lunch';
  if (h >= 17 && h <= 21) return 'dinner';
  return 'snack';
}

function getApiKey() {
  return localStorage.getItem('gemini_api_key') || '';
}

function setApiKey(key) {
  localStorage.setItem('gemini_api_key', key.trim());
}

function getCalorieGoal() {
  const v = parseInt(localStorage.getItem('calorie_goal') || '2000', 10);
  return isFinite(v) && v > 0 ? v : 2000;
}

function setCalorieGoal(v) {
  const n = parseInt(v, 10);
  if (isFinite(n) && n > 0) localStorage.setItem('calorie_goal', String(n));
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
  capturedImageData = canvas.toDataURL('image/jpeg', 0.9);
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

  const prompt = `אתה תזונאי מומחה. נתח בקפידה את תמונת האוכל.

שלבי החשיבה (חובה לעבור עליהם פנימית לפני שאתה עונה):
1. **זיהוי** - מה רואים? סוג המאכל וכל הרכיבים הנראים.
2. **שיטת הכנה** (קריטי - משפיעה דרמטית על הקלוריות!) - מטוגן בשמן עמוק / מטוגן רגיל / אפוי / מבושל / אדים / על הגריל / חי / נא. שמן וחמאה מוסיפים הרבה קלוריות שלא רואים.
3. **הערכת גודל מנה** - השתמש בעצמי הפניה: צלחת רגילה ~25ס"מ, צלחת קטנה ~20ס"מ, כף ~15מ"ל, כפית ~5מ"ל, אגרוף ~150-200ג', יד פתוחה ~100ג'. הערך משקל בגרמים.
4. **דיוק** - השתמש בערכים תזונתיים אמיתיים (USDA / חברה לבריאות הציבור). היזהר מערכים אופטימיים מדי.
5. **אם יש כמה פריטים** - פרק לרכיבים נפרדים והערך כל אחד; הסכום של items חייב להתאים לסך הכולל.

החזר JSON תקין בלבד, ללא markdown, ללא backticks:
{
  "food_name": "שם תמציתי בעברית (אם זו צלחת מורכבת - תן שם משולב כמו 'בוקר ישראלי' או 'צלחת חומוס')",
  "portion": "תיאור מלא כולל משקל מוערך בגרמים",
  "preparation": "שיטת הכנה ראשית (למשל: מטוגן בשמן עמוק)",
  "items": [
    {"name": "פריט", "amount": "כמות+משקל", "calories": מספר, "protein_g": מספר, "carbs_g": מספר, "fat_g": מספר}
  ],
  "calories": סכום_קלוריות,
  "protein_g": חלבון_בגרמים,
  "carbs_g": פחמימות_בגרמים,
  "fat_g": שומן_בגרמים,
  "fiber_g": סיבים_בגרמים,
  "sugar_g": סוכר_בגרמים,
  "confidence": "high" או "medium" או "low",
  "confidence_reason": "הסבר קצר ברמת הביטחון (מה ברור, מה לא)",
  "notes": "הערות, אי-וודאויות, וטיפ אחד לצילום טוב יותר אם רלוונטי"
}

אם זו לא תמונת אוכל החזר: {"error": "התמונה אינה מכילה אוכל"}`;

  const body = {
    contents: [{
      parts: [
        { text: prompt },
        { inline_data: { mime_type: 'image/jpeg', data: base64 } },
      ],
    }],
    generationConfig: {
      temperature: 0.15,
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
      selectedMeal = autoMealByTime();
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
  els.portionInfo.textContent = data.portion || '';
  els.portionInfo.hidden = !data.portion;

  if (data.preparation) {
    els.prepBadge.textContent = `🍳 ${data.preparation}`;
    els.prepBadge.hidden = false;
  } else {
    els.prepBadge.hidden = true;
  }

  renderConfidence(data.confidence, data.confidence_reason);

  $('calories').textContent = Math.round(data.calories ?? 0);
  $('protein').textContent = (data.protein_g ?? 0).toFixed(1);
  $('carbs').textContent = (data.carbs_g ?? 0).toFixed(1);
  $('fat').textContent = (data.fat_g ?? 0).toFixed(1);
  $('fiber').textContent = (data.fiber_g ?? 0).toFixed(1);
  $('sugar').textContent = (data.sugar_g ?? 0).toFixed(1);

  renderItems(data.items);
  renderMealSelector();

  if (data.notes) {
    els.notesContainer.hidden = false;
    els.notes.textContent = data.notes;
  } else {
    els.notesContainer.hidden = true;
  }

  els.saveBtn.textContent = '💾 שמור בהיסטוריה';
  els.saveBtn.disabled = false;
}

function renderConfidence(level, reason) {
  if (!level) {
    els.confidenceBadge.hidden = true;
    return;
  }
  const map = {
    high:   { label: 'ביטחון גבוה',  cls: 'conf-high',   icon: '✓' },
    medium: { label: 'ביטחון בינוני', cls: 'conf-medium', icon: '~' },
    low:    { label: 'ביטחון נמוך',  cls: 'conf-low',    icon: '?' },
  };
  const info = map[level] || map.medium;
  els.confidenceBadge.className = `confidence-badge ${info.cls}`;
  els.confidenceBadge.innerHTML = `<span class="conf-icon">${info.icon}</span><span>${info.label}</span>`;
  if (reason) els.confidenceBadge.title = reason;
  els.confidenceBadge.hidden = false;
}

function renderItems(items) {
  if (!Array.isArray(items) || items.length < 2) {
    els.itemsContainer.hidden = true;
    return;
  }
  els.itemsContainer.hidden = false;
  els.itemsList.innerHTML = items.map(it => `
    <li class="item-row">
      <div class="item-main">
        <div class="item-name">${escapeHtml(it.name || '')}</div>
        <div class="item-amount">${escapeHtml(it.amount || '')}</div>
      </div>
      <div class="item-cals">${Math.round(it.calories || 0)} קל'</div>
    </li>
  `).join('');
}

function renderMealSelector() {
  els.mealSelector.innerHTML = MEAL_TYPES.map(m => `
    <button type="button" class="meal-pill ${m.id === selectedMeal ? 'active' : ''}" data-meal="${m.id}">
      <span class="meal-emoji">${m.emoji}</span>
      <span>${m.label}</span>
    </button>
  `).join('');
  els.mealSelector.querySelectorAll('.meal-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedMeal = btn.dataset.meal;
      renderMealSelector();
    });
  });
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
    meal_type: selectedMeal,
    timestamp: Date.now(),
    id: crypto.randomUUID(),
  });
  localStorage.setItem('food_history', JSON.stringify(history.slice(0, 200)));
  els.saveBtn.textContent = '✓ נשמר';
  els.saveBtn.disabled = true;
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
    protein:  acc.protein  + (item.protein_g || 0),
    carbs:    acc.carbs    + (item.carbs_g || 0),
    fat:      acc.fat      + (item.fat_g || 0),
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 });

  els.totalCalories.textContent = Math.round(totals.calories);
  els.totalProtein.textContent  = totals.protein.toFixed(1);
  els.totalCarbs.textContent    = totals.carbs.toFixed(1);
  els.totalFat.textContent      = totals.fat.toFixed(1);

  renderGoalProgress(totals.calories);
  renderMacroBars(totals);
  renderMealFilter(history);

  const filtered = historyFilter === 'all'
    ? history
    : history.filter(it => (it.meal_type || 'snack') === historyFilter);

  els.historyList.innerHTML = filtered.length === 0
    ? '<li class="empty-history">אין רשומות עדיין</li>'
    : filtered.map(item => {
        const d = new Date(item.timestamp);
        const dateStr = d.toLocaleDateString('he-IL') + ' ' + d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
        const meal = MEAL_TYPES.find(m => m.id === (item.meal_type || 'snack')) || MEAL_TYPES[3];
        return `
          <li class="history-item">
            <div class="info">
              <div class="name">
                <span class="meal-tag" title="${meal.label}">${meal.emoji}</span>
                ${escapeHtml(item.food_name || 'לא ידוע')}
              </div>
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

function renderGoalProgress(calories) {
  const goal = getCalorieGoal();
  const pct = Math.min(100, Math.round((calories / goal) * 100));
  const remaining = Math.max(0, Math.round(goal - calories));
  const over = calories > goal;

  els.goalProgressFill.style.width = `${pct}%`;
  els.goalProgressFill.classList.toggle('warn',   pct >= 80 && !over);
  els.goalProgressFill.classList.toggle('danger', over);

  els.goalProgressText.textContent = `${Math.round(calories)} / ${goal} קל'`;
  els.goalRemaining.textContent = over
    ? `חרגת ב-${Math.round(calories - goal)} קל'`
    : `נשארו ${remaining} קל'`;
  els.goalRemaining.classList.toggle('over', over);
}

function renderMacroBars({ protein, carbs, fat }) {
  const pCal = protein * 4;
  const cCal = carbs   * 4;
  const fCal = fat     * 9;
  const total = pCal + cCal + fCal;
  if (total === 0) {
    els.macroBarProtein.style.width = '0%';
    els.macroBarCarbs.style.width   = '0%';
    els.macroBarFat.style.width     = '0%';
    els.macroLegendProtein.textContent = '0%';
    els.macroLegendCarbs.textContent   = '0%';
    els.macroLegendFat.textContent     = '0%';
    return;
  }
  const pPct = Math.round((pCal / total) * 100);
  const cPct = Math.round((cCal / total) * 100);
  const fPct = 100 - pPct - cPct;
  els.macroBarProtein.style.width = `${pPct}%`;
  els.macroBarCarbs.style.width   = `${cPct}%`;
  els.macroBarFat.style.width     = `${fPct}%`;
  els.macroLegendProtein.textContent = `${pPct}%`;
  els.macroLegendCarbs.textContent   = `${cPct}%`;
  els.macroLegendFat.textContent     = `${fPct}%`;
}

function renderMealFilter(history) {
  const counts = history.reduce((acc, it) => {
    const k = it.meal_type || 'snack';
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});
  const filters = [
    { id: 'all', label: 'הכל', emoji: '📋' },
    ...MEAL_TYPES,
  ];
  els.mealFilter.innerHTML = filters.map(f => {
    const count = f.id === 'all' ? history.length : (counts[f.id] || 0);
    return `
      <button type="button" class="filter-pill ${f.id === historyFilter ? 'active' : ''}" data-filter="${f.id}">
        <span>${f.emoji}</span>
        <span>${f.label}</span>
        <span class="filter-count">${count}</span>
      </button>
    `;
  }).join('');
  els.mealFilter.querySelectorAll('.filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      historyFilter = btn.dataset.filter;
      renderHistory();
    });
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function openSettings() {
  els.apiKeyInput.value = getApiKey();
  els.calorieGoalInput.value = getCalorieGoal();
  els.settingsDialog.showModal();
}

function closeSettings() {
  els.settingsDialog.close();
}

function saveSettings() {
  const key = els.apiKeyInput.value.trim();
  if (key) setApiKey(key);
  setCalorieGoal(els.calorieGoalInput.value);
  closeSettings();
  if (!els.historySection.hidden) renderHistory();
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
