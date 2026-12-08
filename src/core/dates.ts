/** 日付ユーティリティ（ローカル時刻、週は日曜始まり） */

export function ymd(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** その日を含む週の日曜日 */
export function weekStart(d: Date): Date {
  return addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -d.getDay());
}

export function weekDays(start: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** 週を代表する年月（週の中で日数の多い月 = 木曜日の月） */
export function weekMonth(start: Date): { year: number; month: number } {
  const thu = addDays(start, 4);
  return { year: thu.getFullYear(), month: thu.getMonth() + 1 };
}

/** 年月を選んだときに表示する最初の週（その月の1日を含む週） */
export function firstWeekOfMonth(year: number, month: number): Date {
  return weekStart(new Date(year, month - 1, 1));
}

export const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
