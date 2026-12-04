import type { SchoolEvent } from '../content/types.ts';

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
});
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function dateParts(instant: string | number) {
  const parts = dateFormat.formatToParts(new Date(instant));
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

function dateKey(instant: string | number) {
  const { year, month, day } = dateParts(instant);
  return `${year}-${month}-${day}`;
}

export function eventDate(iso: string) {
  const { month, day } = dateParts(iso);
  return `${Number(month)}/${Number(day)}`;
}

export function eventClock(iso: string) {
  return timeFormat.format(new Date(iso));
}

export function eventTiming(event: SchoolEvent) {
  const startDate = dateKey(event.startsAt);
  const end = event.endsAt && Number.isFinite(Date.parse(event.endsAt)) ? event.endsAt : null;
  const endDate = end && dateKey(end);
  const sameDay = endDate === startDate;
  if (event.allDay) return `${startDate}${endDate && !sameDay ? ` ~ ${endDate}` : ''} · 종일 (한국시간)`;
  const start = `${startDate} ${eventClock(event.startsAt)} 시작`;
  const finish = end ? `${sameDay ? '' : `${endDate} `}${eventClock(end)} 종료` : '종료 미정';
  return `${start} · ${finish} (한국시간)`;
}

export function eventStatus(event: SchoolEvent, now: number) {
  if (event.pinned) return null;
  const start = Date.parse(event.startsAt);
  const end = event.endsAt ? Date.parse(event.endsAt) : NaN;
  if (event.allDay) {
    const today = dateKey(now);
    if (today < dateKey(event.startsAt)) return '시작 전';
    if (Number.isFinite(end)) return today > dateKey(end) ? '종료' : '진행 중';
    return today === dateKey(event.startsAt) ? '오늘 일정' : '시작일 경과';
  }
  if (now < start) return '시작 전';
  if (!Number.isFinite(end)) return '시작 시각 경과';
  return now < end ? '진행 중' : '종료';
}
