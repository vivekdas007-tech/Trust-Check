const ENGLISH_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const IST_TIME_ZONE = 'Asia/Kolkata';

const istDatePartsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: IST_TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

export function parseUtcTimestamp(input: string | null | undefined): Date | null {
  if (!input) return null;
  const raw = input.trim();
  if (!raw) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const d = new Date(`${raw}T00:00:00Z`);
    return isNaN(d.getTime()) ? null : d;
  }

  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw)) {
    const d = new Date(`${raw.replace(' ', 'T')}Z`);
    return isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d;
}

export function formatEnglishDate(iso: string | null | undefined): string {
  if (!iso) return 'N/A';
  const d = parseUtcTimestamp(iso);
  if (!d) return iso;
  const parts = istDatePartsFormatter.formatToParts(d);
  const lookup: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      lookup[part.type] = part.value;
    }
  }
  const day = parseInt(lookup.day || '1', 10);
  const monthIndex = Math.max(0, Math.min(11, parseInt(lookup.month || '1', 10) - 1));
  const year = parseInt(lookup.year || '0', 10);
  return `${day} ${ENGLISH_MONTHS[monthIndex]} ${year}`;
}

export function formatDuration(
  days: number | null | undefined,
  startDate?: string | null,
  endDate?: string | null
): string {
  if (startDate) {
    const start = parseUtcTimestamp(startDate);
    const end = endDate ? parseUtcTimestamp(endDate) : new Date();
    if (start && end) {
      const sY = start.getUTCFullYear();
      const sM = start.getUTCMonth();
      const sD = start.getUTCDate();

      const eY = end.getUTCFullYear();
      const eM = end.getUTCMonth();
      const eD = end.getUTCDate();

      const startDay = Date.UTC(sY, sM, sD);
      const endDay = Date.UTC(eY, eM, eD);

      if (endDay <= startDay) {
        return '0 days';
      }

      let years = eY - sY;
      const daysInTargetMonth = new Date(Date.UTC(eY, sM + 1, 0)).getUTCDate();
      let anniversary = Date.UTC(eY, sM, Math.min(sD, daysInTargetMonth));

      if (endDay < anniversary) {
        years -= 1;
        const daysInPrevMonth = new Date(Date.UTC(eY - 1, sM + 1, 0)).getUTCDate();
        anniversary = Date.UTC(eY - 1, sM, Math.min(sD, daysInPrevMonth));
      }

      if (years <= 0) {
        const totalDays = Math.max(0, Math.round((endDay - startDay) / 86400000));
        return `${totalDays} ${totalDays === 1 ? 'day' : 'days'}`;
      }

      const remainingDays = Math.max(0, Math.round((endDay - anniversary) / 86400000));
      const yearLabel = `${years} ${years === 1 ? 'year' : 'years'}`;
      if (remainingDays === 0) {
        return yearLabel;
      }
      const dayLabel = `${remainingDays} ${remainingDays === 1 ? 'day' : 'days'}`;
      return `${yearLabel} ${dayLabel}`;
    }
  }

  if (days === null || days === undefined || isNaN(days)) return 'Unavailable';
  const safeDays = Math.max(0, Math.floor(days));
  if (safeDays < 365) {
    return `${safeDays} ${safeDays === 1 ? 'day' : 'days'}`;
  }
  const years = Math.floor(safeDays / 365);
  const remainingDays = safeDays % 365;
  const yearLabel = `${years} ${years === 1 ? 'year' : 'years'}`;
  if (remainingDays === 0) {
    return yearLabel;
  }
  return `${yearLabel} ${remainingDays} ${remainingDays === 1 ? 'day' : 'days'}`;
}

export function formatDomainAge(
  ageDays: number | null,
  createdDate?: string | null,
  referenceDate?: string | null
): string {
  return formatDuration(ageDays, createdDate, referenceDate);
}
