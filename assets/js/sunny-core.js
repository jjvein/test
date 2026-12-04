'use strict';

(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    global.SunnyCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const LANGS = ['zh', 'en'];

  const I18N = {
    zh: {
      'meta.title': 'Sunny — 统统交给我',
      'meta.description': 'Sunny 是住在你电脑里的 AI Agent：排查线上问题、写代码、跑测试、做 PPT、生图修图、剪视频，统统交给我。',
      'skip': '跳到主要内容',
      'nav.docs': '文档',
      'nav.film': '影片',
      'nav.install': '安装 Sunny',
      'nav.home': 'Sunny 首页',
      'lang.switch': 'EN',
      'lang.aria': '切换到英文',
      'hero.eyebrow': 'SUNNY · 住在你电脑里的 AI AGENT',
      'hero.title': '统统交给我。',
      'hero.rotatorPrefix': '我可以帮你',
      'hero.lede': '一个随叫随到的 AI Agent。它读得懂你的代码库，跑得动你的终端，也能替你把琐碎流程走完，然后在你合上电脑前，把事情办好。',
      'hero.canvasAlt': '可交互的 WebGL 粒子恒星背景：粒子沿轨道环绕中心运动，并受指针力影响',
      'hero.viewFilm': '观看影片',
      'hero.readDocs': '查看文档',
      'hero.stat1': '本机任务并行',
      'hero.stat2': '平均响应',
      'hero.stat3': '默认粒子',
      'install.label': '在终端运行',
      'install.copy': '复制',
      'install.copied': '已复制',
      'install.copyError': '复制失败，请手动选择命令',
      'install.hint': '需要 Node.js 20 及以上；安装后运行 sunny 即可唤起。',
      'install.count': '社区安装 {count} 次（模拟数据）',
      'hud.particles': '粒子数',
      'hud.time': '任务时间',
      'hud.pointer': '指针',
      'hud.orbits': '轨道数',
      'dock.title': '粒子控制坞',
      'dock.hint': '拖动滑杆实时调节，点击主题切换配色',
      'dock.particles': '粒子数',
      'dock.speed': '流速',
      'dock.corona': '日冕',
      'dock.inclination': '轨道倾角',
      'dock.glow': '辉光',
      'dock.pointerForce': '指针力',
      'dock.theme': '主题配色',
      'theme.amber': '暖阳',
      'theme.aurora': '冷青',
      'theme.ember': '绯红',
      'dock.reset': '重置',
      'dock.randomize': '随机',
      'dock.snapshot': '快照 PNG',
      'dock.snapshotDone': '快照已导出',
      'dock.snapshotError': '快照导出失败',
      'dock.resetDone': '参数已重置',
      'dock.randomized': '已生成新的随机参数',
      'dock.webglOff': 'WebGL 不可用，控制坞已停用',
      'film.title': 'Sunny 概念片',
      'film.duration': '02:14',
      'film.close': '关闭影片',
      'film.placeholderTitle': '概念片占位',
      'film.placeholder': '正式影片上线后将在此播放本地资源。当前为占位画面，不包含真实视频内容。',
      'docs.eyebrow': '产品文档',
      'docs.title': '让 Sunny 接手你的日常',
      'docs.introTitle': '住进你电脑里的 AI Agent',
      'docs.intro1': 'Sunny 常驻在你的终端与会话窗口里，理解当前仓库、运行环境和你的工作习惯。你描述目标，它拆解步骤、执行命令、验证结果，并记得上一次做到哪里。',
      'docs.intro2': '它不替你拍板，而是把可验证的结果放到你面前：改动的文件、通过的测试、导出的产物，以及一条可追溯的执行记录。',
      'docs.quickTitle': '快速开始',
      'docs.step1Title': '安装',
      'docs.step1': '运行 npm install -g @ali/sunny，把 Sunny 装进你的开发机。',
      'docs.step2Title': '进入项目',
      'docs.step2': '在仓库根目录启动 sunny，它会读取项目结构与常用脚本。',
      'docs.step3Title': '描述任务',
      'docs.step3': '用自然语言说明目标、约束和验收方式，必要时附上日志或截图。',
      'docs.step4Title': '审阅结果',
      'docs.step4': '查看改动与测试输出，满意就合并，不满意就继续对话迭代。',
      'docs.capsTitle': '六项核心能力',
      'cap.debug.title': '排查线上问题',
      'cap.debug.desc': '读取日志与报警，定位可疑变更，给出复现路径与修复建议。',
      'cap.code.title': '写代码、跑测试',
      'cap.code.desc': '在真实仓库里改代码、补测试、跑通构建，交付可评审的提交。',
      'cap.deck.title': '做 PPT、写汇报',
      'cap.deck.desc': '把零散材料整理成结构清晰的演示文稿与周报摘要。',
      'cap.media.title': '生图、修图、剪视频',
      'cap.media.desc': '根据描述产出素材，批量处理图片，拼接与修剪视频片段。',
      'cap.docs.title': '填申请、整理文档',
      'cap.docs.desc': '按模板填写表单，汇总合同与会议记录，输出统一格式文档。',
      'cap.research.title': '检索学习、做规划',
      'cap.research.desc': '跨来源检索资料，提炼要点，排出可执行的学习与项目计划。',
      'shortcuts.title': '会话快捷键',
      'shortcuts.key': '快捷键',
      'shortcuts.action': '动作',
      'sc.invoke': '唤起 Sunny 会话',
      'sc.interrupt': '中断当前任务',
      'sc.pause': '暂停 / 继续输出',
      'sc.history': '调出历史任务',
      'sc.send': '发送任务',
      'footer.tagline': 'Sunny — 统统交给我。',
      'footer.note': '演示页面：安装次数为模拟数据，影片为本地占位资源，未接入真实后端。',
      'fallback.title': '当前环境无法启用 WebGL',
      'fallback.desc': '已切换为静态星空渐变背景，页面其余功能仍可正常使用。',
      'a11y.nav': '主导航',
      'a11y.dock': '粒子控制坞',
      'a11y.hud': '粒子背景状态',
      'a11y.themes': '主题配色',
      'a11y.docs': '产品文档',
      'a11y.shortcuts': '会话快捷键',
      'a11y.heroMetrics': '产品指标',
      'a11y.installCount': '安装次数统计',
      'a11y.copyStatus': '复制状态',
      'a11y.snapshotStatus': '快照状态',
      'a11y.dockStatus': '控制坞状态',
    },
    en: {
      'meta.title': 'Sunny — hand it all to me',
      'meta.description': 'Sunny is the AI agent that lives on your machine: debug production, write code, run tests, build decks, edit media — hand it all to me.',
      'skip': 'Skip to main content',
      'nav.docs': 'Docs',
      'nav.film': 'Film',
      'nav.install': 'Install Sunny',
      'nav.home': 'Sunny home',
      'lang.switch': '中',
      'lang.aria': 'Switch to Chinese',
      'hero.eyebrow': 'SUNNY · THE AI AGENT ON YOUR MACHINE',
      'hero.title': 'Hand it all to me.',
      'hero.rotatorPrefix': 'I can help you',
      'hero.lede': 'An AI agent that shows up when you call. It reads your codebase, drives your terminal, and finishes the tedious loops — before you close the laptop.',
      'hero.canvasAlt': 'Interactive WebGL particle starfield: particles orbit the center and react to a pointer force',
      'hero.viewFilm': 'Watch the film',
      'hero.readDocs': 'Read the docs',
      'hero.stat1': 'local tasks in parallel',
      'hero.stat2': 'median response',
      'hero.stat3': 'default particles',
      'install.label': 'Run in your terminal',
      'install.copy': 'Copy',
      'install.copied': 'Copied',
      'install.copyError': 'Copy failed — select the command manually',
      'install.hint': 'Requires Node.js 20+. Run sunny after installing.',
      'install.count': '{count} community installs (simulated data)',
      'hud.particles': 'Particles',
      'hud.time': 'Mission time',
      'hud.pointer': 'Pointer',
      'hud.orbits': 'Orbits',
      'dock.title': 'Particle dock',
      'dock.hint': 'Drag the sliders live; tap a theme to recolor',
      'dock.particles': 'Particles',
      'dock.speed': 'Speed',
      'dock.corona': 'Corona',
      'dock.inclination': 'Orbit tilt',
      'dock.glow': 'Glow',
      'dock.pointerForce': 'Pointer force',
      'dock.theme': 'Theme',
      'theme.amber': 'Amber',
      'theme.aurora': 'Aurora',
      'theme.ember': 'Ember',
      'dock.reset': 'Reset',
      'dock.randomize': 'Randomize',
      'dock.snapshot': 'Snapshot PNG',
      'dock.snapshotDone': 'Snapshot exported',
      'dock.snapshotError': 'Snapshot export failed',
      'dock.resetDone': 'Parameters reset',
      'dock.randomized': 'Randomized a new preset',
      'dock.webglOff': 'WebGL unavailable — dock disabled',
      'film.title': 'Sunny concept film',
      'film.duration': '02:14',
      'film.close': 'Close film',
      'film.placeholderTitle': 'Concept placeholder',
      'film.placeholder': 'The real film will play a local asset here. This is a placeholder frame with no actual video content.',
      'docs.eyebrow': 'Documentation',
      'docs.title': 'Let Sunny take over the busywork',
      'docs.introTitle': 'The AI agent that lives on your machine',
      'docs.intro1': 'Sunny stays in your terminal and session window, understanding the repo, the runtime, and the way you work. You describe the goal; it plans, runs commands, verifies results, and remembers where it left off.',
      'docs.intro2': 'It does not decide for you. It puts verifiable results in front of you: changed files, passing tests, exported artifacts, and a traceable run log.',
      'docs.quickTitle': 'Quick start',
      'docs.step1Title': 'Install',
      'docs.step1': 'Run npm install -g @ali/sunny to put Sunny on your machine.',
      'docs.step2Title': 'Enter the project',
      'docs.step2': 'Start sunny at the repo root; it reads the project layout and scripts.',
      'docs.step3Title': 'Describe the task',
      'docs.step3': 'State the goal, constraints, and acceptance in natural language, with logs or screenshots when helpful.',
      'docs.step4Title': 'Review the result',
      'docs.step4': 'Inspect changes and test output, merge when satisfied, or keep iterating in the conversation.',
      'docs.capsTitle': 'Six core capabilities',
      'cap.debug.title': 'Debug production',
      'cap.debug.desc': 'Read logs and alerts, spot suspicious changes, and produce a reproduction path with fixes.',
      'cap.code.title': 'Write code, run tests',
      'cap.code.desc': 'Edit a real repo, add tests, pass the build, and hand over reviewable commits.',
      'cap.deck.title': 'Build decks, write reports',
      'cap.deck.desc': 'Turn scattered material into clear presentations and weekly summaries.',
      'cap.media.title': 'Generate and edit media',
      'cap.media.desc': 'Create assets from prompts, batch-process images, cut and stitch video clips.',
      'cap.docs.title': 'Fill forms, organize docs',
      'cap.docs.desc': 'Complete forms from templates, summarize contracts and notes, output consistent docs.',
      'cap.research.title': 'Research and plan',
      'cap.research.desc': 'Search across sources, distill the essentials, and lay out an actionable plan.',
      'shortcuts.title': 'Session shortcuts',
      'shortcuts.key': 'Shortcut',
      'shortcuts.action': 'Action',
      'sc.invoke': 'Summon the Sunny session',
      'sc.interrupt': 'Interrupt the current task',
      'sc.pause': 'Pause / resume output',
      'sc.history': 'Recall task history',
      'sc.send': 'Send the task',
      'footer.tagline': 'Sunny — hand it all to me.',
      'footer.note': 'Demo page: install counts are simulated, the film is a local placeholder, and no real backend is connected.',
      'fallback.title': 'WebGL is unavailable in this environment',
      'fallback.desc': 'A static starfield gradient is shown instead; the rest of the page still works.',
      'a11y.nav': 'Main navigation',
      'a11y.dock': 'Particle control dock',
      'a11y.hud': 'Particle background status',
      'a11y.themes': 'Theme colors',
      'a11y.docs': 'Product documentation',
      'a11y.shortcuts': 'Session shortcuts',
      'a11y.heroMetrics': 'Product metrics',
      'a11y.installCount': 'Install count',
      'a11y.copyStatus': 'Copy status',
      'a11y.snapshotStatus': 'Snapshot status',
      'a11y.dockStatus': 'Dock status',
    },
  };

  const PHRASES = {
    zh: ['排查线上问题', '写代码', '跑测试', '做 PPT', '生图修图', '剪视频', '填申请', '检索学习'],
    en: ['debug production', 'write code', 'run tests', 'build decks', 'edit images', 'cut videos', 'fill forms', 'research'],
  };

  const THEMES = [
    { id: 'amber', labelKey: 'theme.amber', core: '#ffd9a0', accent: '#ff8a3d', glow: '#ffb347' },
    { id: 'aurora', labelKey: 'theme.aurora', core: '#b9fbff', accent: '#37c8ff', glow: '#38f2c8' },
    { id: 'ember', labelKey: 'theme.ember', core: '#ffc2d1', accent: '#ff4d6d', glow: '#ff2e63' },
  ];

  const PARTICLE = Object.freeze({ min: 20000, max: 260000, step: 5000, default: 160000 });

  const RANGES = Object.freeze({
    speed: Object.freeze({ min: 0, max: 3, step: 0.05, default: 1 }),
    corona: Object.freeze({ min: 0, max: 1.5, step: 0.05, default: 0.8 }),
    inclination: Object.freeze({ min: 0, max: 1.2, step: 0.05, default: 0.55 }),
    glow: Object.freeze({ min: 0, max: 1.5, step: 0.05, default: 0.7 }),
    pointerForce: Object.freeze({ min: -1, max: 1, step: 0.05, default: 0.65 }),
  });

  const INSTALL_COUNT = 12846;
  const INSTALL_COMMAND = 'npm install -g @ali/sunny';

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function clampParticleCount(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return PARTICLE.default;
    const stepped = Math.round(numeric / PARTICLE.step) * PARTICLE.step;
    return clamp(stepped, PARTICLE.min, PARTICLE.max);
  }

  function clampRange(name, value) {
    const range = RANGES[name];
    if (!range) return 0;
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return range.default;
    return clamp(numeric, range.min, range.max);
  }

  function defaultState() {
    return {
      lang: 'zh',
      theme: 'amber',
      particleCount: PARTICLE.default,
      speed: RANGES.speed.default,
      corona: RANGES.corona.default,
      inclination: RANGES.inclination.default,
      glow: RANGES.glow.default,
      pointerForce: RANGES.pointerForce.default,
      copy: { status: 'idle', nonce: 0 },
      phraseIndex: 0,
    };
  }

  function resetState(state) {
    const fresh = defaultState();
    if (state && LANGS.includes(state.lang)) fresh.lang = state.lang;
    return fresh;
  }

  function multiply32(seed) {
    let a = seed >>> 0;
    return function random() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randomBetween(rng, min, max, step) {
    const raw = min + rng() * (max - min);
    if (!step) return raw;
    return clamp(Math.round(raw / step) * step, min, max);
  }

  function randomizeState(rng, base) {
    const random = typeof rng === 'function' ? rng : Math.random;
    const state = Object.assign(defaultState(), base || {});
    state.theme = THEMES[Math.floor(random() * THEMES.length)].id;
    state.particleCount = Math.round(
      (PARTICLE.min + random() * (PARTICLE.max - PARTICLE.min)) / PARTICLE.step,
    ) * PARTICLE.step;
    state.particleCount = clampParticleCount(state.particleCount);
    state.speed = roundTo(randomBetween(random, RANGES.speed.min, RANGES.speed.max), 2);
    state.corona = roundTo(randomBetween(random, RANGES.corona.min, RANGES.corona.max), 2);
    state.inclination = roundTo(randomBetween(random, RANGES.inclination.min, RANGES.inclination.max), 2);
    state.glow = roundTo(randomBetween(random, RANGES.glow.min, RANGES.glow.max), 2);
    state.pointerForce = roundTo(
      randomBetween(random, RANGES.pointerForce.min, RANGES.pointerForce.max),
      2,
    );
    state.phraseIndex = 0;
    return state;
  }

  function roundTo(value, digits) {
    const factor = Math.pow(10, digits);
    return Math.round(value * factor) / factor;
  }

  function createTranslator(dict, lang) {
    const primary = dict[lang] || dict.zh;
    return function translate(key, vars) {
      let text = hasOwn(primary, key) ? primary[key] : hasOwn(dict.zh, key) ? dict.zh[key] : key;
      if (vars) {
        text = text.replace(/\{(\w+)\}/g, (match, name) =>
          hasOwn(vars, name) && vars[name] !== null && vars[name] !== undefined ? String(vars[name]) : match,
        );
      }
      return text;
    };
  }

  function nextPhraseIndex(index, length) {
    if (!Number.isFinite(index) || length <= 0) return 0;
    return (Math.floor(index) + 1) % length;
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function formatMissionTime(milliseconds) {
    const safe = Number.isFinite(milliseconds) && milliseconds > 0 ? milliseconds : 0;
    const total = Math.floor(safe / 1000);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    return `T+${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
  }

  function formatPointer(x, y) {
    const px = Number.isFinite(x) ? x : 0;
    const py = Number.isFinite(y) ? y : 0;
    return `X ${px.toFixed(2)} · Y ${py.toFixed(2)}`;
  }

  function formatParticleCount(value, lang) {
    const count = clampParticleCount(value);
    if (lang === 'en') {
      return String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
    if (count >= 10000) {
      return `${(count / 10000).toFixed(1)} 万`;
    }
    return String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function formatInstallCount(value, lang) {
    const count = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : INSTALL_COUNT;
    return String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function orbitCount(inclination) {
    const tilt = clampRange('inclination', inclination);
    return Math.max(3, Math.round(3 + (RANGES.inclination.max - tilt) * 6));
  }

  function copyFeedbackReducer(state, event) {
    const current = state && typeof state === 'object' ? state : { status: 'idle', nonce: 0 };
    const nonce = Number.isFinite(current.nonce) ? current.nonce : 0;
    switch (event) {
      case 'COPY_SUCCESS':
        return { status: 'success', nonce: nonce + 1 };
      case 'COPY_ERROR':
        return { status: 'error', nonce: nonce + 1 };
      case 'RESET':
        return { status: 'idle', nonce };
      default:
        return { status: current.status || 'idle', nonce };
    }
  }

  function pad(value, size) {
    return String(value).padStart(size, '0');
  }

  function snapshotFilename(themeId, date) {
    const theme = themeById(themeId);
    const when = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    const stamp = [
      when.getUTCFullYear(),
      pad(when.getUTCMonth() + 1, 2),
      pad(when.getUTCDate(), 2),
      '-',
      pad(when.getUTCHours(), 2),
      pad(when.getUTCMinutes(), 2),
      pad(when.getUTCSeconds(), 2),
    ].join('');
    return `sunny-${theme.id}-${stamp}.png`;
  }

  function themeById(themeId) {
    return THEMES.find((theme) => theme.id === themeId) || THEMES[0];
  }

  function hexToRgb(hex) {
    const normalized = String(hex).replace('#', '');
    const full = normalized.length === 3
      ? normalized.split('').map((char) => char + char).join('')
      : normalized;
    const value = Number.parseInt(full, 16);
    if (!Number.isFinite(value) || full.length !== 6) return [1, 1, 1];
    return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
  }

  return {
    LANGS,
    I18N,
    PHRASES,
    THEMES,
    PARTICLE,
    RANGES,
    INSTALL_COUNT,
    INSTALL_COMMAND,
    clamp,
    clampParticleCount,
    clampRange,
    defaultState,
    resetState,
    multiply32,
    randomizeState,
    createTranslator,
    nextPhraseIndex,
    formatMissionTime,
    formatPointer,
    formatParticleCount,
    formatInstallCount,
    orbitCount,
    copyFeedbackReducer,
    snapshotFilename,
    themeById,
    hexToRgb,
  };
});
