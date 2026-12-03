import { sql } from 'kysely'
import { APP_ENV } from '../../config.ts'
import { pollCalendar } from '../../helpers/calendar.ts'

import { mean } from '../../helpers/math.ts'
import type { Database } from '../../types/index.ts'
import type { Dataset, Point } from '../charts.ts'
import {
	averageLifeQuality,
	getUserAverages,
	shrunkAverage
} from './statistics.ts'

const BOARD_SIZE = 10
const MIN_BOARD_VOTES = 10
// Idiots: over 90% of their votes in the last 12 months are the same extreme
// (+2 or −2), and they gave it more than 20 days in a row. A row survives one
// skipped day but not two, and any other rating ends it. Their votes say
// nothing, so they are kept off the happiest and saddest boards and can never
// be anyone's Mood Mate.
const IDIOT_MIN_STREAK = 20
const IDIOT_SHARE = 0.9
const IDIOT_WINDOW_MONTHS = 12

export type BoardUser = {
	userId: number
	name: string | null
	average: number
	rateCount: number
	/** Votes in the idiot window, and the share of them on one extreme. */
	recentVotes: number
	extremeShare: number
	/** Longest run of that extreme in the window (only worked out above 90%). */
	streak: number
}

export type LifeQualityBoards = {
	happiest: BoardUser[]
	saddest: BoardUser[]
	idiots: BoardUser[]
}

export const isIdiot = (user: BoardUser) =>
	user.extremeShare > IDIOT_SHARE && user.streak > IDIOT_MIN_STREAK

const dayNumber = (date: number) => {
	const day = pollCalendar(new Date(date))
	return Math.round(
		Date.UTC(day.year, day.month - 1, day.day) / (24 * 60 * 60 * 1000)
	)
}

/**
 * The longest run of `extreme`, one rating per calendar day (the latest owns
 * it). One skipped day keeps the run going; two end it, as does any other
 * rating: 2 0 0 0 2 2 2 is a run of 3.
 */
export function longestRun(
	rates: { date: number; value: number }[],
	extreme: number
) {
	const days = new Map<number, number>()
	for (const { date, value } of rates.toSorted((a, b) => a.date - b.date))
		days.set(dayNumber(date), value)
	let run = 0,
		best = 0,
		previous = Number.NEGATIVE_INFINITY
	for (const [day, value] of [...days].sort((a, b) => a[0] - b[0])) {
		if (value !== extreme) run = 0
		else run = day - previous <= 2 ? run + 1 : 1
		previous = day
		best = Math.max(best, run)
	}
	return best
}

async function boardUsers(
	database: Database,
	groupId: number | null,
	now: Date
): Promise<BoardUser[]> {
	const halfYearAgo = new Date(now)
	halfYearAgo.setMonth(halfYearAgo.getMonth() - 6)
	const windowStart = new Date(now)
	windowStart.setMonth(windowStart.getMonth() - IDIOT_WINDOW_MONTHS)
	const since = windowStart.getTime()
	// Aggregating per user before joining lets SQLite walk day_rates in
	// primary-key order instead of sorting every rate for the GROUP BY.
	let stats = database
		.selectFrom('day_rates')
		.select(eb => [
			'user_id',
			eb.fn.avg<number>('value').as('average'),
			eb.fn.count<number>('value').as('rate_count'),
			eb.fn.max<number>('date').as('last_rate'),
			sql<number>`SUM(date >= ${since})`.as('recent'),
			sql<number>`SUM(date >= ${since} AND value = 2)`.as('recent_top'),
			sql<number>`SUM(date >= ${since} AND value = -2)`.as('recent_bottom')
		])
		.where('value', 'is not', null)
		.groupBy('user_id')
	if (groupId !== null) {
		stats = stats.where('user_id', 'in', eb =>
			eb
				.selectFrom('user_groups')
				.select('user_id')
				.where('group_id', '=', groupId)
		)
	}
	const rows = await database
		.selectFrom(stats.as('stats'))
		.innerJoin('users', 'users.user_id', 'stats.user_id')
		.select([
			'users.user_id',
			'users.name',
			'stats.average',
			'stats.rate_count',
			'stats.recent',
			'stats.recent_top',
			'stats.recent_bottom'
		])
		.where('stats.rate_count', '>=', MIN_BOARD_VOTES)
		.where('stats.last_rate', '>=', halfYearAgo.getTime())
		.execute()

	// Rankings use shrunk averages: a handful of votes sits near everyone's
	// pooled mood instead of topping the happiest or saddest board.
	let pooledSum = 0,
		pooledCount = 0
	for (const row of rows) {
		pooledSum += Number(row.average) * Number(row.rate_count)
		pooledCount += Number(row.rate_count)
	}
	const mood = pooledCount ? pooledSum / pooledCount : 0
	const users = rows.map(row => {
		const recentVotes = Number(row.recent ?? 0)
		const top = Number(row.recent_top ?? 0),
			bottom = Number(row.recent_bottom ?? 0)
		return {
			userId: row.user_id,
			name: row.name,
			average: shrunkAverage(
				Number(row.average) * Number(row.rate_count),
				Number(row.rate_count),
				mood
			),
			rateCount: Number(row.rate_count),
			recentVotes,
			extremeShare: recentVotes ? Math.max(top, bottom) / recentVotes : 0,
			extreme: top >= bottom ? 2 : -2,
			streak: 0
		}
	})
	// Runs only matter for the few who are over 90% on one side.
	const suspects = users.filter(
		user =>
			user.extremeShare > IDIOT_SHARE && user.recentVotes > IDIOT_MIN_STREAK
	)
	if (suspects.length) {
		const rates = await database
			.selectFrom('day_rates')
			.select(['user_id', 'date', 'value'])
			.where(
				'user_id',
				'in',
				suspects.map(user => user.userId)
			)
			.where('date', '>=', since)
			.where('value', 'is not', null)
			.orderBy('date')
			.orderBy('rate_index')
			.$narrowType<{ date: number; value: number }>()
			.execute()
		for (const user of suspects)
			user.streak = longestRun(
				rates.filter(rate => rate.user_id === user.userId),
				user.extreme
			)
	}
	return users.map(({ extreme: _, ...user }) => user)
}

