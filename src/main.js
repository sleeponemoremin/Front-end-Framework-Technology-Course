import {
  isLoggedIn,
  login as apiLogin,
  register as apiRegister,
  clearUserId,
  addRecord,
  getAllRecord,
  getTodayData,
  delRecord,
  getUserInfo
} from './api/drink.js';

const STORAGE_KEY = 'aquaPetState';
const RING_CIRCUMFERENCE = 2 * Math.PI * 50;
const LOOK_RADIUS = 240;
const MAX_PUPIL_OFFSET = 7.5;
const IDLE_TIMEOUT = 60 * 1000;

const IDLE_BUBBLE_TEXTS = [
  '该喝水啦～',
  '小口水，润润喉吧',
  '你有多久没喝水了呀？',
  '记得补充水分哦',
  '喝水是对自己的温柔',
  '一起来杯水吧～',
  '专注之余，喝口水',
  '水伴在等你喝水呢',
  '身体需要水的滋养',
  '一小口，也是进步',
];

const DRINK_BUBBLE_TEXTS = [
  '喝得好棒～',
  '清润又解渴',
  '身体在感谢你',
  '继续保持哦',
  '活力 +1',
  '咕嘟咕嘟，好喝',
];

function getTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getRelativeDateKey(offsetDays) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDayLabel(dateKey) {
  const today = getTodayKey();
  if (dateKey === today) return '今天';
  const yesterday = getRelativeDateKey(-1);
  if (dateKey === yesterday) return '昨天';
  const date = new Date(dateKey);
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return weekdays[date.getDay()];
}

function formatTime(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function randomFrom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

const defaultState = {
  version: 5,
  position: null,
  hydration: {
    dailyGoal: 2000,
    dailyData: {},
    panelMinimized: false,
    reminder: {
      enabled: false,
      intervalMinutes: 60,
    },
    lastActiveDate: null,
  },
  pet: {
    name: '水伴',
    mood: 'calm',
    skin: 'default',
    level: 1,
    exp: 0,
  },
  settings: {
    soundEnabled: false,
    notifications: false,
  },
  tips: null,
};

const DEFAULT_TIPS = [
  '晨起一杯温水，帮助身体唤醒代谢。',
  '工作间隙小口慢饮，保持专注与水润。',
  '把水杯放在视线可及处，养成主动喝水的好习惯。',
];

function getDefaultState() {
  return JSON.parse(JSON.stringify(defaultState));
}

function loadState() {
  let state;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      state = getDefaultState();
    } else {
      const saved = JSON.parse(raw);
      state = sanitizeState(saved);
    }
  } catch (err) {
    console.warn('[水伴桌宠] 读取本地状态失败，使用默认状态', err);
    state = getDefaultState();
  }

  const today = getTodayKey();
  if (state.hydration.lastActiveDate !== today) {
    state.hydration.lastActiveDate = today;
    if (!state.hydration.dailyData[today]) {
      state.hydration.dailyData[today] = { intake: 0, records: [] };
    }
    saveState(state);
  }

  return state;
}

function sanitizeState(saved) {
  const state = getDefaultState();

  if (typeof saved.version === 'number') state.version = saved.version;
  if (saved.position && typeof saved.position.x === 'number' && typeof saved.position.y === 'number') {
    state.position = { x: saved.position.x, y: saved.position.y };
  }
  if (saved.pet && typeof saved.pet === 'object') {
    state.pet.name = saved.pet.name || '水伴';
    state.pet.mood = saved.pet.mood || 'calm';
    state.pet.skin = ['default', 'strawberry', 'lemon'].includes(saved.pet.skin) ? saved.pet.skin : 'default';
    state.pet.level = Math.max(1, parseInt(saved.pet.level, 10) || 1);
    state.pet.exp = Math.max(0, parseInt(saved.pet.exp, 10) || 0);
  }
  if (saved.settings && typeof saved.settings === 'object') {
    state.settings.soundEnabled = !!saved.settings.soundEnabled;
    state.settings.notifications = !!saved.settings.notifications;
  }

  if (saved.tips && Array.isArray(saved.tips)) {
    const validTips = saved.tips.filter((t) => typeof t === 'string' && t.trim().length > 0);
    if (validTips.length > 0) state.tips = validTips;
  }

  if (saved.hydration && typeof saved.hydration === 'object') {
    const h = saved.hydration;

    state.hydration.dailyGoal = clampInt(h.dailyGoal, 500, 10000, 2000);
    state.hydration.panelMinimized = !!h.panelMinimized;

    if (h.reminder && typeof h.reminder === 'object') {
      state.hydration.reminder.enabled = !!h.reminder.enabled;
      state.hydration.reminder.intervalMinutes = clampInt(h.reminder.intervalMinutes, 1, 180, 60);
    }

    if (h.lastActiveDate && typeof h.lastActiveDate === 'string') {
      state.hydration.lastActiveDate = h.lastActiveDate;
    }

    if (h.dailyData && typeof h.dailyData === 'object') {
      const cleaned = {};
      Object.keys(h.dailyData).forEach((key) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
        const entry = h.dailyData[key];
        if (!entry || typeof entry !== 'object') return;

        const intake = Math.max(0, parseInt(entry.intake, 10) || 0);
        let records = [];
        if (Array.isArray(entry.records)) {
          records = entry.records
            .filter((r) => r && typeof r.amount === 'number' && typeof r.time === 'number')
            .map((r) => ({ amount: Math.max(0, r.amount), time: r.time }))
            .sort((a, b) => a.time - b.time);
        }
        cleaned[key] = { intake, records };
      });
      state.hydration.dailyData = cleaned;
    } else if (typeof h.todayIntake === 'number') {
      const today = getTodayKey();
      state.hydration.dailyData[today] = {
        intake: Math.max(0, h.todayIntake || 0),
        records: Array.isArray(h.records) ? h.records : [],
      };
    }
  }

  return state;
}

