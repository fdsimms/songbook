import { afterEach, describe, expect, it } from 'vitest';
import { dateOfDayKey, dateStyleFor, dayAndTime, dayBreaks, dayDate, dayHeading, dayKeyOf, editedLabel, setDateStyle, longDay, relativeDay, shortDateTime, timeOfDay } from '../../src/core/dates';

// Local times, so the suite means the same in every zone.
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString();
const now = new Date(2026, 11, 11, 9, 30);

describe('editedLabel', () => {
  it('gives the time for a song edited today, late at night included', () => {
    expect(editedLabel(at(2026, 12, 11, 8, 5), now)).toBe('Edited today at 8:05 AM');
    expect(editedLabel(at(2026, 12, 11, 0, 1), now)).toBe('Edited today at 12:01 AM');
  });

  it('says yesterday for the calendar day before, even just before midnight', () => {
    expect(editedLabel(at(2026, 12, 10, 23, 59), now)).toBe('Edited yesterday');
  });

  it('says yesterday across a month and a year boundary', () => {
    expect(editedLabel(at(2026, 11, 30, 18), new Date(2026, 11, 1, 9))).toBe('Edited yesterday');
    expect(editedLabel(at(2025, 12, 31, 18), new Date(2026, 0, 1, 9))).toBe('Edited yesterday');
  });

  it('gives the date for older edits, and the year once it is not this year', () => {
    expect(editedLabel(at(2026, 12, 3), now)).toBe('Edited Dec 3');
    expect(editedLabel(at(2025, 12, 3), now)).toBe('Edited Dec 3, 2025');
  });

  it('shows nothing for a missing or unreadable date', () => {
    expect(editedLabel('', now)).toBeNull();
    expect(editedLabel(null, now)).toBeNull();
    expect(editedLabel('not a date', now)).toBeNull();
  });
});

describe('shortDateTime', () => {
  it('gives the month, day and time', () => {
    expect(shortDateTime(at(2026, 12, 3, 15, 32))).toBe('Dec 3, 3:32 PM');
  });

  it('shows nothing for a missing or unreadable date', () => {
    expect(shortDateTime(null)).toBeNull();
    expect(shortDateTime('nope')).toBeNull();
  });
});

describe('relativeDay', () => {
  it('reads after another word', () => {
    expect(relativeDay(at(2026, 12, 11, 8, 5), now)).toBe('today at 8:05 AM');
    expect(relativeDay(at(2026, 12, 10), now)).toBe('yesterday');
    expect(relativeDay(at(2026, 12, 3), now)).toBe('Dec 3');
    expect(relativeDay('', now)).toBeNull();
  });
});

describe('day keys', () => {
  it('names the phone\'s own calendar day, late at night included', () => {
    expect(dayKeyOf(new Date(2026, 11, 11, 23, 59))).toBe('2026-12-11');
    expect(dayKeyOf(new Date(2027, 0, 5, 0, 1))).toBe('2027-01-05');
  });

  it('reads one back as local midnight, and refuses what isn\'t a real day', () => {
    expect(dateOfDayKey('2027-05-01')).toEqual(new Date(2027, 4, 1));
    expect(dateOfDayKey('2027-02-30')).toBeNull();
    expect(dateOfDayKey('May 1')).toBeNull();
  });

  it('writes one out in full', () => {
    expect(longDay('2027-05-01')).toBe('May 1, 2027');
    expect(longDay(null)).toBeNull();
  });
});

describe('day headings for takes', () => {
  const now = new Date(2026, 11, 17, 16, 0);
  it("says Today, Yesterday, the date, and the year once it isn't this one", () => {
    expect(dayHeading(new Date(2026, 11, 17, 9, 5).toISOString(), now)).toBe('Today');
    expect(dayHeading(new Date(2026, 11, 16, 23, 59).toISOString(), now)).toBe('Yesterday');
    expect(dayHeading(new Date(2026, 11, 12, 21, 10).toISOString(), now)).toBe('Dec 12');
    expect(dayHeading(new Date(2025, 11, 12, 21, 10).toISOString(), now)).toBe('Dec 12, 2025');
    expect(dayHeading('nonsense', now)).toBeNull();
  });

  it('gives the time alone', () => {
    expect(timeOfDay(new Date(2026, 11, 17, 15, 46).toISOString())).toBe('3:46 PM');
  });

  it('gives the day and the time together, for a row with no heading over it', () => {
    expect(dayAndTime(new Date(2026, 11, 17, 2, 7).toISOString(), now)).toBe('Today, 2:07 AM');
    expect(dayAndTime(new Date(2026, 11, 16, 20, 15).toISOString(), now)).toBe('Yesterday, 8:15 PM');
    expect(dayAndTime(new Date(2025, 11, 12, 20, 15).toISOString(), now)).toBe('Dec 12, 2025, 8:15 PM');
    expect(dayAndTime('nonsense', now)).toBeNull();
  });

  it('puts a heading over the first row of each day', () => {
    const rows = [new Date(2026, 11, 17, 15, 46), new Date(2026, 11, 17, 15, 41), new Date(2026, 11, 12, 21, 10), new Date(2026, 11, 12, 9, 0)].map((d) => d.toISOString());
    expect(dayBreaks(rows, now)).toEqual(['Today', null, 'Dec 12', null]);
  });
});

describe('the phone\'s region', () => {
  afterEach(() => setDateStyle(null));

  it('is read from how iOS names a locale', () => {
    expect(['en_US', 'en_GB', 'fr_FR', 'zh-Hans_CN', 'es_419', 'de-CH'].map((id) => dateStyleFor(id).locale)).toEqual(['en-US', 'en-GB', 'en-FR', 'en-CN', 'en-419', 'en-CH']);
    expect(dateStyleFor('en_US@rg=gbzzzz').locale).toBe('en-GB');
    expect(dateStyleFor('en_AU@calendar=gregorian').locale).toBe('en-AU');
    expect([null, undefined, '', 'en'].map((id) => dateStyleFor(id).locale)).toEqual(['en-US', 'en-US', 'en-US', 'en-US']);
  });

  it('sets the order and the clock, and the words stay English', () => {
    const iso = at(2026, 12, 3, 15, 32);
    setDateStyle(dateStyleFor('en_GB'));
    expect(shortDateTime(iso)).toBe('3 Dec, 15:32');
    expect(dayDate(new Date(iso), now)).toBe('3 Dec');
    expect(longDay('2027-05-01')).toBe('1 May 2027');
    setDateStyle(dateStyleFor('de_DE'));
    expect(shortDateTime(iso)).toMatch(/^3 Dec.*15:32$/);
  });

  it('takes the clock the person picked over the region\'s', () => {
    const iso = at(2026, 12, 3, 0, 5);
    setDateStyle(dateStyleFor('en_US', '24'));
    expect(timeOfDay(iso)).toBe('00:05');
    setDateStyle(dateStyleFor('en_GB', '12'));
    expect(timeOfDay(iso)?.toLowerCase().replace(/\s/g, ' ')).toBe('12:05 am');
  });
});
