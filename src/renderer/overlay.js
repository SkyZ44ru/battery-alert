// Draws the low-battery warning sent by the main process (overlay.js).
const { ipcRenderer } = require('electron');

const card = document.getElementById('card');
const icon = document.getElementById('icon');
const eyebrow = document.getElementById('eyebrow');
const device = document.getElementById('device');
const message = document.getElementById('message');
const levelNum = document.getElementById('level-num');
const barFill = document.getElementById('bar-fill');

const SVG_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">';
const ICONS = {
  mouse: `${SVG_OPEN}<rect x="6" y="2.5" width="12" height="19" rx="6"/><path d="M12 6.5v3.5"/></svg>`,
  keyboard: `${SVG_OPEN}<rect x="2" y="5.5" width="20" height="13" rx="3"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7.5 14h9"/></svg>`,
  headset: `${SVG_OPEN}<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="13" width="4.5" height="7" rx="2"/><rect x="16.5" y="13" width="4.5" height="7" rx="2"/></svg>`,
  controller: `${SVG_OPEN}<path d="M6 8h12a4 4 0 0 1 4 4l-1 5a2 2 0 0 1-3.5 1L15 15H9l-2.5 3A2 2 0 0 1 3 17l-1-5a4 4 0 0 1 4-4Z"/><path d="M8 11v3M6.5 12.5h3M16 11h.01M18 13h.01"/></svg>`,
  default: `${SVG_OPEN}<rect x="2" y="7" width="17" height="10" rx="2.5"/><path d="M22 10.5v3"/><path d="M6.5 11.5h3M8 10v3M13.5 12h.01M16.5 12h.01"/></svg>`,
};

const TEXT = {
  ru: {
    low: { eyebrow: 'Низкий заряд', message: (p) => `Заряд ниже ${p.threshold}%. Подключите устройство к зарядке.` },
    reminder: { eyebrow: 'Заряд всё ещё низкий', message: (p) => `Осталось ${p.capacity}%. Не забудьте подключить зарядку.` },
    critical: { eyebrow: 'Критический заряд', message: () => 'Срочно подключите устройство к зарядке!' },
    testLow: { eyebrow: 'Проверка оповещения', message: () => 'Так выглядит предупреждение о низком заряде.' },
    testCritical: { eyebrow: 'Проверка оповещения', message: () => 'Так выглядит предупреждение о критическом заряде.' },
  },
  en: {
    low: { eyebrow: 'Low battery', message: (p) => `Battery is below ${p.threshold}%. Connect the device to a charger.` },
    reminder: { eyebrow: 'Battery still low', message: (p) => `${p.capacity}% left. Don't forget to charge it.` },
    critical: { eyebrow: 'Critical battery', message: () => 'Charge the device right away!' },
    testLow: { eyebrow: 'Alert preview', message: () => 'This is how a low-battery warning looks.' },
    testCritical: { eyebrow: 'Alert preview', message: () => 'This is how a critical-battery warning looks.' },
  },
};

function languageOf(lang) {
  const l = String(lang || '').toLowerCase();
  return l.startsWith('ru') ? TEXT.ru : TEXT.en;
}

function specFor(t, kind) {
  switch (kind) {
    case 'critical': return t.critical;
    case 'test-critical': return t.testCritical;
    case 'reminder': return t.reminder;
    case 'test-low': return t.testLow;
    default: return t.low;
  }
}

function render(payload) {
  if (!payload) return;
  const lang = String(payload.lang || 'ru');
  const t = languageOf(lang);
  const kind = payload.kind || 'low';
  const spec = specFor(t, kind);
  const cap = Math.max(0, Math.min(100, Math.round(Number(payload.capacity) || 0)));
  const iconKind = ICONS[payload.icon] ? payload.icon : (ICONS[payload.deviceType] ? payload.deviceType : 'default');

  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
  document.body.dataset.kind = kind;
  card.dataset.kind = kind;

  icon.innerHTML = ICONS[iconKind];
  eyebrow.textContent = spec.eyebrow;
  device.textContent = payload.name || '';
  message.textContent = spec.message({ capacity: cap, threshold: payload.threshold || 20, criticalThreshold: payload.criticalThreshold || 10 });
  levelNum.textContent = String(cap);
  barFill.style.width = `${Math.round(cap)}%`;

  // Restart the entrance animation for each new warning.
  card.classList.remove('show');
  void card.offsetWidth;
  requestAnimationFrame(() => {
    card.classList.add('show');
  });
}

ipcRenderer.on('overlay:show', (evt, payload) => render(payload));
