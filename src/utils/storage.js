/** LocalStorage hook with safe JSON parsing and cross-tab sync. */
import { useState, useEffect, useCallback } from 'react';

export function useLocalStorage(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw !== null ? JSON.parse(raw) : initialValue;
    } catch {
      return initialValue;
    }
  });

  const setStoredValue = useCallback(
    (updater) => {
      setValue((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        try {
          window.localStorage.setItem(key, JSON.stringify(next));
        } catch (err) {
          console.error(`Failed saving ${key} to localStorage:`, err);
        }
        return next;
      });
    },
    [key]
  );

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === key && e.newValue !== null) {
        try {
          setValue(JSON.parse(e.newValue));
        } catch {
          // ignore malformed external writes
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key]);

  return [value, setStoredValue];
}

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysKey(days, baseDate = new Date()) {
  const d = new Date(baseDate);
  d.setDate(d.getDate() + days);
  return todayKey(d);
}

/** Integer day difference between two YYYY-MM-DD local date keys (`toKey - fromKey`). */
export function diffDaysKey(fromKey, toKey) {
  if (!fromKey || !toKey) return Infinity;
  const parse = (k) => {
    const parts = String(k).split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return Date.UTC(parts[0], parts[1] - 1, parts[2]);
  };
  const a = parse(fromKey);
  const b = parse(toKey);
  if (a === null || b === null) return Infinity;
  return Math.round((b - a) / 86400000);
}
