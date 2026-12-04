'use strict';

const root = document.documentElement;
root.classList.remove('no-js');
root.classList.add('js');

const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const prefersReducedMotion = () => reduceMotionQuery.matches;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}

function init() {
  initScrollProgress();
  initReveal();
  initCounters();
  initParallax();
  initMenu();
  initContactForm();
}

function initScrollProgress() {
  const bar = document.querySelector('.scroll-progress span');
  if (!bar) return;

  let frame = 0;
  const update = () => {
    frame = 0;
    const scrollable = root.scrollHeight - window.innerHeight;
    const progress = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
    root.style.setProperty('--scroll-progress', progress.toFixed(4));
  };
  const schedule = () => {
    if (!frame) frame = window.requestAnimationFrame(update);
  };

  update();
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
}

function initReveal() {
  const items = Array.from(document.querySelectorAll('[data-reveal]'));
  if (items.length === 0) return;

  const groups = new Map();
  items.forEach((item) => {
    const parent = item.parentElement || document.body;
    const group = groups.get(parent) || [];
    group.push(item);
    groups.set(parent, group);
  });
  groups.forEach((group) => {
    group.forEach((item, index) => {
      item.style.setProperty('--reveal-delay', `${Math.min(index, 5) * 70}ms`);
    });
  });

  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    items.forEach((item) => item.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.15, rootMargin: '0px 0px -8% 0px' },
  );

  items.forEach((item) => observer.observe(item));
}

function initCounters() {
  const counters = Array.from(document.querySelectorAll('[data-count-to]'));
  if (counters.length === 0) return;

  const showFinal = (el) => {
    el.textContent = `${el.dataset.countTo}${el.dataset.suffix || ''}`;
  };

  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    counters.forEach(showFinal);
    return;
  }

  const animate = (el) => {
    if (el.dataset.counted === 'true') return;
    el.dataset.counted = 'true';

    const target = Number(el.dataset.countTo);
    const suffix = el.dataset.suffix || '';
    if (!Number.isFinite(target)) {
      showFinal(el);
      return;
    }

    const duration = 1400;
    const start = window.performance.now();
    el.textContent = `0${suffix}`;

    const tick = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = `${Math.round(target * eased)}${suffix}`;
      if (progress < 1) {
        window.requestAnimationFrame(tick);
      } else {
        showFinal(el);
      }
    };
    window.requestAnimationFrame(tick);
  };

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        animate(entry.target);
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.4 },
  );

  counters.forEach((counter) => observer.observe(counter));
}

function initParallax() {
  const visual = document.querySelector('[data-parallax]');
  if (!visual) return;
  if (prefersReducedMotion() || !window.matchMedia('(pointer: fine)').matches) return;

  const hero = visual.closest('.hero');
  if (!hero) return;

  let frame = 0;
  let px = 0;
  let py = 0;

  const apply = () => {
    frame = 0;
    visual.style.setProperty('--px', `${px.toFixed(1)}px`);
    visual.style.setProperty('--py', `${py.toFixed(1)}px`);
  };
  const schedule = () => {
    if (!frame) frame = window.requestAnimationFrame(apply);
  };

  hero.addEventListener('pointermove', (event) => {
    const rect = visual.getBoundingClientRect();
    px = ((event.clientX - rect.left) / rect.width - 0.5) * 48;
    py = ((event.clientY - rect.top) / rect.height - 0.5) * 48;
    schedule();
  });

  hero.addEventListener('pointerleave', () => {
    px = 0;
    py = 0;
    schedule();
  });
}

