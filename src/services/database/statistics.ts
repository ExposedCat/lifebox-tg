import { sql } from 'kysely'

import { mean } from '../../helpers/math.ts'
import type { Database } from '../../types/index.ts'

export type UserAverage = {
	userId: number
	name: string | null
	/** Mean of the user's recorded votes, to one decimal. */
	lifeQuality: number
}

function userAverages(database: Database, groupId: number | null) {
	// Round to tenths as integers for the group mean. floor(x + 0.5)
	// preserves Math.round's tie direction, including for negative ratings.
	let averages = database
		.selectFrom('day_rates')
		.select([
			'user_id',
			sql<number>`CAST(FLOOR(AVG(value) * 10 + 0.5) AS INTEGER)`.as('tenths')
		])
		.where('value', 'is not', null)
		.groupBy('user_id')
	if (groupId !== null) {
		averages = averages.where('user_id', 'in', eb =>
			eb
				.selectFrom('user_groups')
				.select('user_id')
				.where('group_id', '=', groupId)
		)
	}
	return averages.as('averages')
}

export async function getUserAverages(
	database: Database,
	groupId: number | null
): Promise<UserAverage[]> {
	const rows = await database
		.selectFrom(userAverages(database, groupId))
		.innerJoin('users', 'users.user_id', 'averages.user_id')
		.select(['users.user_id', 'users.name', 'averages.tenths'])
		.orderBy('users.user_id')
		.execute()
	return rows.map(row => ({
		userId: row.user_id,
		name: row.name,
		lifeQuality: row.tenths / 10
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
	const row = await database
		.selectFrom(userAverages(database, groupId))
		.select(eb => eb.fn.avg<number | null>('tenths').as('meanTenths'))
		.executeTakeFirstOrThrow()
	return Math.round(row.meanTenths ?? 0) / 10
}
