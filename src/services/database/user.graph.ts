import { dayNumber } from '../../helpers/calendar.ts'
import { SERVICE_ACCOUNT_IDS } from '../../helpers/telegram.ts'

import { mean } from '../../helpers/math.ts'
import type { Database } from '../../types/index.ts'
import type { Dataset, Point } from '../charts.ts'
import {
	ensureAnonymousNames,
	suppressOverriddenAnonymousRates
} from './anonymous.ts'
import { shrunkAverage } from './statistics.ts'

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
	isAnonymous: boolean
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

type PersonaRates = {
	userId: number
	isAnonymous: boolean
	rates: { date: number; value: number }[]
	sum: number
	lastRate: number
	recentVotes: number
	recentTop: number
	recentBottom: number
}

function summarizePersona(
	userId: number,
	isAnonymous: boolean,
	rates: { date: number; value: number }[],
	since: number
): PersonaRates {
	let sum = 0
	let lastRate = Number.NEGATIVE_INFINITY
	let recentVotes = 0
	let recentTop = 0
	let recentBottom = 0
	for (const rate of rates) {
		sum += rate.value
		if (rate.date > lastRate) lastRate = rate.date
		if (rate.date >= since) {
			recentVotes++
			if (rate.value === 2) recentTop++
			else if (rate.value === -2) recentBottom++
		}
	}
	return {
		userId,
		isAnonymous,
		rates,
		sum,
		lastRate,
		recentVotes,
		recentTop,
		recentBottom
	}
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
	const activeCutoff = halfYearAgo.getTime()

	const [rawRates, memberRows] = await Promise.all([
		database
			.selectFrom('day_rates')
			.leftJoin('polls', 'polls.poll_id', 'day_rates.poll_id')
			.select([
				'day_rates.user_id',
				'day_rates.date',
				'day_rates.value',
				'polls.group_id'
			])
			.where('day_rates.value', 'is not', null)
			.where('day_rates.date', 'is not', null)
			.where('day_rates.user_id', 'not in', [...SERVICE_ACCOUNT_IDS])
			.orderBy('day_rates.date')
			.orderBy('day_rates.rate_index')
			.$narrowType<{ date: number; value: number }>()
			.execute(),
		groupId === null
			? Promise.resolve(null)
			: database
					.selectFrom('user_groups')
					.select('user_id')
					.where('group_id', '=', groupId)
					.execute()
	])

	const groupMembers = memberRows
		? new Set(memberRows.map(row => row.user_id))
		: null
	const effective = suppressOverriddenAnonymousRates(rawRates)

	const publicByUser = new Map<number, { date: number; value: number }[]>()
	const anonByUser = new Map<
		number,
		Map<number, { date: number; value: number }>
	>()
	for (const rate of effective) {
		if (rate.group_id === null) {
			if (groupMembers && !groupMembers.has(rate.user_id)) continue
			const list = publicByUser.get(rate.user_id)
			if (list) list.push({ date: rate.date, value: rate.value })
			else
				publicByUser.set(rate.user_id, [{ date: rate.date, value: rate.value }])
			continue
		}
		if (groupId !== null && rate.group_id !== groupId) continue
		const byDay =
			anonByUser.get(rate.user_id) ??
			new Map<number, { date: number; value: number }>()
		byDay.set(dayNumber(rate.date), { date: rate.date, value: rate.value })
		anonByUser.set(rate.user_id, byDay)
	}

	const personas: PersonaRates[] = []
	for (const [userId, rates] of publicByUser) {
		const summary = summarizePersona(userId, false, rates, since)
		if (
			summary.rates.length >= MIN_BOARD_VOTES &&
			summary.lastRate >= activeCutoff
		) {
			personas.push(summary)
		}
	}
	for (const [userId, byDay] of anonByUser) {
		const summary = summarizePersona(userId, true, [...byDay.values()], since)
		if (
			summary.rates.length >= MIN_BOARD_VOTES &&
			summary.lastRate >= activeCutoff
		) {
			personas.push(summary)
		}
	}
	if (personas.length === 0) return []

	const publicIds = personas
		.filter(persona => !persona.isAnonymous)
		.map(persona => persona.userId)
	const anonIds = personas
		.filter(persona => persona.isAnonymous)
		.map(persona => persona.userId)

	const [publicUsers, anonNames] = await Promise.all([
		publicIds.length
			? database
					.selectFrom('users')
					.select(['user_id', 'name'])
					.where('user_id', 'in', publicIds)
					.execute()
			: Promise.resolve([]),
		ensureAnonymousNames(database, anonIds)
	])
	const publicNames = new Map(
		publicUsers.map(user => [user.user_id, user.name])
	)

	// Rankings use shrunk averages: a handful of votes sits near everyone's
	// pooled mood instead of topping the happiest or saddest board.
	let pooledSum = 0,
		pooledCount = 0
	for (const persona of personas) {
		pooledSum += persona.sum
		pooledCount += persona.rates.length
	}
	const mood = pooledCount ? pooledSum / pooledCount : 0

	return personas.map(persona => {
		const rateCount = persona.rates.length
		const extremeShare = persona.recentVotes
			? Math.max(persona.recentTop, persona.recentBottom) / persona.recentVotes
			: 0
		const extreme = persona.recentTop >= persona.recentBottom ? 2 : -2
		const streak =
			extremeShare > IDIOT_SHARE && persona.recentVotes > IDIOT_MIN_STREAK
				? longestRun(
						persona.rates.filter(rate => rate.date >= since),
						extreme
					)
				: 0
		return {
			userId: persona.userId,
			isAnonymous: persona.isAnonymous,
			name: persona.isAnonymous
				? (anonNames.get(persona.userId) ?? null)
				: (publicNames.get(persona.userId) ?? null),
			average: shrunkAverage(persona.sum, rateCount, mood),
			rateCount,
			recentVotes: persona.recentVotes,
			extremeShare,
			streak
		}
	})
}

