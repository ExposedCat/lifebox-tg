import { APP_ENV } from '../../config.ts'
import { pollCalendar, yearStart } from '../../helpers/calendar.ts'
import type { Database } from '../../types/index.ts'
import { suppressOverriddenAnonymousRates } from '../database/anonymous.ts'
import { getLifeQualityBoards } from '../database/user.graph.ts'

export function wrappedYear(now = new Date()) {
	const today = pollCalendar(now)
	return today.month === 12 ? today.year : today.year - 1
}

function votes(database: Database, userId: number, since: Date, until: Date) {
	return database
		.selectFrom('day_rates')
		.where('day_rates.user_id', '=', userId)
		.where('day_rates.date', '>=', since.getTime())
		.where('day_rates.date', '<', until.getTime())
		.where('day_rates.value', 'in', [-2, -1, 0, 1, 2])
}

export async function getsBoardEntrance(database: Database, userId: number) {
	if (userId === APP_ENV.WRAPPED_BOARD_TEST_USER_ID) return true
	// Only the ten idiots the board actually shows get the entrance.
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

/** Year-over-year compares every year with votes from this one on. */
export const FIRST_HISTORY_YEAR = 2024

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
	const first = Math.min(FIRST_HISTORY_YEAR, year)
	const rows = await votes(database, userId, yearStart(first), end)
		.leftJoin('polls', 'polls.poll_id', 'day_rates.poll_id')
		.select([
			'day_rates.user_id',
			'day_rates.date',
			'day_rates.value',
			'polls.group_id'
		])
		.orderBy('day_rates.date')
		.orderBy('day_rates.rate_index')
		.$narrowType<{ date: number; value: number }>()
		.execute()
	const effective = suppressOverriddenAnonymousRates(rows)
	const days: (number | null)[] = Array(
		inProgress ? today.ordinal : pollCalendar(yearStart(year)).daysInYear
	).fill(null)
	// While the year is still running, earlier years count up to the same date.
	const cutoff = (past: number) =>
		inProgress ? today.set({ year: past }).ordinal : 366
	const previous = new Map<number, Map<number, number>>()
	for (const { date, value } of effective) {
		const day = pollCalendar(new Date(date))
		// In historical duplicate polls the latest rated entry owns the day.
		if (day.year === year) days[day.ordinal - 1] = value
		else if (day.ordinal <= cutoff(day.year)) {
			const ratings = previous.get(day.year) ?? new Map<number, number>()
			ratings.set(day.ordinal, value)
			previous.set(day.year, ratings)
		}
	}
	const history = [...previous]
		.sort(([a], [b]) => a - b)
		.map(([past, ratings]) => {
			let positive = 0
			for (const value of ratings.values()) if (value > 0) positive++
			return { year: past, positive, total: ratings.size }
		})
	return { year, days, history }
}
