import { pollCalendar, yearStart } from '../../helpers/calendar.ts'
import { SERVICE_ACCOUNT_IDS } from '../../helpers/telegram.ts'
import type { Database } from '../../types/index.ts'
import { shrunkAverage } from '../database/statistics.ts'
import { getIdiots } from '../database/user.graph.ts'

/** The viewer needs this many rated days: the same bar as a Wrapped type. */
export const MATE_MIN_DAYS = 14
/** Being someone else's mate needs at least a month of rated days… */
export const MATE_TARGET_MIN_DAYS = 30
/** …spread over at least this many months, so one burst of entries is not a year. */
const MATE_MIN_MONTHS = 3
/** Shared weeks at which moving together counts half. */
const TRUST_WEEKS = 10
/** Moving together needs at least this many shared weeks to count at all. */
const MIN_WEEKS = 4
// Telegram service accounts that post in groups on someone's behalf.
const SERVICE_ACCOUNTS = new Set<number>(SERVICE_ACCOUNT_IDS)

type Ratings = Map<number, number>

export type MoodMate = {
	userId: number
	name: string
	days: number
	average: number
	mix: number[]
	monthly: (number | null)[]
	shared: number
	same: number
	bothBad: number
	bothGood: number
	/** Your mate's mate is you. */
	mutual: boolean
}

const mixOf = (ratings: Ratings) => {
	const counts = [0, 0, 0, 0, 0]
	for (const value of ratings.values()) counts[value + 2]++
	return counts
}

/** Average rating per week of the year (days 1–7 are week 0), rated weeks only. */
export function weeklyMoods(ratings: Ratings) {
	const weeks = new Map<number, [number, number]>()
	for (const [ordinal, value] of ratings) {
		const week = Math.floor((ordinal - 1) / 7)
		const [sum, count] = weeks.get(week) ?? [0, 0]
		weeks.set(week, [sum + value, count + 1])
	}
	return new Map([...weeks].map(([week, [sum, count]]) => [week, sum / count]))
}

/**
 * How much two people felt the same at the same time, roughly −1 to 1: how
 * strongly their weekly moods rose and fell together (the correlation over the
 * weeks both rated, trusted more the more weeks they share), minus how far
 * apart their usual levels are (a quarter of the gap between their averages,
 * so always +2 against always −2 costs 1).
 */
export function mateScore(
	mine: Map<number, number>,
	theirs: Map<number, number>,
	myLevel: number,
	theirLevel: number
) {
	const weeks = [...mine.keys()].filter(week => theirs.has(week))
	let together = 0
	if (weeks.length >= MIN_WEEKS) {
		const a = weeks.map(week => mine.get(week) as number),
			b = weeks.map(week => theirs.get(week) as number)
		const meanA = a.reduce((x, y) => x + y, 0) / a.length,
			meanB = b.reduce((x, y) => x + y, 0) / b.length
		let cross = 0,
			spreadA = 0,
			spreadB = 0
		for (let i = 0; i < a.length; i++) {
			cross += (a[i] - meanA) * (b[i] - meanB)
			spreadA += (a[i] - meanA) ** 2
			spreadB += (b[i] - meanB) ** 2
		}
		if (spreadA && spreadB) together = cross / Math.sqrt(spreadA * spreadB)
	}
	const trust = weeks.length / (weeks.length + TRUST_WEEKS)
	return {
		score: together * trust - Math.abs(myLevel - theirLevel) / 4,
		together,
		weeks: weeks.length
	}
}

/**
 * The person who felt most like this user at the same times (see mateScore),
 * among people with a name who rated at least 30 days across 3 months and are
 * not idiots (see isIdiot), shown by @username when they have one. The viewer
 * needs 14 rated days; null when they have fewer or nobody qualifies.
 */