function clampInt(val, min, max, fallback) {
  const num = parseInt(val, 10);
  if (isNaN(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function saveState(state) {
  try {
    state.hydration.lastActiveDate = getTodayKey();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('[水伴桌宠] 保存本地状态失败', err);
  }
}

function getTodayDataLocal(state) {
  const today = getTodayKey();
  if (!state.hydration.dailyData[today]) {
    state.hydration.dailyData[today] = { intake: 0, records: [] };
  }
  return state.hydration.dailyData[today];
}

const pet = document.getElementById('pet');
const petBody = document.getElementById('pet-body');
const petBubble = document.getElementById('pet-bubble');
const bubbleText = document.getElementById('bubble-text');
const pupils = pet.querySelectorAll('.pupil');
const happyFace = document.getElementById('happy-face');
const normalMouth = document.getElementById('normal-mouth');

const moodEmoji = document.getElementById('mood-emoji');
const moodText = document.getElementById('mood-text');

const skinBtns = document.querySelectorAll('.skin-btn');

const panel = document.getElementById('hydration-panel');
const progressRing = document.getElementById('progress-ring');
const intakeText = document.getElementById('intake-text');
const goalText = document.getElementById('goal-text');
const percentText = document.getElementById('percent-text');
const quickAddBtns = document.querySelectorAll('.quick-add-btn');
const customAmountInput = document.getElementById('custom-amount-input');
const customAddBtn = document.getElementById('custom-add-btn');
const recordsList = document.getElementById('records-list');
const recordCount = document.getElementById('record-count');
const goalInput = document.getElementById('goal-input');
const goalSaveBtn = document.getElementById('goal-save-btn');
const weeklyChart = document.getElementById('weekly-chart');
const clearRecordsBtn = document.getElementById('clear-records-btn');

const notificationToggle = document.getElementById('notification-toggle');
const notificationRequestBtn = document.getElementById('notification-request-btn');
const notificationStatus = document.getElementById('notification-status');
const reminderInterval = document.getElementById('reminder-interval');

const confirmModal = document.getElementById('confirm-modal');
const confirmOkBtn = document.getElementById('confirm-ok-btn');
const confirmCancelBtn = document.getElementById('confirm-cancel-btn');

const tipsEditBtn = document.getElementById('tips-edit-btn');
const tipsList = document.getElementById('tips-list');
const tipsResetBtn = document.getElementById('tips-reset-btn');

const authPage = document.getElementById('auth-page');
const mainContent = document.getElementById('main-content');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const loginUsername = document.getElementById('login-username');
const loginPassword = document.getElementById('login-password');
const loginError = document.getElementById('login-error');
const loginBtn = document.getElementById('login-btn');
const showRegister = document.getElementById('show-register');
const registerUsername = document.getElementById('register-username');
const registerPassword = document.getElementById('register-password');
const registerConfirm = document.getElementById('register-confirm');
const registerError = document.getElementById('register-error');
const registerBtn = document.getElementById('register-btn');
const showLogin = document.getElementById('show-login');
const logoutBtn = document.getElementById('logout-btn');

const favorPoint = document.getElementById('favor-point');
const todayFavor = document.getElementById('today-favor');
const remainFavor = document.getElementById('remain-favor');
const heartContainer = document.getElementById('heart-container');

let bubbleVisible = false;
let bubbleHideTimer = null;
let lastBubbleText = '';

function showBubble(text, durationMs) {
  if (bubbleVisible && lastBubbleText === text) return;

  lastBubbleText = text;
  bubbleText.textContent = text;

  bubbleVisible = true;
  petBubble.classList.remove('hide');
  petBubble.classList.add('show');
  petBubble.setAttribute('aria-hidden', 'false');

  if (bubbleHideTimer) clearTimeout(bubbleHideTimer);
  if (durationMs && durationMs > 0) {
    bubbleHideTimer = setTimeout(hideBubble, durationMs);
  }
}

function hideBubble() {
  if (!bubbleVisible) return;
  bubbleVisible = false;
  petBubble.classList.remove('show');
  petBubble.classList.add('hide');
  petBubble.setAttribute('aria-hidden', 'true');
  if (bubbleHideTimer) {
    clearTimeout(bubbleHideTimer);
    bubbleHideTimer = null;
  }
}

let isHappy = false;

const MOOD_CONFIG = [
  { threshold: 0, emoji: '💧', text: '平静而清澈', class: 'calm' },
  { threshold: 25, emoji: '🥤', text: '有点口渴啦', class: 'thirsty' },
  { threshold: 50, emoji: '😊', text: '感觉还不错', class: 'good' },
  { threshold: 75, emoji: '😆', text: '越来越精神', class: 'happy' },
  { threshold: 100, emoji: '🎉', text: '目标达成！', class: 'celebrate' },
];

function getCurrentMood(state) {
  const todayData = getTodayDataLocal(state);
  const goal = state.hydration.dailyGoal || 2000;
  const percent = goal > 0 ? Math.min((todayData.intake / goal) * 100, 100) : 0;

  let mood = MOOD_CONFIG[0];
  for (let i = MOOD_CONFIG.length - 1; i >= 0; i--) {
    if (percent >= MOOD_CONFIG[i].threshold) {
      mood = MOOD_CONFIG[i];
      break;
    }
  }
  return mood;
}

function updatePetMood(state) {
  const mood = getCurrentMood(state);
  const goal = state.hydration.dailyGoal || 2000;
  const todayData = getTodayDataLocal(state);
  const shouldBeHappy = todayData.intake >= goal;

  if (shouldBeHappy !== isHappy) {
    isHappy = shouldBeHappy;
    if (shouldBeHappy) {
      pet.classList.add('happy');
      happyFace.classList.add('show');
      normalMouth.classList.add('hide');
    } else {
      pet.classList.remove('happy');
      happyFace.classList.remove('show');
      normalMouth.classList.remove('hide');
    }
  }

  if (moodEmoji && moodText) {
    if (moodEmoji.textContent !== mood.emoji) {
      moodEmoji.style.opacity = '0';
      moodText.style.opacity = '0';
      setTimeout(() => {
        moodEmoji.textContent = mood.emoji;
        moodText.textContent = mood.text;
        moodEmoji.style.opacity = '1';
        moodText.style.opacity = '1';
      }, 200);
    } else {
      moodEmoji.textContent = mood.emoji;
      moodText.textContent = mood.text;
    }
  }

  state.pet.mood = mood.class;
}

function renderProgress(state) {
  const todayData = getTodayDataLocal(state);
  const goal = state.hydration.dailyGoal;
  const intake = todayData.intake;
  const percent = goal > 0 ? Math.min(intake / goal, 1) : 0;

  progressRing.style.strokeDashoffset = RING_CIRCUMFERENCE * (1 - percent);
  intakeText.textContent = Math.round(intake);
  goalText.textContent = goal;
  percentText.textContent = `${Math.round(percent * 100)}%`;
}

function renderRecords(state) {
  const todayData = getTodayDataLocal(state);
  const records = todayData.records;

  recordCount.textContent = `${records.length} 次`;

  if (records.length === 0) {
    recordsList.innerHTML = '<p class="py-4 text-center text-xs text-slate-400">暂无记录，喝杯水开始吧～</p>';
    return;
  }

  const sorted = [...records].sort((a, b) => b.time - a.time);
  recordsList.innerHTML = sorted
    .map(
      (rec) => `
      <div class="record-item">
        <span class="record-amount">+${rec.amount} ml</span>
        <span class="record-time">${formatTime(rec.time)}</span>
      </div>
    `
    )
    .join('');
}

function playDrinkAnimation() {
  petBody.classList.remove('drink-animation');
  void petBody.offsetWidth;
  petBody.classList.add('drink-animation');

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    petBody.classList.remove('drink-animation');
    petBody.removeEventListener('animationend', cleanup);
    if (drinkFallbackTimer) clearTimeout(drinkFallbackTimer);
  };

  petBody.addEventListener('animationend', cleanup);
  const drinkFallbackTimer = setTimeout(cleanup, 900);
}

function createHeartAnimation() {
  if (!heartContainer) return;

  const heart = document.createElement('div');
  heart.className = 'heart-float';
  heart.textContent = '❤️';
  heart.style.left = `${Math.random() * 40 - 20}px`;
  heart.style.animationDelay = `${Math.random() * 0.2}s`;

  heartContainer.appendChild(heart);

  setTimeout(() => {
    heart.remove();
  }, 1500);
}

async function syncTodayData(state) {
  try {
    const result = await getTodayData();
    if (result.success && result.data) {
      const { count, favorPoint: fav, todayFavorGain, remainFavor: rem, records } = result.data;
      
      if (favorPoint) favorPoint.textContent = fav || 0;
      if (todayFavor) todayFavor.textContent = todayFavorGain || 0;
      if (remainFavor) remainFavor.textContent = rem ?? 15;

      const todayData = getTodayDataLocal(state);
      const todayRecords = records || [];
      todayData.intake = todayRecords.reduce((sum, r) => sum + (r.duration || 0), 0);
      todayData.records = todayRecords.map(r => ({
        amount: r.duration || 0,
        time: new Date(r.drinkTime).getTime()
      }));
      saveState(state);
      
      renderProgress(state);
      renderRecords(state);
      renderWeeklyChart(state);
      updatePetMood(state);
    }
  } catch (error) {
    console.error('syncTodayData error:', error);
  }
}

async function addWater(state, amount) {
  const num = parseInt(amount, 10);
  if (!num || num <= 0 || num > 5000) return;

  const result = await addRecord(num);
  if (!result.success) {
    showBubble(result.msg || '添加失败', 3000);
    return;
  }

  const todayData = getTodayDataLocal(state);
  const wasGoalReached = todayData.intake >= state.hydration.dailyGoal;

  todayData.intake += num;
  todayData.records.push({ time: Date.now(), amount: num });

  saveState(state);
  renderProgress(state);
  renderRecords(state);
  renderWeeklyChart(state);
  updatePetMood(state);

  playDrinkAnimation();
  resetIdleTimer();

  showBubble(randomFrom(DRINK_BUBBLE_TEXTS), 2500);

  if (result.data) {
    if (favorPoint) favorPoint.textContent = result.data.favorPoint || 0;
    if (todayFavor) todayFavor.textContent = result.data.todayFavorGain || 0;
    if (remainFavor) remainFavor.textContent = result.data.remainFavor ?? 15;

    if (result.data.gainedFavor > 0) {
      createHeartAnimation();
    }
  }

  if (!wasGoalReached && todayData.intake >= state.hydration.dailyGoal) {
    setTimeout(() => {
      showBubble('目标达成啦！🎉', 3500);
    }, 1000);
  }
}

async function clearTodayRecords(state) {
  try {
    const allRecords = await getAllRecord();
    if (allRecords.success && allRecords.data) {
      const today = getTodayKey();
      const todayRecords = allRecords.data.filter(r => {
        const recordDate = new Date(r.drinkTime).toISOString().split('T')[0];
        return recordDate === today;
      });

      for (const record of todayRecords) {
        await delRecord(record._id);
      }
    }
  } catch (error) {
    console.error('clearTodayRecords error:', error);
  }

  const todayData = getTodayDataLocal(state);
  todayData.intake = 0;
  todayData.records = [];
  saveState(state);
  renderProgress(state);
  renderRecords(state);
  renderWeeklyChart(state);
  updatePetMood(state);
}

function updateGoal(state, goal) {
  const num = parseInt(goal, 10);
  if (!num || num < 500 || num > 10000) return;

  state.hydration.dailyGoal = num;
  saveState(state);
  renderProgress(state);
  renderWeeklyChart(state);
  updatePetMood(state);
}

let confirmCallback = null;

function openConfirmModal(onConfirm) {
  confirmCallback = onConfirm;
  confirmModal.classList.add('show');
  confirmModal.setAttribute('aria-hidden', 'false');
}

function closeConfirmModal() {
  confirmModal.classList.remove('show');
  confirmModal.setAttribute('aria-hidden', 'true');
  confirmCallback = null;
}

function initConfirmModal(state) {
  confirmOkBtn.addEventListener('click', () => {
    if (confirmCallback) confirmCallback();
    closeConfirmModal();
  });
  confirmCancelBtn.addEventListener('click', closeConfirmModal);

  confirmModal.addEventListener('click', (e) => {
    if (e.target === confirmModal) closeConfirmModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && confirmModal.classList.contains('show')) {
      closeConfirmModal();
    }
  });

  clearRecordsBtn.addEventListener('click', () => {
    const todayData = getTodayDataLocal(state);
    if (todayData.records.length === 0) return;
    openConfirmModal(() => clearTodayRecords(state));
  });
}

const dropletPath = document.getElementById('pet-droplet');

function setPetSkin(state, skin) {
  if (!['default', 'strawberry', 'lemon'].includes(skin)) return;

  if (dropletPath) {
    dropletPath.setAttribute('fill', `url(#dropletGrad-${skin})`);
  }

  skinBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.skin === skin);
  });

  state.pet.skin = skin;
  saveState(state);
}

