import { describe, it, expect } from 'vitest';
import {
  DAILY_REMINDER_BASE_ID,
  DAILY_REMINDER_SLOTS,
  buildCalendarReminderIcs,
  buildReminderCopy,
  buildReminderSchedule,
  formatReminderTimeLabel,
  parseReminderTime,
} from './notifications';

describe('notifications utility', () => {
  it('parses and formats reminder times safely', () => {
    expect(parseReminderTime('20:30')).toEqual({ hour: 20, minute: 30 });
    expect(parseReminderTime('07:05')).toEqual({ hour: 7, minute: 5 });
    expect(parseReminderTime('invalid')).toEqual({ hour: 20, minute: 0 });
    expect(formatReminderTimeLabel('20:00')).toBe('8:00 PM');
    expect(formatReminderTimeLabel('00:15')).toBe('12:15 AM');
    expect(formatReminderTimeLabel('12:30')).toBe('12:30 PM');
  });

  it('returns empty schedule when reminders are disabled', () => {
    const plan = buildReminderSchedule({
      enabled: false,
      time: '20:00',
      now: new Date(2026, 4, 10, 10, 0, 0),
    });
    expect(plan).toEqual([]);
  });

  it('schedules today when not studied yet and reminder time is in the future', () => {
    const now = new Date(2026, 4, 10, 14, 0, 0); // 2:00 PM
    const plan = buildReminderSchedule({
      enabled: true,
      time: '20:00',
      uiLang: 'en',
      streak: 5,
      dueCount: 4,
      dailyXp: 0,
      dailyGoalXp: 50,
      lastStudyDate: '2026-05-09',
      now,
    });

    expect(plan).toHaveLength(DAILY_REMINDER_SLOTS);
    expect(plan[0].id).toBe(DAILY_REMINDER_BASE_ID);
    expect(plan[0].at.getDate()).toBe(10);
    expect(plan[0].at.getHours()).toBe(20);
    expect(plan[0].at.getMinutes()).toBe(0);
    expect(plan[0].title).toContain('5-day streak');
    expect(plan[0].body).toContain('4 words');
    expect(plan[0].extra.target).toBe('due');
    expect(plan[0].repeating).toBe(false);
    expect(plan[plan.length - 1].repeating).toBe(true);
  });

  it('skips today if learner already studied today', () => {
    const now = new Date(2026, 4, 10, 14, 0, 0);
    const plan = buildReminderSchedule({
      enabled: true,
      time: '20:00',
      uiLang: 'bn',
      streak: 6,
      dueCount: 3,
      dailyXp: 25,
      dailyGoalXp: 50,
      lastStudyDate: '2026-05-10',
      now,
    });

    expect(plan).toHaveLength(DAILY_REMINDER_SLOTS);
    expect(plan[0].at.getDate()).toBe(11);
    expect(plan[0].at.getHours()).toBe(20);
  });

  it('skips today if the reminder time has already passed', () => {
    const now = new Date(2026, 4, 10, 21, 15, 0); // 9:15 PM
    const plan = buildReminderSchedule({
      enabled: true,
      time: '20:00',
      lastStudyDate: '2026-05-09',
      now,
    });

    expect(plan[0].at.getDate()).toBe(11);
  });

  it('generates Bengali copy with Bengali numerals when uiLang is bn', () => {
    const copy = buildReminderCopy({
      dayOffset: 0,
      uiLang: 'bn',
      streak: 7,
      dueCount: 5,
    });
    expect(copy.title).toContain('৭');
    expect(copy.body).toContain('৫');
    expect(copy.target).toBe('due');
  });

  it('builds a valid daily recurring .ics calendar reminder', () => {
    const ics = buildCalendarReminderIcs({
      time: '20:30',
      uiLang: 'en',
      now: new Date(2026, 4, 10, 10, 0, 0),
    });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('RRULE:FREQ=DAILY');
    expect(ics).toContain('DTSTART:20260510T203000');
    expect(ics).toContain('END:VCALENDAR');
  });
});