export async function getMoodMate(
	database: Database,
	userId: number,
	year: number,
	now = new Date()
): Promise<MoodMate | null> {
	const today = pollCalendar(now)
	const end =
		today.year === year
			? today.endOf('day').plus({ milliseconds: 1 }).toJSDate()
			: yearStart(year + 1)
	const rows = await database
		.selectFrom('day_rates')
		.select(['user_id', 'date', 'value'])
		.where('date', '>=', yearStart(year).getTime())
		.where('date', '<', end.getTime())
		.where('value', 'in', [-2, -1, 0, 1, 2])
		.orderBy('date')
		.orderBy('rate_index')
		.$narrowType<{ date: number; value: number }>()
		.execute()
	const people = new Map<number, Ratings>()
	for (const { user_id, date, value } of rows) {
		const ratings = people.get(user_id) ?? new Map<number, number>()
		// The latest rating of a calendar day owns it, as in the recap.
		ratings.set(pollCalendar(new Date(date)).ordinal, value)
		people.set(user_id, ratings)
	}
	const mine = people.get(userId)
	// Feeling the same at the same time needs enough of your own days to see.
	if (!mine || mine.size < MATE_MIN_DAYS) return null
	const first = pollCalendar(yearStart(year))
	const monthOf = (ordinal: number) => first.plus({ days: ordinal - 1 }).month

	// Idiots (see isIdiot) can still have a mate, but never be one.
	const idiots = new Set(
		(await getIdiots(database, null, now)).map(entry => entry.userId)
	)
	const regulars = [...people].filter(
		([id, ratings]) =>
			ratings.size >= MATE_TARGET_MIN_DAYS &&
			new Set([...ratings.keys()].map(monthOf)).size >= MATE_MIN_MONTHS &&
			!SERVICE_ACCOUNTS.has(id) &&
			!idiots.has(id)
	)
	if (!regulars.length) return null
	const ids = regulars.map(([id]) => id)
	const named = await database
		.selectFrom('users')
		.select(['user_id', 'name', 'username'])
		.where('user_id', 'in', ids)
		.execute()
	// People show as @username when they have one, else by first name.
	const names = new Map(
		named
			.filter(row => row.name?.trim() && row.name.trim() !== 'Channel')
			.map(row => [
				row.user_id,
				row.username ? `@${row.username}` : (row.name as string).trim()
			])
	)
	const eligible = regulars.filter(([id]) => names.has(id))

	// Usual levels are shrunk averages, as everywhere else: a few votes sit
	// near the group's mood until there are enough of them to say otherwise.
	let groupSum = 0
	for (const { value } of rows) groupSum += value
	const groupMean = rows.length ? groupSum / rows.length : 0
	const level = (ratings: Ratings) => {
		let sum = 0
		for (const value of ratings.values()) sum += value
		return shrunkAverage(sum, ratings.size, groupMean)
	}
	const weekly = new Map<number, Map<number, number>>()
	const weeksOf = (id: number) => {
		if (!weekly.has(id)) weekly.set(id, weeklyMoods(people.get(id) as Ratings))
		return weekly.get(id) as Map<number, number>
	}

	// Anyone's mate, worked out the same way for the viewer and for their mate.
	const pick = (who: number) => {
		const ratings = people.get(who) as Ratings
		const ownLevel = level(ratings)
		let found: ({ id: number } & ReturnType<typeof mateScore>) | null = null
		for (const [id, other] of eligible) {
			if (id === who) continue
			const match = mateScore(weeksOf(who), weeksOf(id), ownLevel, level(other))
			if (
				!found ||
				match.score > found.score ||
				(match.score === found.score && match.weeks > found.weeks)
			)
				found = { id, ...match }
		}
		return found
	}
	const best = pick(userId)
	if (!best) return null
	// Rare: they picked each other.
	const mutual = pick(best.id)?.id === userId

	const theirs = people.get(best.id) as Ratings
	let shared = 0,
		same = 0,
		bothBad = 0,
		bothGood = 0
	for (const [day, value] of mine) {
		const other = theirs.get(day)
		if (other === undefined) continue
		shared++
		if (other === value) same++
		if (other < 0 && value < 0) bothBad++
		if (other > 0 && value > 0) bothGood++
	}
	const months: number[][] = Array.from({ length: 12 }, () => [])
	let sum = 0
	for (const [ordinal, value] of theirs) {
		sum += value
		months[monthOf(ordinal) - 1].push(value)
	}
	const round = (x: number) => Math.round(x * 100) / 100
	return {
		userId: best.id,
		name: names.get(best.id) as string,
		days: theirs.size,
		average: round(sum / theirs.size),
		mix: mixOf(theirs),
		monthly: months.map(values =>
			values.length
				? round(values.reduce((a, b) => a + b, 0) / values.length)
				: null
		),
		shared,
		same,
		bothBad,
		bothGood,
		mutual
	}
}

/** Remembers the viewer's own photo link, so their mates can see it too. */
export async function rememberPhoto(
	database: Database,
	userId: number,
	photoUrl: string | null
) {
	if (!photoUrl) return
	await database
		.insertInto('wrapped_profiles')
		.values({ user_id: userId, photo_url: photoUrl })
		.onConflict(conflict =>
			conflict.column('user_id').doUpdateSet({ photo_url: photoUrl })
		)
		.execute()
}

export async function storedPhotoUrl(database: Database, userId: number) {
	const row = await database
		.selectFrom('wrapped_profiles')
		.select('photo_url')
		.where('user_id', '=', userId)
		.executeTakeFirst()
	return row?.photo_url ?? null
}
