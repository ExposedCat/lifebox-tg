import { DateTime } from 'luxon'

export const POLL_TIME_ZONE = 'Europe/Prague'

export function pollCalendar(date: Date) {
	return DateTime.fromJSDate(date, { zone: POLL_TIME_ZONE })
}

export function dayNumber(date: number) {
	const day = pollCalendar(new Date(date))
	return Math.round(
		Date.UTC(day.year, day.month - 1, day.day) / (24 * 60 * 60 * 1000)
	)
}

export function yearStart(year: number) {
	return DateTime.fromObject(
		{ year, month: 1, day: 1 },
		{ zone: POLL_TIME_ZONE }
	).toJSDate()
}