const byPersona = (a: BoardUser, b: BoardUser) =>
	a.userId - b.userId || Number(a.isAnonymous) - Number(b.isAnonymous)

const sortIdiots = (users: BoardUser[]) =>
	users
		.filter(isIdiot)
		.toSorted(
			(a, b) =>
				b.extremeShare - a.extremeShare ||
				b.recentVotes - a.recentVotes ||
				byPersona(a, b)
		)

/** Every idiot (see isIdiot), most one-sided first; the board shows the top 10. */
export async function getIdiots(
	database: Database,
	groupId: number | null,
	now = new Date()
) {
	return sortIdiots(await boardUsers(database, groupId, now))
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
			.toSorted((a, b) => b.average - a.average || byPersona(a, b))
			.slice(0, BOARD_SIZE),
		saddest: rankedUsers
			.toSorted((a, b) => a.average - b.average || byPersona(a, b))
			.slice(0, BOARD_SIZE),
		idiots: sortIdiots(users).slice(0, BOARD_SIZE)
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

	const [users, rawUserRates, publicVoters, rawAllRates] = await Promise.all([
		userIds.length
			? database
					.selectFrom('users')
					.select(['user_id', 'name'])
					.where('user_id', 'in', userIds)
					.execute()
			: Promise.resolve([]),
		userIds.length
			? database
					.selectFrom('day_rates')
					.leftJoin('polls', 'polls.poll_id', 'day_rates.poll_id')
					.select([
						'day_rates.user_id',
						'day_rates.date',
						'day_rates.value',
						'polls.group_id'
					])
					.where('day_rates.user_id', 'in', userIds)
					.where('day_rates.date', '>=', since)
					.where('day_rates.value', 'is not', null)
					.orderBy('day_rates.date')
					.orderBy('day_rates.rate_index')
					.$narrowType<{ date: number; value: number }>()
					.execute()
			: Promise.resolve([]),
		userIds.length
			? database
					.selectFrom('day_rates')
					.leftJoin('polls', 'polls.poll_id', 'day_rates.poll_id')
					.select('day_rates.user_id')
					.distinct()
					.where('day_rates.user_id', 'in', userIds)
					.where('day_rates.value', 'is not', null)
					.where('polls.group_id', 'is', null)
					.execute()
			: Promise.resolve([]),
		database
			.selectFrom('day_rates')
			.leftJoin('polls', 'polls.poll_id', 'day_rates.poll_id')
			.select([
				'day_rates.user_id',
				'day_rates.date',
				'day_rates.value',
				'polls.group_id'
			])
			.where('day_rates.date', '>=', since)
			.where('day_rates.value', 'is not', null)
			.where('day_rates.user_id', 'not in', [...SERVICE_ACCOUNT_IDS])
			.orderBy('day_rates.date')
			.orderBy('day_rates.rate_index')
			.$narrowType<{ date: number; value: number }>()
			.execute()
	])

	const effectiveUserRates = suppressOverriddenAnonymousRates(rawUserRates)
	const ratesByUserDay = new Map<number, Map<number, Point>>()
	for (const rate of effectiveUserRates) {
		const byDay = ratesByUserDay.get(rate.user_id) ?? new Map<number, Point>()
		byDay.set(dayNumber(rate.date), {
			date: new Date(rate.date),
			value: rate.value
		})
		ratesByUserDay.set(rate.user_id, byDay)
	}

	const effectiveAllRates = suppressOverriddenAnonymousRates(rawAllRates)
	const perUserDay = new Map<
		string,
		{ day: number; date: number; value: number }
	>()
	for (const rate of effectiveAllRates) {
		const day = dayNumber(rate.date)
		perUserDay.set(`${rate.user_id}:${day}`, {
			day,
			date: rate.date,
			value: rate.value
		})
	}
	const dailyTotals = new Map<
		number,
		{ date: number; sum: number; count: number }
	>()
	for (const entry of perUserDay.values()) {
		const bucket = dailyTotals.get(entry.day)
		if (bucket) {
			bucket.sum += entry.value
			bucket.count += 1
		} else {
			dailyTotals.set(entry.day, {
				date: entry.date,
				sum: entry.value,
				count: 1
			})
		}
	}
	const average: Point[] = [...dailyTotals]
		.sort(([a], [b]) => a - b)
		.map(([, bucket]) => ({
			date: new Date(bucket.date),
			value: bucket.sum / bucket.count
		}))
	if (average.length === 1) {
		average.push(average[0])
	}

	const publicVoterSet = new Set(publicVoters.map(row => row.user_id))
	const anonOnlyIds = users
		.filter(
			user =>
				!publicVoterSet.has(user.user_id) &&
				(ratesByUserDay.get(user.user_id)?.size ?? 0) > 0
		)
		.map(user => user.user_id)
	const anonNames = await ensureAnonymousNames(database, anonOnlyIds)

	const step = SMOOTHING_STEP[mode]
	const userDatasets: Dataset[] = users.map(user => ({
		userId: user.user_id,
		label: anonNames.get(user.user_id) ?? user.name ?? `User#${user.user_id}`,
		points: smooth(
			[...(ratesByUserDay.get(user.user_id)?.values() ?? [])],
			step
		)
	}))
	const averagePoints = smooth(average, step)

	return { userDatasets, averagePoints }
}
