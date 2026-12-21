/** تاریخ چرخهٔ روزانه در منطقهٔ زمانی تنظیم‌شده. */
export function cycleDate(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function shouldResetCycle(stored: string | null | undefined, today: string): boolean {
  return stored !== today;
}