function initSkinToggle(state) {
  setPetSkin(state, state.pet.skin || 'default');

  skinBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setPetSkin(state, btn.dataset.skin);
    });
  });
}

function initTipsEdit(state) {
  function getTipContents() {
    return tipsList.querySelectorAll('.tip-content');
  }

  function renderTips(tips) {
    const contents = getTipContents();
    contents.forEach((el, index) => {
      if (tips[index] !== undefined) el.textContent = tips[index];
    });
  }

  if (state.tips && Array.isArray(state.tips) && state.tips.length > 0) {
    renderTips(state.tips);
    tipsResetBtn.classList.remove('hidden');
  }

  let isEditing = false;

  function enterEditMode() {
    isEditing = true;
    tipsList.classList.add('editing');
    tipsEditBtn.textContent = '完成';
    getTipContents().forEach((el) => {
      el.setAttribute('contenteditable', 'true');
    });
  }

  function exitEditMode(save) {
    isEditing = false;
    tipsList.classList.remove('editing');
    tipsEditBtn.textContent = '编辑';
    getTipContents().forEach((el) => {
      el.removeAttribute('contenteditable');
    });

    if (save) {
      const newTips = Array.from(getTipContents()).map((el) => el.textContent.trim());
      const isDefault = newTips.length === DEFAULT_TIPS.length && newTips.every((t, i) => t === DEFAULT_TIPS[i]);
      if (isDefault) {
        state.tips = null;
        tipsResetBtn.classList.add('hidden');
      } else {
        state.tips = newTips;
        tipsResetBtn.classList.remove('hidden');
      }
      saveState(state);
    }
  }

  tipsEditBtn.addEventListener('click', () => {
    if (isEditing) {
      exitEditMode(true);
    } else {
      enterEditMode();
      const first = getTipContents()[0];
      if (first) {
        first.focus();
        const range = document.createRange();
        range.selectNodeContents(first);
        range.collapse(false);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
  });

  tipsList.addEventListener('keydown', (e) => {
    if (!isEditing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.target.classList.contains('tip-content')) {
        e.target.blur();
      }
    }
  });

  document.addEventListener('click', (e) => {
    if (!isEditing) return;
    if (!tipsList.contains(e.target) && e.target !== tipsEditBtn) {
      exitEditMode(true);
    }
  });

  tipsResetBtn.addEventListener('click', () => {
    state.tips = null;
    saveState(state);
    renderTips(DEFAULT_TIPS);
    tipsResetBtn.classList.add('hidden');
    if (isEditing) exitEditMode(false);
  });
}

function renderWeeklyChart(state) {
  const days = [];
  for (let i = -6; i <= 0; i++) {
    days.push(getRelativeDateKey(i));
  }

  const goal = state.hydration.dailyGoal || 2000;
  const data = days.map((key) => ({
    key,
    label: getDayLabel(key),
    intake: state.hydration.dailyData[key]?.intake || 0,
  }));

  const maxIntake = Math.max(goal, ...data.map((d) => d.intake), 1);
  const width = weeklyChart.clientWidth || 400;
  const height = weeklyChart.clientHeight || 160;
  const paddingX = 28;
  const paddingY = 24;
  const chartWidth = width - paddingX * 2;
  const chartHeight = height - paddingY * 2;
  const barWidth = chartWidth / data.length * 0.55;
  const gap = chartWidth / data.length;

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('preserveAspectRatio', 'none');

  for (let i = 0; i <= 2; i++) {
    const y = paddingY + (chartHeight / 2) * i;
    const line = document.createElementNS(svgNS, 'line');
    line.setAttribute('x1', paddingX);
    line.setAttribute('y1', y);
    line.setAttribute('x2', width - paddingX);
    line.setAttribute('y2', y);
    line.setAttribute('class', 'chart-grid-line');
    svg.appendChild(line);
  }

  data.forEach((item, index) => {
    const x = paddingX + gap * index + gap / 2;
    const barHeight = item.intake > 0 ? Math.max((item.intake / maxIntake) * chartHeight, 4) : 0;
    const barY = paddingY + chartHeight - barHeight;
    const isToday = item.key === getTodayKey();

    const group = document.createElementNS(svgNS, 'g');
    group.setAttribute('class', 'chart-bar-group');

    if (barHeight > 0) {
      const bar = document.createElementNS(svgNS, 'rect');
      bar.setAttribute('x', x - barWidth / 2);
      bar.setAttribute('y', barY);
      bar.setAttribute('width', barWidth);
      bar.setAttribute('height', barHeight);
      bar.setAttribute('rx', barWidth / 4);
      bar.setAttribute('fill', isToday ? 'url(#todayBarGrad)' : 'url(#barGrad)');
      bar.setAttribute('class', 'chart-bar');
      bar.style.animation = `barGrow 0.8s cubic-bezier(0.4, 0, 0.2, 1) ${index * 0.08}s both`;
      group.appendChild(bar);

      const valueText = document.createElementNS(svgNS, 'text');
      valueText.setAttribute('x', x);
      valueText.setAttribute('y', barY - 6);
      valueText.setAttribute('class', 'chart-value');
      valueText.textContent = item.intake;
      group.appendChild(valueText);
    }

    const labelText = document.createElementNS(svgNS, 'text');
    labelText.setAttribute('x', x);
    labelText.setAttribute('y', height - 6);
    labelText.setAttribute('class', 'chart-label');
    labelText.textContent = item.label;
    group.appendChild(labelText);

    svg.appendChild(group);
  });

  const defs = document.createElementNS(svgNS, 'defs');
  defs.innerHTML = `
    <linearGradient id="barGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#80deea" stop-opacity="0.9" />
      <stop offset="100%" stop-color="#4dd0e1" stop-opacity="0.6" />
    </linearGradient>
    <linearGradient id="todayBarGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#26c6da" stop-opacity="1" />
      <stop offset="100%" stop-color="#80deea" stop-opacity="0.7" />
    </linearGradient>
  `;
  svg.appendChild(defs);

  weeklyChart.innerHTML = '';
  weeklyChart.appendChild(svg);
}

let reminderTimer = null;

function updateNotificationStatus() {
  if (!('Notification' in window)) {
    notificationStatus.textContent = '当前浏览器不支持桌面通知';
    notificationRequestBtn.disabled = true;
    notificationToggle.disabled = true;
    return;
  }

  const permission = Notification.permission;
  if (permission === 'granted') {
    notificationStatus.textContent = '桌面通知权限：已开启';
    notificationRequestBtn.classList.add('hidden');
  } else if (permission === 'denied') {
    notificationStatus.textContent = '桌面通知权限：被拒绝，请在浏览器设置中开启';
    notificationRequestBtn.textContent = '重新申请权限';
    notificationRequestBtn.classList.remove('hidden');
  } else {
    notificationStatus.textContent = '桌面通知权限：未申请';
    notificationRequestBtn.textContent = '申请桌面通知权限';
    notificationRequestBtn.classList.remove('hidden');
  }
}

function sendReminderNotification() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  new Notification('水伴桌宠提醒您', {
    body: randomFrom(IDLE_BUBBLE_TEXTS),
    icon: '💧',
    badge: '💧',
    tag: 'aqua-pet-reminder',
    requireInteraction: false,
  });
}

