import { mean } from '../../helpers/math.ts'
import type { Database } from '../../types/index.ts'

/**
 * How many votes of the group's usual mood every personal average starts
 * with. Three +2 votes come out near the group's mood, not at +2; a regular
 * with hundreds of votes barely moves.
 */
export const PRIOR_VOTES = 30

/** A person's average, pulled towards the group's by PRIOR_VOTES votes. */
export const shrunkAverage = (sum: number, count: number, groupMean: number) =>
	(sum + PRIOR_VOTES * groupMean) / (count + PRIOR_VOTES)

export type UserAverage = {
	userId: number
	name: string | null
	/** The user's shrunk average (see PRIOR_VOTES), to one decimal. */
	lifeQuality: number
}

type UserTotal = {
	user_id: number
	name: string | null
	sum: number
	count: number
}

async function userTotals(
	database: Database,
	groupId: number | null
): Promise<UserTotal[]> {
	let totals = database
		.selectFrom('day_rates')
		.select(eb => [
			'user_id',
			eb.fn.sum<number>('value').as('sum'),
			eb.fn.count<number>('value').as('count')
		])
		.where('value', 'is not', null)
		.groupBy('user_id')
	if (groupId !== null) {
		totals = totals.where('user_id', 'in', eb =>
			eb
				.selectFrom('user_groups')
				.select('user_id')
				.where('group_id', '=', groupId)
		)
	}
	const rows = await database
		.selectFrom(totals.as('totals'))
		.innerJoin('users', 'users.user_id', 'totals.user_id')
		.select(['users.user_id', 'users.name', 'totals.sum', 'totals.count'])
		.orderBy('users.user_id')
		.execute()
	return rows.map(row => ({
		user_id: row.user_id,
		name: row.name,
		sum: Number(row.sum),
		count: Number(row.count)
	}))
}

/** Everyone's votes pooled: the mood a person with no votes is assumed to have. */
function groupMean(totals: { sum: number; count: number }[]) {
	let sum = 0,
		count = 0
	for (const total of totals) {
		sum += total.sum
		count += total.count
	}
	return count ? sum / count : 0
}

// Rounded to tenths; + 0 turns −0 into 0.
const tenth = (value: number) => Math.round(value * 10) / 10 + 0

/** Each person's shrunk average (see PRIOR_VOTES), to one decimal. */
export async function getUserAverages(
	database: Database,
	groupId: number | null
): Promise<UserAverage[]> {
	const totals = await userTotals(database, groupId)
	const mood = groupMean(totals)
	return totals.map(total => ({
		userId: total.user_id,
		name: total.name,
		lifeQuality: tenth(shrunkAverage(total.sum, total.count, mood))
	}))
}

/** Mean of the per-user life qualities; 0 when nobody has rated yet. */
export function averageLifeQuality(users: UserAverage[]) {
	if (users.length === 0) return 0
	return (
		Math.round(mean(users.map(user => Math.round(user.lifeQuality * 10)))) / 10
	)
}

export async function getAverageLifeQuality(
	database: Database,
	groupId: number | null
) {
	return averageLifeQuality(await getUserAverages(database, groupId))
}

/** One person's shrunk average against their group's pooled mood. */
export async function getUserLifeQuality(
	database: Database,
	userId: number,
	groupId: number | null
) {
	const [own, group] = await Promise.all([
		database
			.selectFrom('day_rates')
			.select(eb => [
				eb.fn.sum<number>('value').as('sum'),
				eb.fn.count<number>('value').as('count')
			])
			.where('user_id', '=', userId)
			.where('value', 'is not', null)
			.executeTakeFirst(),
		userTotals(database, groupId)
	])
	return tenth(
		shrunkAverage(
			Number(own?.sum ?? 0),
			Number(own?.count ?? 0),
			groupMean(group)
		)
	)
}