const byUserId = (a: BoardUser, b: BoardUser) => a.userId - b.userId

/** Every idiot (see isIdiot), most one-sided first; the board shows the top 10. */
export async function getIdiots(
	database: Database,
	groupId: number | null,
	now = new Date()
) {
	return (await boardUsers(database, groupId, now))
		.filter(isIdiot)
		.toSorted(
			(a, b) =>
				b.extremeShare - a.extremeShare ||
				b.recentVotes - a.recentVotes ||
				byUserId(a, b)
		)
}

export async function getLifeQualityBoards(
	database: Database,
	groupId: number | null,
	now = new Date()
): Promise<LifeQualityBoards> {
	const users = await boardUsers(database, groupId, now)
	const rankedUsers = users.filter(user => !isIdiot(user))
	return {
		happiest: rankedUsers
			.toSorted((a, b) => b.average - a.average || byUserId(a, b))
			.slice(0, BOARD_SIZE),
		saddest: rankedUsers
			.toSorted((a, b) => a.average - b.average || byUserId(a, b))
			.slice(0, BOARD_SIZE),
		idiots: (await getIdiots(database, groupId, now)).slice(0, BOARD_SIZE)
	}
}

export type GraphMode = 'week' | 'month' | 'halfYear' | 'year' | 'all'

function graphStart(mode: GraphMode) {
	const date = new Date()
	switch (mode) {
		case 'week':
			date.setDate(date.getDate() - 7)
			break
		case 'month':
			date.setMonth(date.getMonth() - 1)
			break
		case 'halfYear':
			date.setMonth(date.getMonth() - 6)
			break
		case 'year':
			date.setFullYear(date.getFullYear() - 1)
			break
		case 'all':
			date.setFullYear(2004)
			break
	}
	return date
}

/** How many previous points each smoothed point averages over. */
const SMOOTHING_STEP: Record<GraphMode, number> = {
	week: 2,
	month: 4,
	halfYear: 7,
	year: 14,
	all: 14
}

function smooth(data: Point[], step: number): Point[] {
	return data.map((point, i) => ({
		date: point.date,
		value: mean(data.slice(Math.max(0, i - step), i + 1).map(it => it.value))
	}))
}

export async function fetchUserRatesGraph(args: {
	database: Database
	userIds: number[]
	mode: GraphMode
}) {
	const { database, userIds, mode } = args
	const since = graphStart(mode).getTime()

	const [users, userRates, averages] = await Promise.all([
		database
			.selectFrom('users')
			.select(['user_id', 'name'])
			.where('user_id', 'in', userIds)
			.execute(),
		database
			.selectFrom('day_rates')
			.select(['user_id', 'date', 'value'])
			.where('user_id', 'in', userIds)
			.where('date', '>=', since)
			.where('value', 'is not', null)
			.orderBy('date')
			.orderBy('rate_index')
			.$narrowType<{ date: number; value: number }>()
			.execute(),
		// Everyone's mean per poll date, aggregated in SQLite.
		database
			.selectFrom('day_rates')
			.select(eb => ['date', eb.fn.avg<number>('value').as('value')])
			.where('date', '>=', since)
			.where('value', 'is not', null)
			.groupBy('date')
			.orderBy('date')
			.$narrowType<{ date: number }>()
			.execute()
	])

	const ratesByUser = new Map<number, Point[]>()
	for (const rate of userRates) {
		const point = { date: new Date(rate.date), value: rate.value }
		const rates = ratesByUser.get(rate.user_id)
		if (rates) rates.push(point)
		else ratesByUser.set(rate.user_id, [point])
	}

	const average: Point[] = averages.map(row => ({
		date: new Date(row.date),
		value: row.value
	}))
	if (average.length === 1) {
		average.push(average[0])
	}

	const step = SMOOTHING_STEP[mode]
	const userDatasets: Dataset[] = users.map(user => ({
		userId: user.user_id,
		label: user.name ?? `User#${user.user_id}`,
		points: smooth(ratesByUser.get(user.user_id) ?? [], step)
	}))
	const averagePoints = smooth(average, step)

	return { userDatasets, averagePoints }
}

export async function getTopLifeUsers(
	database: Database,
	groupId: number,
	now = new Date()
) {
	const [users, idiots] = await Promise.all([
		getUserAverages(database, groupId),
		getIdiots(database, null, now)
	])
	if (users.length === 0) {
		return { list: [], average: 0 }
	}
	// Idiots (see isIdiot) are left out of the ranking, as on /board.
	const skip = new Set(idiots.map(user => user.userId))
	return {
		list: users
			.filter(user => !skip.has(user.userId))
			.toSorted((a, b) => b.lifeQuality - a.lifeQuality)
			.slice(0, APP_ENV.RATING_LIMIT)
			.map(user => ({
				name: user.name ?? undefined,
				lifeQuality: user.lifeQuality
			})),
		average: averageLifeQuality(users)
	}
}