function startReminder(state) {
  if (reminderTimer) clearInterval(reminderTimer);

  const minutes = state.hydration.reminder.intervalMinutes || 60;
  const ms = Math.max(minutes * 60 * 1000, 60 * 1000);

  reminderTimer = setInterval(() => {
    if (state.hydration.reminder.enabled) {
      sendReminderNotification();
    }
  }, ms);
}

function stopReminder() {
  if (reminderTimer) {
    clearInterval(reminderTimer);
    reminderTimer = null;
  }
}

function updateReminderToggleUI(enabled) {
  notificationToggle.classList.toggle('on', enabled);
  notificationToggle.setAttribute('aria-pressed', String(enabled));
}

function initReminder(state) {
  updateNotificationStatus();
  reminderInterval.value = state.hydration.reminder.intervalMinutes;
  updateReminderToggleUI(state.hydration.reminder.enabled);

  if (state.hydration.reminder.enabled) {
    startReminder(state);
  }

  notificationRequestBtn.addEventListener('click', async () => {
    if (!('Notification' in window)) {
      notificationStatus.textContent = '当前浏览器不支持桌面通知';
      return;
    }

    try {
      if (Notification.permission === 'denied') {
        notificationStatus.textContent = '权限被拒绝，请点击浏览器地址栏左侧🔒图标 → 通知 → 改为允许';
        setTimeout(updateNotificationStatus, 5000);
        return;
      }

      notificationStatus.textContent = '正在请求权限...';
      const permission = await Notification.requestPermission();
      updateNotificationStatus();
      if (permission === 'granted' && state.hydration.reminder.enabled) {
        startReminder(state);
      }
    } catch (err) {
      console.error('通知权限请求失败:', err);
      notificationStatus.textContent = '权限请求失败，请重试';
      setTimeout(updateNotificationStatus, 2000);
    }
  });

  notificationToggle.addEventListener('click', () => {
    const next = !state.hydration.reminder.enabled;
    state.hydration.reminder.enabled = next;
    saveState(state);
    updateReminderToggleUI(next);

    if (next) {
      if (Notification.permission === 'granted') {
        startReminder(state);
      } else if (Notification.permission !== 'denied') {
        Notification.requestPermission().then((permission) => {
          updateNotificationStatus();
          if (permission === 'granted') startReminder(state);
        });
      } else {
        startReminder(state);
      }
    } else {
      stopReminder();
    }
  });

  reminderInterval.addEventListener('change', () => {
    const val = parseInt(reminderInterval.value, 10);
    if (val && val >= 1 && val <= 180) {
      state.hydration.reminder.intervalMinutes = val;
      saveState(state);
      if (state.hydration.reminder.enabled) startReminder(state);
    }
  });
}

