import type { DiaryEntry, NutritionPlan, NutritionValues } from './types';
import { addNutrition, localDateKey, ZERO_NUTRITION } from './nutrition.ts';

/** Valid calendar date, not merely a 10-character or regex match. */
export function isDateKey(input: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) return false;
  const [year, month, day] = input.split('-').map(Number);
  if (year < 1900 || year > 2100) return false;
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function changeDay(key: string, days: number): string {
  if (!isDateKey(key) || !Number.isSafeInteger(days) || Math.abs(days) > 3650) throw new RangeError('Ungültiger Datumswechsel.');
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day, 12);
  date.setDate(date.getDate() + days);
  return localDateKey(date);
}

export function rollingKeys(until: string, length: number): string[] {
  if (!isDateKey(until) || !Number.isSafeInteger(length) || length < 1 || length > 365) throw new RangeError('Ungültiger Zeitraum.');
  return Array.from({ length }, (_, i) => changeDay(until, i - length + 1));
}

export interface DailyNutrition {
  date: string;
  logged: boolean;
  entries: number;
  nutrition: NutritionValues;
}
export function dailyHistory(entries: readonly DiaryEntry[], days: readonly string[]): DailyNutrition[] {
  const byDay = new Map<string, NutritionValues[]>();
  for (const entry of entries) {
    if (!byDay.has(entry.localDate)) byDay.set(entry.localDate, []);
    byDay.get(entry.localDate)!.push(entry.nutrition);
  }
  return days.map(date => {
    const items = byDay.get(date) ?? [];
    return { date, logged: items.length > 0, entries: items.length,
      nutrition: items.length ? addNutrition(items) : { ...ZERO_NUTRITION } };
  });
}

export interface HistorySummary {
  loggedDays: number;
  days: number;
  avgCalories: number | null;
  avgProtein: number | null;
  matchedGoalDays: number | null;
}
/** A day without an entry is unknown, not a zero-calorie day. */
export function summarizeHistory(days: readonly DailyNutrition[], plan: NutritionPlan | null): HistorySummary {
  const logged = days.filter(day => day.logged);
  const count = logged.length;
  const matched = plan ? logged.filter(day => Math.abs(day.nutrition.kcal - plan.dailyTargetKcal) <= plan.dailyTargetKcal * 0.1).length : null;
  return { loggedDays: count, days: days.length,
    avgCalories: count ? Math.round(logged.reduce((s, d) => s + d.nutrition.kcal, 0) / count) : null,
    avgProtein: count ? Math.round(logged.reduce((s, d) => s + d.nutrition.proteinG, 0) / count) : null,
    matchedGoalDays: count ? matched : null };
}

export interface PeriodBar { label: string; value: number | null; loggedDays: number }
/** The 30/90-day graph groups by consecutive 7-day windows; missing data remains absent. */
export function periodBars(days: readonly DailyNutrition[], grouping: 1 | 7): PeriodBar[] {
  const bars: PeriodBar[] = [];
  for (let offset = 0; offset < days.length; offset += grouping) {
    const batch = days.slice(offset, offset + grouping);
    const logged = batch.filter(d => d.logged);
    const last = batch[batch.length - 1]?.date;
    bars.push({ label: grouping === 1 ? `${Number(last?.slice(8))}.` : `${Number(batch[0]?.date.slice(8))}.`,
      value: logged.length ? Math.round(logged.reduce((s, d) => s + d.nutrition.kcal, 0) / logged.length) : null,
      loggedDays: logged.length });
  }
  return bars;
}

/**
 * Zieltag für einen neuen Eintrag aus einem Routen-Parameter.
 * Erlaubt Nachtragen für vergangene Tage (z. B. gestern nach Mitternacht),
 * fällt aber bei fehlenden, ungültigen oder zukünftigen Daten auf heute zurück.
 */
export function entryDateFromParam(param: unknown, now: Date = new Date()): string {
  const today = localDateKey(now);
  return typeof param === 'string' && isDateKey(param) && param <= today ? param : today;
}
