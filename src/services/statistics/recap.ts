import { APP_ENV } from '../../config.ts'
import { pollCalendar, yearStart } from '../../helpers/calendar.ts'
import type { Database } from '../../types/index.ts'
import { getLifeQualityBoards } from '../database/user.graph.ts'

export function wrappedYear(now = new Date()) {
	const today = pollCalendar(now)
	return today.month === 12 ? today.year : today.year - 1
}

function votes(database: Database, userId: number, since: Date, until: Date) {
	return database
		.selectFrom('day_rates')
		.where('user_id', '=', userId)
		.where('date', '>=', since.getTime())
		.where('date', '<', until.getTime())
		.where('value', 'in', [-2, -1, 0, 1, 2])
}

export async function getsBoardEntrance(database: Database, userId: number) {
	if (userId === APP_ENV.WRAPPED_BOARD_TEST_USER_ID) return true
	const boards = await getLifeQualityBoards(database, null)
	return boards.idiots.some(entry => entry.userId === userId)
}

export async function hasWrappedVotes(
	database: Database,
	userId: number,
	year: number
) {
	return Boolean(
		await votes(database, userId, yearStart(year), yearStart(year + 1))
			.select('user_id')
			.limit(1)
			.executeTakeFirst()
	)
}

export async function getUserRecap(
	database: Database,
	userId: number,
	year: number,
	now = new Date()
) {
	const today = pollCalendar(now)
	const inProgress = today.year === year
	const end = inProgress
		? today.endOf('day').plus({ milliseconds: 1 }).toJSDate()
		: yearStart(year + 1)
	const previousCutoff = inProgress ? today.minus({ years: 1 }).ordinal : 366
	const rows = await votes(database, userId, yearStart(year - 1), end)
		.select(['date', 'value'])
		.orderBy('date')
		.orderBy('rate_index')
		.$narrowType<{ date: number; value: number }>()
		.execute()
	const days: (number | null)[] = Array(
		inProgress ? today.ordinal : pollCalendar(yearStart(year)).daysInYear
	).fill(null)
	const previous = new Map<number, number>()
	for (const { date, value } of rows) {
		const day = pollCalendar(new Date(date))
		// In historical duplicate polls the latest rated entry owns the day.
		if (day.year === year) days[day.ordinal - 1] = value
		else if (day.ordinal <= previousCutoff) previous.set(day.ordinal, value)
	}
	let positive = 0
	for (const value of previous.values()) if (value > 0) positive++
	return { year, days, prior: previous.size ? [positive, previous.size] : null }
}