let idleTimer = null;

function showIdleBubble() {
  showBubble(randomFrom(IDLE_BUBBLE_TEXTS), 4000);
}

function resetIdleTimer() {
  if (bubbleVisible && lastBubbleText && IDLE_BUBBLE_TEXTS.includes(lastBubbleText)) {
    hideBubble();
  }
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(showIdleBubble, IDLE_TIMEOUT);
}

function initIdleDetection() {
  const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'pointerdown'];
  events.forEach((event) => {
    window.addEventListener(event, resetIdleTimer, { passive: true });
  });
  resetIdleTimer();
}

function initHydrationPanel(state) {
  goalInput.value = state.hydration.dailyGoal;

  renderProgress(state);
  renderRecords(state);
  renderWeeklyChart(state);
  updatePetMood(state);

  quickAddBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      customAmountInput.value = btn.dataset.amount;
      customAmountInput.focus();
      customAmountInput.select();
    });
  });

  function handleCustomAdd() {
    const val = customAmountInput.value;
    if (val) {
      addWater(state, val);
      customAmountInput.value = '';
      customAmountInput.blur();
    }
  }
  customAddBtn.addEventListener('click', handleCustomAdd);
  customAmountInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleCustomAdd();
  });

  function handleGoalSave() {
    const val = goalInput.value;
    if (val) {
      updateGoal(state, val);
      goalInput.blur();
    }
  }
  goalSaveBtn.addEventListener('click', handleGoalSave);
  goalInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleGoalSave();
  });

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => renderWeeklyChart(state), 200);
  });
}

