import { describe, expect, it } from 'vitest';
import { filterQuery } from '../src/umami/filters.js';

describe('filterQuery', () => {
  it('passes a path filter as is', () => {
    expect(filterQuery({ path: 'c./grant/' })).toEqual({ path: 'c./grant/' });
  });

  it('numbers event-property filters as string equality', () => {
    const query = filterQuery({
      event: 'button_form',
      eventProperties: [
        { name: 'current_path', value: 'subscribe' },
        { name: 'link_text', value: 'Subscribe' },
      ],
    });

    expect(query).toEqual({
      event: 'button_form',
      epf0: '1.eq.current_path.subscribe',
      epf1: '1.eq.link_text.Subscribe',
    });
  });

  it('encodes a dot in a property name, so it cannot split the filter', () => {
    const query = filterQuery({ eventProperties: [{ name: 'a.b', value: 'c' }] });

    expect(query).toEqual({ epf0: '1.eq.a%2Eb.c' });
  });

  it('gives no parameters without filters', () => {
    expect(filterQuery(undefined)).toEqual({});
    expect(filterQuery({})).toEqual({});
  });
});
