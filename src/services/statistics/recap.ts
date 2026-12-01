import { pollCalendar, yearStart } from '../../helpers/calendar.ts'
import type { Database } from '../../types/index.ts'

export const WRAPPED_YEAR = 2025

function votes(database: Database, userId: number, since: Date, until: Date) {
	return database
		.selectFrom('day_rates')
		.where('user_id', '=', userId)
		.where('date', '>=', since.getTime())
		.where('date', '<', until.getTime())
		.where('value', 'in', [-2, -1, 0, 1, 2])
}

export async function hasWrappedVotes(database: Database, userId: number) {
	return Boolean(
		await votes(
			database,
			userId,
			yearStart(WRAPPED_YEAR),
			yearStart(WRAPPED_YEAR + 1)
		)
			.select('user_id')
			.limit(1)
			.executeTakeFirst()
	)
}

export async function getUserRecap(
	database: Database,
	userId: number,
	year: number
) {
	const rows = await votes(
		database,
		userId,
		yearStart(year - 1),
		yearStart(year + 1)
	)
		.select(['date', 'value'])
		.orderBy('date')
		.orderBy('rate_index')
		.$narrowType<{ date: number; value: number }>()
		.execute()
	const days: (number | null)[] = Array(
		pollCalendar(yearStart(year)).daysInYear
	).fill(null)
	const previous = new Map<number, number>()
	for (const { date, value } of rows) {
		const day = pollCalendar(new Date(date))
		// In historical duplicate polls the latest rated entry owns the day.
		if (day.year === year) days[day.ordinal - 1] = value
		else previous.set(day.ordinal, value)
	}
	let positive = 0
	for (const value of previous.values()) if (value > 0) positive++
	return { year, days, prior: previous.size ? [positive, previous.size] : null }
}