function centerPet() {
  const rect = pet.getBoundingClientRect();
  return {
    x: Math.round((window.innerWidth - rect.width) / 2),
    y: Math.round(window.innerHeight - rect.height - 32),
  };
}

function applyPosition(pos) {
  pet.style.left = `${pos.x}px`;
  pet.style.top = `${pos.y}px`;
}

function clampPosition(pos) {
  const rect = pet.getBoundingClientRect();
  const maxX = window.innerWidth - rect.width;
  const maxY = window.innerHeight - rect.height;
  return {
    x: Math.max(0, Math.min(pos.x, maxX)),
    y: Math.max(0, Math.min(pos.y, maxY)),
  };
}

function initPetDrag(state) {
  let dragging = false;
  let dragOffset = { x: 0, y: 0 };

  pet.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    dragging = true;
    pet.classList.add('dragging');
    pet.setPointerCapture(e.pointerId);

    const rect = pet.getBoundingClientRect();
    dragOffset.x = e.clientX - rect.left;
    dragOffset.y = e.clientY - rect.top;

    hideBubble();
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    applyPosition(clampPosition({
      x: e.clientX - dragOffset.x,
      y: e.clientY - dragOffset.y,
    }));
  });

  window.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    pet.classList.remove('dragging');
    pet.releasePointerCapture(e.pointerId);

    state.position = {
      x: parseInt(pet.style.left, 10),
      y: parseInt(pet.style.top, 10),
    };
    saveState(state);
  });

  window.addEventListener('resize', () => {
    const rect = pet.getBoundingClientRect();
    const pos = clampPosition({ x: rect.left, y: rect.top });
    applyPosition(pos);
    state.position = pos;
    saveState(state);
  });
}

