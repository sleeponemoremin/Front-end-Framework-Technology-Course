/**
 * 水伴桌宠 - 主逻辑
 * 负责：桌宠拖拽、呼吸/眨眼动画控制、眼睛跟随鼠标、喝水打卡面板、
 *       浏览器通知提醒、闲置检测气泡、喝水动画反馈、7天饮水柱状图、
 *       开心表情、确认弹窗、快速记录二次确认、跨天检测、
 *       localStorage 状态存取
 */

(function () {
  'use strict';

  // ========== 1. 常量与配置 ==========
  const STORAGE_KEY = 'aquaPetState';
  const RING_CIRCUMFERENCE = 2 * Math.PI * 50;
  const LOOK_RADIUS = 240;
  const MAX_PUPIL_OFFSET = 7.5;
  const IDLE_TIMEOUT = 60 * 1000; // 闲置 60 秒后提醒

  // 气泡随机文案池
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

  // 喝水成功后的鼓励文案池
  const DRINK_BUBBLE_TEXTS = [
    '喝得好棒～',
    '清润又解渴',
    '身体在感谢你',
    '继续保持哦',
    '活力 +1',
    '咕嘟咕嘟，好喝',
  ];

  // ========== 2. 工具函数 ==========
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

  // ========== 3. localStorage 状态管理 ==========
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
    // 健康小贴士默认内容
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

  /**
   * 加载并校验状态：
   * - 损坏数据自动回退到默认
   * - 旧版本自动迁移
   * - 跨天检测，确保每日数据干净
   */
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

    // 跨天检测：如果上次活跃日期不是今天，重置今日数据为新的一天
    const today = getTodayKey();
    if (state.hydration.lastActiveDate !== today) {
      state.hydration.lastActiveDate = today;
      // 确保今日有一条干净的记录（如果已存在则保留，不覆盖）
      if (!state.hydration.dailyData[today]) {
        state.hydration.dailyData[today] = { intake: 0, records: [] };
      }
      saveState(state);
    }

    return state;
  }

  /** 校验并清洗 state，确保结构完整、数值合理 */
  function sanitizeState(saved) {
    const state = getDefaultState();

    // 顶层字段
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

    // tips 字段清洗
    if (saved.tips && Array.isArray(saved.tips)) {
      const validTips = saved.tips.filter((t) => typeof t === 'string' && t.trim().length > 0);
      if (validTips.length > 0) state.tips = validTips;
    }

    // hydration 字段深度清洗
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

      // 清洗 dailyData
      if (h.dailyData && typeof h.dailyData === 'object') {
        const cleaned = {};
        Object.keys(h.dailyData).forEach((key) => {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return; // 日期格式校验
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
        // v1 格式迁移
        const today = getTodayKey();
        state.hydration.dailyData[today] = {
          intake: Math.max(0, h.todayIntake || 0),
          records: Array.isArray(h.records) ? h.records : [],
        };
      }
    }

    return state;
  }

  /** 安全数值钳位 */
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

  function getTodayData(state) {
    const today = getTodayKey();
    if (!state.hydration.dailyData[today]) {
      state.hydration.dailyData[today] = { intake: 0, records: [] };
    }
    return state.hydration.dailyData[today];
  }

  // ========== 4. DOM 元素 ==========
  const pet = document.getElementById('pet');
  const petBody = document.getElementById('pet-body');
  const petBubble = document.getElementById('pet-bubble');
  const bubbleText = document.getElementById('bubble-text');
  const pupils = pet.querySelectorAll('.pupil');
  const happyFace = document.getElementById('happy-face');
  const normalMouth = document.getElementById('normal-mouth');

  // 心情显示元素
  const moodEmoji = document.getElementById('mood-emoji');
  const moodText = document.getElementById('mood-text');

  // 皮肤按钮
  const skinBtns = document.querySelectorAll('.skin-btn');

  // 面板元素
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

  // 提醒元素
  const notificationToggle = document.getElementById('notification-toggle');
  const notificationRequestBtn = document.getElementById('notification-request-btn');
  const notificationStatus = document.getElementById('notification-status');
  const reminderInterval = document.getElementById('reminder-interval');

  // 确认弹窗元素
  const confirmModal = document.getElementById('confirm-modal');
  const confirmOkBtn = document.getElementById('confirm-ok-btn');
  const confirmCancelBtn = document.getElementById('confirm-cancel-btn');

  // 健康小贴士编辑元素
  const tipsEditBtn = document.getElementById('tips-edit-btn');
  const tipsList = document.getElementById('tips-list');
  const tipsResetBtn = document.getElementById('tips-reset-btn');

  // ========== 5. 气泡提示系统 ==========
  let bubbleVisible = false;
  let bubbleHideTimer = null;
  let lastBubbleText = '';

  function showBubble(text, durationMs) {
    // 如果文案相同且正在显示，就不重复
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

  // ========== 6. 桌宠表情与状态（多阶段心情） ==========
  let isHappy = false;

  /** 心情配置表：根据饮水量占目标的百分比决定心情 */
  const MOOD_CONFIG = [
    { threshold: 0, emoji: '💧', text: '平静而清澈', class: 'calm' },
    { threshold: 25, emoji: '🥤', text: '有点口渴啦', class: 'thirsty' },
    { threshold: 50, emoji: '😊', text: '感觉还不错', class: 'good' },
    { threshold: 75, emoji: '😆', text: '越来越精神', class: 'happy' },
    { threshold: 100, emoji: '🎉', text: '目标达成！', class: 'celebrate' },
  ];

  /** 根据饮水量获取当前心情配置 */
  function getCurrentMood(state) {
    const todayData = getTodayData(state);
    const goal = state.hydration.dailyGoal || 2000;
    const percent = goal > 0 ? Math.min((todayData.intake / goal) * 100, 100) : 0;

    // 找到当前百分比对应的心情配置
    let mood = MOOD_CONFIG[0];
    for (let i = MOOD_CONFIG.length - 1; i >= 0; i--) {
      if (percent >= MOOD_CONFIG[i].threshold) {
        mood = MOOD_CONFIG[i];
        break;
      }
    }
    return mood;
  }

  /** 更新桌宠表情和主界面心情显示 */
  function updatePetMood(state) {
    const mood = getCurrentMood(state);
    const goal = state.hydration.dailyGoal || 2000;
    const todayData = getTodayData(state);
    const shouldBeHappy = todayData.intake >= goal;

    // 更新桌宠表情（达成目标显示开心笑眼）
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

    // 更新主界面心情显示卡片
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

    // 更新状态中的心情字段
    state.pet.mood = mood.class;
  }

  // ========== 7. 喝水打卡面板逻辑 ==========
  function renderProgress(state) {
    const todayData = getTodayData(state);
    const goal = state.hydration.dailyGoal;
    const intake = todayData.intake;
    const percent = goal > 0 ? Math.min(intake / goal, 1) : 0;

    progressRing.style.strokeDashoffset = RING_CIRCUMFERENCE * (1 - percent);
    intakeText.textContent = Math.round(intake);
    goalText.textContent = goal;
    percentText.textContent = `${Math.round(percent * 100)}%`;
  }

  function renderRecords(state) {
    const todayData = getTodayData(state);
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

  function addWater(state, amount) {
    const num = parseInt(amount, 10);
    if (!num || num <= 0 || num > 5000) return;

    const todayData = getTodayData(state);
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

    // 喝水成功气泡
    showBubble(randomFrom(DRINK_BUBBLE_TEXTS), 2500);

    // 首次达成目标的特殊庆祝
    if (!wasGoalReached && todayData.intake >= state.hydration.dailyGoal) {
      setTimeout(() => {
        showBubble('目标达成啦！🎉', 3500);
      }, 1000);
    }
  }

  function clearTodayRecords(state) {
    const todayData = getTodayData(state);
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

  // ========== 8. 确认弹窗 ==========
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

    // 点击蒙层关闭
    confirmModal.addEventListener('click', (e) => {
      if (e.target === confirmModal) closeConfirmModal();
    });

    // ESC 键关闭
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && confirmModal.classList.contains('show')) {
        closeConfirmModal();
      }
    });

    // 清空记录按钮
    clearRecordsBtn.addEventListener('click', () => {
      const todayData = getTodayData(state);
      if (todayData.records.length === 0) return;
      openConfirmModal(() => clearTodayRecords(state));
    });
  }

  // ========== 8.5 皮肤切换逻辑 ==========
  const dropletPath = document.getElementById('pet-droplet');

  function setPetSkin(state, skin) {
    if (!['default', 'strawberry', 'lemon'].includes(skin)) return;

    // 直接修改 SVG 水滴的渐变引用，颜色切换更明显
    if (dropletPath) {
      dropletPath.setAttribute('fill', `url(#dropletGrad-${skin})`);
    }

    // 更新按钮选中状态
    skinBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.skin === skin);
    });

    // 保存状态
    state.pet.skin = skin;
    saveState(state);
  }

  function initSkinToggle(state) {
    // 初始化皮肤状态
    setPetSkin(state, state.pet.skin || 'default');

    // 绑定点击事件
    skinBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        setPetSkin(state, btn.dataset.skin);
      });
    });
  }

  // ========== 8.7 健康小贴士编辑 ==========
  function initTipsEdit(state) {
    /** 获取当前所有 tip-content 元素 */
    function getTipContents() {
      return tipsList.querySelectorAll('.tip-content');
    }

    /** 渲染小贴士内容 */
    function renderTips(tips) {
      const contents = getTipContents();
      contents.forEach((el, index) => {
        if (tips[index] !== undefined) el.textContent = tips[index];
      });
    }

    // 如果有自定义内容，渲染并显示重置按钮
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
        // 检查是否与默认相同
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
          // 将光标移到末尾
          const range = document.createRange();
          range.selectNodeContents(first);
          range.collapse(false);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }
    });

    // 在编辑模式下，按 Enter 结束当前行的编辑（blur），但不退出编辑模式
    tipsList.addEventListener('keydown', (e) => {
      if (!isEditing) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.target.classList.contains('tip-content')) {
          e.target.blur();
        }
      }
    });

    // 点击外部自动保存退出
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

  // ========== 9. 7天饮水柱状图 ==========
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

    // 水平参考虚线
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

  // ========== 10. 浏览器通知提醒 ==========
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

  // ========== 11. 闲置检测 ==========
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

  // ========== 12. 初始化喝水打卡面板 ==========
  function initHydrationPanel(state) {
    goalInput.value = state.hydration.dailyGoal;

    renderProgress(state);
    renderRecords(state);
    renderWeeklyChart(state);
    updatePetMood(state);

    // 快捷按钮改为填入输入框，不直接记录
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

    // 窗口大小变化时重新渲染图表
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => renderWeeklyChart(state), 200);
    });
  }

  // ========== 13. 桌宠位置初始化与拖拽交互 ==========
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

      // 拖拽时隐藏气泡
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

  // ========== 14. 眼睛跟随光标 ==========
  function resetPupils() {
    pupils.forEach((pupil) => pupil.setAttribute('transform', 'translate(0, 0)'));
  }

  function updateEyes(mouseX, mouseY) {
    // 开心状态下不做瞳孔跟随，显示笑眼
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

  // ========== 15. 程序入口 ==========
  const state = loadState();

  // 桌宠位置初始化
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
})();
