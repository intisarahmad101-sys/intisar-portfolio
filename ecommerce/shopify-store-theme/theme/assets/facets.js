/**
 * Storefront filtering and sorting with the Section Rendering API.
 * Falls back to a normal page load if the section request fails.
 */
import { debounce } from './theme-utils.js';

/** Builds the query string from the filter form, dropping empty values (e.g. blank price fields). */
export function buildSearchParams(formData) {
  const params = new URLSearchParams();
  for (const [key, value] of formData.entries()) {
    if (typeof value === 'string' && value.trim() !== '') params.append(key, value.trim());
  }
  return params;
}

export function sectionUrl(url, sectionId) {
  const target = new URL(url, window.location.origin);
  target.searchParams.set('section_id', sectionId);
  return target.toString();
}

export class FacetFilters extends HTMLElement {
  connectedCallback() {
    this.form = this.querySelector('[data-facets-form]');
    this.sectionId = this.dataset.section;
    this.openButton = this.querySelector('[data-facets-open]');
    this.overlay = this.querySelector('.facets__overlay');
    this.debouncedApply = debounce(() => this.applyForm(), 450);

    this.addEventListener('change', (event) => {
      if (event.target.closest('form, select')) this.debouncedApply();
    });
    this.form?.addEventListener('submit', (event) => {
      event.preventDefault();
      this.applyForm();
      this.close();
    });
    this.addEventListener('click', (event) => {
      if (event.target.closest('[data-facets-open]')) this.open();
      else if (event.target.closest('[data-facets-close]')) this.close();
    });
    this.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.classList.contains('is-open')) this.close();
    });
    document.addEventListener('click', (event) => {
      const link = event.target.closest('[data-facet-link], #ProductGridContainer .pagination a');
      if (!link || !document.contains(this)) return;
      event.preventDefault();
      this.render(link.href);
    });
    window.addEventListener('popstate', () => this.render(window.location.href, false));
  }

  open() {
    this.classList.add('is-open');
    this.openButton?.setAttribute('aria-expanded', 'true');
    if (this.overlay) this.overlay.hidden = false;
    document.body.classList.add('is-locked');
    this.querySelector('[data-facets-close]')?.focus();
  }

  close() {
    if (!this.classList.contains('is-open')) return;
    this.classList.remove('is-open');
    this.openButton?.setAttribute('aria-expanded', 'false');
    if (this.overlay) this.overlay.hidden = true;
    document.body.classList.remove('is-locked');
    this.openButton?.focus();
  }

  applyForm() {
    const params = buildSearchParams(new FormData(this.form));
    this.render(`${window.location.pathname}?${params.toString()}`);
  }

  async render(url, push = true) {
    const results = document.querySelector('[data-facet-results]');
    results?.classList.add('is-loading');
    try {
      const response = await fetch(sectionUrl(url, this.sectionId));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const html = new DOMParser().parseFromString(await response.text(), 'text/html');
      this.swap(html);
      if (push) window.history.pushState({}, '', url);
    } catch {
      window.location.assign(url);
    } finally {
      document.querySelector('[data-facet-results]')?.classList.remove('is-loading');
    }
  }

  swap(html) {
    const replace = (selector) => {
      const fresh = html.querySelector(selector);
      const current = document.querySelector(selector);
      if (fresh && current) current.innerHTML = fresh.innerHTML;
    };
    replace('[data-facet-results]');
    replace('[data-active-filters]');
    replace('[data-product-count]');
    replace('[data-facets-open]');

    const focusedId = document.activeElement && document.activeElement.id;
    html.querySelectorAll('[data-filter-values]').forEach((fresh) => {
      const current = this.querySelector(`[data-filter-values="${fresh.dataset.filterValues}"]`);
      if (current) current.innerHTML = fresh.innerHTML;
    });
    if (focusedId) document.getElementById(focusedId)?.focus();
  }
}

if (!customElements.get('facet-filters')) customElements.define('facet-filters', FacetFilters);