function resetPupils() {
  pupils.forEach((pupil) => pupil.setAttribute('transform', 'translate(0, 0)'));
}

function updateEyes(mouseX, mouseY) {
  if (isHappy) return;

  const rect = pet.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  const dx = mouseX - centerX;
  const dy = mouseY - centerY;
  const distance = Math.hypot(dx, dy);

  if (distance > LOOK_RADIUS) {
    pet.classList.remove('looking');
    resetPupils();
    return;
  }

  pet.classList.add('looking');

  const factor = Math.min(distance / LOOK_RADIUS, 1);
  const angle = Math.atan2(dy, dx);

  const offsetX = Math.cos(angle) * MAX_PUPIL_OFFSET * factor;
  const offsetY = Math.sin(angle) * MAX_PUPIL_OFFSET * factor;

  pupils.forEach((pupil) => {
    pupil.setAttribute('transform', `translate(${offsetX.toFixed(2)}, ${offsetY.toFixed(2)})`);
  });
}

function showAuthPage() {
  authPage.classList.remove('hidden');
  mainContent.classList.add('hidden');
}

function showMainPage() {
  authPage.classList.add('hidden');
  mainContent.classList.remove('hidden');
}

async function handleLogin() {
  const username = loginUsername.value.trim();
  const password = loginPassword.value;

  if (!username) {
    loginError.textContent = '请输入用户名';
    return;
  }
  if (!password) {
    loginError.textContent = '请输入密码';
    return;
  }

  loginError.textContent = '';
  loginBtn.disabled = true;

  const result = await apiLogin(username, password);
  loginBtn.disabled = false;

  if (result.success) {
    showMainPage();
    const state = loadState();
    await syncTodayData(state);
    initApp(state);
  } else {
    loginError.textContent = result.msg || '登录失败';
  }
}

