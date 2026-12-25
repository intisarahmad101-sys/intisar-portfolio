/**
 * Site-wide behaviour: header menus, announcement bar, hero slideshow, quantity inputs.
 */
import { prefersReducedMotion } from './theme-utils.js';

class HeaderComponent extends HTMLElement {
  connectedCallback() {
    this.details = Array.from(this.querySelectorAll('details'));
    this.details.forEach((detail) => {
      detail.addEventListener('toggle', () => this.onToggle(detail));
    });
    this.onDocumentClick = (event) => {
      if (!this.contains(event.target)) this.closeAll();
    };
    this.onKeydown = (event) => {
      if (event.key !== 'Escape') return;
      const open = this.details.filter((d) => d.open);
      if (open.length === 0) return;
      const last = open[open.length - 1];
      last.open = false;
      last.querySelector('summary').focus();
    };
    document.addEventListener('click', this.onDocumentClick);
    document.addEventListener('keydown', this.onKeydown);
    this.setHeaderBottom();
    window.addEventListener('resize', () => this.setHeaderBottom(), { passive: true });
  }

  disconnectedCallback() {
    document.removeEventListener('click', this.onDocumentClick);
    document.removeEventListener('keydown', this.onKeydown);
  }

  onToggle(detail) {
    if (detail.open) {
      // Only one top-level panel open at a time; nested accordions in the mobile drawer stay independent.
      this.details
        .filter((other) => other !== detail && other.open && !other.contains(detail) && !detail.contains(other))
        .forEach((other) => {
          other.open = false;
        });
      this.setHeaderBottom();
      const search = detail.querySelector('input[type="search"]');
      if (search) search.focus();
    }
    if (detail.matches('[data-menu-drawer]')) document.body.classList.toggle('is-locked', detail.open);
  }

  closeAll() {
    this.details.forEach((detail) => {
      if (detail.open && !detail.closest('.menu-drawer__panel')) detail.open = false;
    });
  }

  setHeaderBottom() {
    const bottom = Math.round(this.getBoundingClientRect().bottom);
    document.documentElement.style.setProperty('--header-bottom', `${bottom}px`);
  }
}

class AnnouncementBar extends HTMLElement {
  connectedCallback() {
    this.items = Array.from(this.querySelectorAll('.announcement__item'));
    if (this.items.length < 2 || prefersReducedMotion()) return;
    this.index = 0;
    this.paused = false;
    this.addEventListener('mouseenter', () => (this.paused = true));
    this.addEventListener('mouseleave', () => (this.paused = false));
    this.addEventListener('focusin', () => (this.paused = true));
    this.addEventListener('focusout', () => (this.paused = false));
    this.timer = setInterval(() => this.next(), Number(this.dataset.interval) || 6000);
  }

  disconnectedCallback() {
    clearInterval(this.timer);
  }

  next() {
    if (this.paused) return;
    this.items[this.index].hidden = true;
    this.index = (this.index + 1) % this.items.length;
    this.items[this.index].hidden = false;
  }
}

class SlideShow extends HTMLElement {
  connectedCallback() {
    this.slides = Array.from(this.querySelectorAll('[data-slide]'));
    this.dots = Array.from(this.querySelectorAll('[data-slide-dot]'));
    this.pauseButton = this.querySelector('[data-slide-pause]');
    this.index = 0;
    if (this.slides.length < 2) return;

    this.querySelector('[data-slide-prev]')?.addEventListener('click', () => this.goTo(this.index - 1, true));
    this.querySelector('[data-slide-next]')?.addEventListener('click', () => this.goTo(this.index + 1, true));
    this.dots.forEach((dot) => dot.addEventListener('click', () => this.goTo(Number(dot.dataset.slideDot), true)));
    this.pauseButton?.addEventListener('click', () => this.togglePause());

    this.autoplay = this.dataset.autoplay === 'true' && !prefersReducedMotion();
    if (this.autoplay) {
      this.addEventListener('mouseenter', () => this.stop());
      this.addEventListener('mouseleave', () => this.start());
      this.addEventListener('focusin', () => this.stop());
      this.addEventListener('focusout', (event) => {
        if (!this.contains(event.relatedTarget)) this.start();
      });
      this.start();
    } else if (this.pauseButton) {
      this.pauseButton.hidden = true;
    }
  }

  disconnectedCallback() {
    this.stop();
  }

  goTo(index, userInitiated = false) {
    const count = this.slides.length;
    this.index = (index + count) % count;
    this.slides.forEach((slide, i) => {
      const active = i === this.index;
      slide.classList.toggle('is-active', active);
      if (active) slide.removeAttribute('aria-hidden');
      else slide.setAttribute('aria-hidden', 'true');
      slide.querySelectorAll('[data-slide-focusable]').forEach((el) => {
        if (active) el.removeAttribute('tabindex');
        else el.setAttribute('tabindex', '-1');
      });
    });
    this.dots.forEach((dot, i) => {
      if (i === this.index) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
    if (userInitiated) {
      this.querySelector('.hero__track')?.setAttribute('aria-live', 'polite');
    }
  }

  start() {
    if (!this.autoplay || this.userPaused) return;
    this.stop();
    this.timer = setInterval(() => this.goTo(this.index + 1), Number(this.dataset.interval) || 6000);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  togglePause() {
    this.userPaused = !this.userPaused;
    this.pauseButton.setAttribute('aria-pressed', String(this.userPaused));
    if (this.userPaused) this.stop();
    else this.start();
  }
}

class QuantityInput extends HTMLElement {
  connectedCallback() {
    this.input = this.querySelector('input');
    this.querySelectorAll('button').forEach((button) => {
      button.addEventListener('click', () => {
        const min = Number(this.input.min || 0);
        const current = Number(this.input.value) || 0;
        const next = button.name === 'plus' ? current + 1 : Math.max(current - 1, min);
        if (next === current) return;
        this.input.value = String(next);
        this.input.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
  }
}

let autosubmitTimer;
document.addEventListener('change', (event) => {
  const input = event.target.closest('[data-autosubmit]');
  if (!input || !input.form) return;
  clearTimeout(autosubmitTimer);
  autosubmitTimer = setTimeout(() => input.form.requestSubmit(), 500);
});

if (!customElements.get('header-component')) customElements.define('header-component', HeaderComponent);
if (!customElements.get('announcement-bar')) customElements.define('announcement-bar', AnnouncementBar);
if (!customElements.get('slide-show')) customElements.define('slide-show', SlideShow);
if (!customElements.get('quantity-input')) customElements.define('quantity-input', QuantityInput);