function initMenu() {
  const dialog = document.getElementById('site-menu');
  const toggle = document.querySelector('.menu-toggle');
  if (!dialog || !toggle || typeof dialog.showModal !== 'function') return;

  let lastFocus = null;

  const open = () => {
    lastFocus = document.activeElement;
    document.body.classList.add('menu-open');
    toggle.setAttribute('aria-expanded', 'true');
    dialog.showModal();
    const first = dialog.querySelector('a, button');
    if (first) first.focus();
  };

  const close = () => {
    if (dialog.open) dialog.close();
  };

  toggle.addEventListener('click', open);

  dialog.addEventListener('close', () => {
    document.body.classList.remove('menu-open');
    toggle.setAttribute('aria-expanded', 'false');
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
  });

  dialog.querySelectorAll('.menu-close, .site-menu-nav a').forEach((element) => {
    element.addEventListener('click', close);
  });
}

function initContactForm() {
  const form = document.getElementById('contact-form');
  if (!form) return;

  const status = document.getElementById('form-status');
  const submit = document.getElementById('contact-submit');
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  const showStatus = (message, kind) => {
    if (!status) return;
    status.textContent = message;
    status.classList.toggle('is-success', kind === 'success');
    status.classList.toggle('is-error', kind === 'error');
  };

  const setFieldError = (name, message) => {
    const input = form.elements.namedItem(name);
    const error = document.getElementById(`${name}-error`);
    if (input && typeof input.setAttribute === 'function') {
      input.setAttribute('aria-invalid', message ? 'true' : 'false');
    }
    if (error) {
      error.textContent = message || '';
      error.hidden = !message;
    }
  };

  const clearErrors = () => {
    ['name', 'email', 'company', 'message'].forEach((name) => setFieldError(name, ''));
  };

  const validate = (values) => {
    const errors = {};

    const name = values.name.trim();
    if (!name) errors.name = '请填写您的姓名';
    else if (name.length > 80) errors.name = '姓名不能超过 80 个字符';

    const email = values.email.trim();
    if (!email) errors.email = '请填写邮箱地址';
    else if (email.length > 200 || !emailPattern.test(email)) errors.email = '邮箱格式不正确';

    if (values.company.trim().length > 100) errors.company = '公司名称不能超过 100 个字符';

    const message = values.message.trim();
    if (!message) errors.message = '请填写留言内容';
    else if (message.length < 10) errors.message = '留言内容至少 10 个字符';
    else if (message.length > 5000) errors.message = '留言内容不能超过 5000 个字符';

    return errors;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearErrors();

    const formData = new FormData(form);
    const values = {
      name: String(formData.get('name') || ''),
      email: String(formData.get('email') || ''),
      company: String(formData.get('company') || ''),
      message: String(formData.get('message') || ''),
    };

    const errors = validate(values);
    const errorNames = Object.keys(errors);
    if (errorNames.length > 0) {
      errorNames.forEach((name) => setFieldError(name, errors[name]));
      const first = form.elements.namedItem(errorNames[0]);
      if (first && typeof first.focus === 'function') first.focus();
      showStatus('请检查表单中标红的字段。', 'error');
      return;
    }

    const originalText = submit.textContent;
    submit.disabled = true;
    submit.textContent = '正在发送…';
    showStatus('正在发送留言…', 'pending');

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });

      let payload = {};
      try {
        payload = await response.json();
      } catch {
        payload = {};
      }

      if (response.ok) {
        form.reset();
        showStatus(payload.message || '留言已收到，我们会尽快与您联系。', 'success');
        return;
      }

      if (response.status === 400 && payload.errors) {
        Object.entries(payload.errors).forEach(([name, message]) => setFieldError(name, message));
        const first = form.elements.namedItem(Object.keys(payload.errors)[0]);
        if (first && typeof first.focus === 'function') first.focus();
        showStatus('提交未通过校验，请检查表单提示。', 'error');
        return;
      }

      if (response.status === 429) {
        showStatus('发送过于频繁，请稍后再试。', 'error');
        return;
      }

      if (response.status === 413) {
        showStatus('内容过长，请精简后重试。', 'error');
        return;
      }

      showStatus('发送失败，请稍后再试，或直接发送邮件联系我们。', 'error');
    } catch {
      showStatus('网络异常，请检查连接后重试。', 'error');
    } finally {
      submit.disabled = false;
      submit.textContent = originalText;
    }
  });
}
