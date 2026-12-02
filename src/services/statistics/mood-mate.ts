import { pollCalendar, yearStart } from '../../helpers/calendar.ts'
import type { Database } from '../../types/index.ts'

/** A mate must have rated this many days, the same bar as a Wrapped type. */
export const MATE_MIN_DAYS = 14
/** Days in common at which closeness counts fully; fewer pull it to neutral. */
const TRUST_DAYS = 30
const NEUTRAL = 0.75
// Telegram service accounts that post in groups on someone's behalf.
const SERVICE_ACCOUNTS = new Set([136817688, 777000, 1087968824])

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
}

const mixOf = (ratings: Ratings) => {
	const counts = [0, 0, 0, 0, 0]
	for (const value of ratings.values()) counts[value + 2]++
	return counts
}
const shares = (counts: number[]) => {
	const total = counts.reduce((a, b) => a + b, 0) || 1
	return counts.map(n => n / total)
}

/**
 * How alike two years are, from 0 to 1. Six tenths is closeness on the days
 * both people rated (1 − the gap ÷ 4, averaged), pulled towards a neutral 0.75
 * while they share fewer than 30 days; four tenths is how alike their rating
 * mixes are, whatever the days.
 */
export function mateScore(mine: Ratings, theirs: Ratings) {
	let shared = 0,
		gap = 0
	for (const [day, value] of mine) {
		const other = theirs.get(day)
		if (other === undefined) continue
		shared++
		gap += Math.abs(value - other)
	}
	const closeness = shared ? 1 - gap / shared / 4 : NEUTRAL
	const sync =
		(shared * closeness + TRUST_DAYS * NEUTRAL) / (shared + TRUST_DAYS)
	const a = shares(mixOf(mine)),
		b = shares(mixOf(theirs))
	const profile = 1 - a.reduce((sum, x, i) => sum + Math.abs(x - b[i]), 0) / 2
	return { score: 0.6 * sync + 0.4 * profile, shared }
}

/**
 * The person whose year looked most like this user's, among people with a
 * name who rated at least 14 days. Anyone with a
 * rating gets a mate; null only when nobody qualifies.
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
	if (!mine?.size) return null

	const regulars = [...people].filter(
		([id, ratings]) =>
			id !== userId &&
			ratings.size >= MATE_MIN_DAYS &&
			!SERVICE_ACCOUNTS.has(id)
	)
	if (!regulars.length) return null
	const ids = regulars.map(([id]) => id)
	const named = await database
		.selectFrom('users')
		.select(['user_id', 'name'])
		.where('user_id', 'in', ids)
		.execute()
	const names = new Map(
		named
			.filter(row => row.name?.trim() && row.name.trim() !== 'Channel')
			.map(row => [row.user_id, (row.name as string).trim()])
	)

	let best: { id: number; score: number; shared: number } | null = null
	for (const [id, ratings] of regulars) {
		if (!names.has(id)) continue
		const { score, shared } = mateScore(mine, ratings)
		if (
			!best ||
			score > best.score ||
			(score === best.score && shared > best.shared)
		)
			best = { id, score, shared }
	}
	if (!best) return null

	const theirs = people.get(best.id) as Ratings
	let same = 0,
		bothBad = 0,
		bothGood = 0
	for (const [day, value] of mine) {
		const other = theirs.get(day)
		if (other === undefined) continue
		if (other === value) same++
		if (other < 0 && value < 0) bothBad++
		if (other > 0 && value > 0) bothGood++
	}
	const months: number[][] = Array.from({ length: 12 }, () => [])
	let sum = 0
	for (const [ordinal, value] of theirs) {
		sum += value
		months[
			pollCalendar(yearStart(year)).plus({ days: ordinal - 1 }).month - 1
		].push(value)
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
		shared: best.shared,
		same,
		bothBad,
		bothGood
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