async function handleRegister() {
  const username = registerUsername.value.trim();
  const password = registerPassword.value;
  const confirm = registerConfirm.value;

  if (!username) {
    registerError.textContent = '请输入用户名';
    return;
  }
  if (!password || password.length < 6) {
    registerError.textContent = '密码至少6位';
    return;
  }
  if (password !== confirm) {
    registerError.textContent = '两次密码不一致';
    return;
  }

  registerError.textContent = '';
  registerBtn.disabled = true;

  const result = await apiRegister(username, password);
  registerBtn.disabled = false;

  if (result.success) {
    showLogin.click();
    loginUsername.value = username;
    loginPassword.value = '';
    loginError.textContent = '注册成功，请登录';
  } else {
    registerError.textContent = result.msg || '注册失败';
  }
}

function handleLogout() {
  clearUserId();
  showAuthPage();
}

function initAuth() {
  showRegister.addEventListener('click', () => {
    loginForm.classList.add('hidden');
    registerForm.classList.remove('hidden');
    registerError.textContent = '';
  });

  showLogin.addEventListener('click', () => {
    registerForm.classList.add('hidden');
    loginForm.classList.remove('hidden');
    loginError.textContent = '';
  });

  loginBtn.addEventListener('click', handleLogin);
  loginPassword.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleLogin();
  });

  registerBtn.addEventListener('click', handleRegister);
  registerConfirm.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleRegister();
  });

  logoutBtn.addEventListener('click', handleLogout);
}

function initApp(state) {
  if (state.position && typeof state.position.x === 'number') {
    applyPosition(clampPosition(state.position));
  } else {
    window.addEventListener('DOMContentLoaded', () => applyPosition(centerPet()), { once: true });
  }

  initPetDrag(state);
  initHydrationPanel(state);
  initReminder(state);
  initIdleDetection();
  initConfirmModal(state);
  initSkinToggle(state);
  initTipsEdit(state);

  document.addEventListener('mousemove', (e) => updateEyes(e.clientX, e.clientY));
  document.addEventListener('mouseleave', () => {
    resetPupils();
    pet.classList.remove('looking');
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  initAuth();

  if (isLoggedIn()) {
    showMainPage();
    const state = loadState();
    await syncTodayData(state);
    initApp(state);
  } else {
    showAuthPage();
  }
});