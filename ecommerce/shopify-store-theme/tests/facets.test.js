import { describe, expect, it } from 'vitest';
import { buildSearchParams, sectionUrl } from '../theme/assets/facets.js';

describe('facets helpers', () => {
  it('drops empty fields such as blank price inputs', () => {
    const data = new FormData();
    data.append('filter.v.availability', '1');
    data.append('filter.p.m.custom.roast_level', 'Light');
    data.append('filter.p.m.custom.roast_level', 'Dark');
    data.append('filter.v.price.gte', '');
    data.append('filter.v.price.lte', ' 40 ');
    data.append('sort_by', 'price-ascending');
    expect(buildSearchParams(data).toString()).toBe(
      'filter.v.availability=1&filter.p.m.custom.roast_level=Light&filter.p.m.custom.roast_level=Dark&filter.v.price.lte=40&sort_by=price-ascending'
    );
  });

  it('adds section_id for the Section Rendering API', () => {
    expect(sectionUrl('/collections/coffee?sort_by=manual', 'template--1__main')).toBe(
      `${window.location.origin}/collections/coffee?sort_by=manual&section_id=template--1__main`
    );
  });
});
