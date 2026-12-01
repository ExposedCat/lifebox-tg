import { DateTime } from 'luxon'

export const POLL_TIME_ZONE = 'Europe/Prague'

export function pollCalendar(date: Date) {
	return DateTime.fromJSDate(date, { zone: POLL_TIME_ZONE })
}

export function yearStart(year: number) {
	return DateTime.fromObject(
		{ year, month: 1, day: 1 },
		{ zone: POLL_TIME_ZONE }
	).toJSDate()
}
