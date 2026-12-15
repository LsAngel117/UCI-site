/**
 * Compact table date helpers for the admin sermon list (mockup layout).
 *
 * The mockup renders dates as `30 sep 2026` and instants as
 * `30 sep 2026, 09:15 a. m.`; calendar dates must never shift by timezone.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  formatShortDate,
  formatShortInstant,
} from '../src/admin/src/lib/format';

describe('admin compact date formatting', () => {
  test('formats calendar dates as dd mon yyyy without timezone drift', () => {
    assert.equal(formatShortDate('2026-09-30'), '30 sep 2026');
    assert.equal(formatShortDate('2026-04-05'), '05 abr 2026');
    assert.equal(formatShortDate('2026-12-06'), '06 dic 2026');
    assert.equal(formatShortDate(null), '—');
    assert.equal(formatShortDate('not-a-date'), '—');
  });

  test('formats instants with the compact day and 12h time', () => {
    assert.equal(
      formatShortInstant('2026-09-30T09:15:00'),
      '30 sep 2026, 09:15 a. m.',
    );
    assert.equal(formatShortInstant(null), '—');
    assert.equal(formatShortInstant('not-a-date'), '—');
  });
});
