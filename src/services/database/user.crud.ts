import { sql } from 'kysely'

import type { Database, UserProfile } from '../../types/index.ts'
import { getValueState } from '../statistics/get-value-state.ts'
import { getAverageLifeQuality, getUserLifeQuality } from './statistics.ts'

// Upserts the user, rewriting the name and username only when they actually
// changed so the hot path (every group message) does not dirty the database.
// An empty name never clears the stored one; an undefined username is unknown
// and leaves it alone, while null means the user has none.
async function upsertUser(
	database: Database,
	id: number,
	name: string | null,
	username?: string | null
) {
	const changes: { name?: string; username?: string | null } = {}
	if (name !== null) changes.name = name
	if (username !== undefined) changes.username = username
	const keys = Object.keys(changes)
	await database
		.insertInto('users')
		.values({ user_id: id, name, username: username ?? null })
		.onConflict(conflict =>
			keys.length
				? conflict
						.column('user_id')
						.doUpdateSet(changes)
						.where(
							sql<boolean>`${sql.join(
								keys.map(
									key =>
										sql`users.${sql.ref(key)} IS NOT excluded.${sql.ref(key)}`
								),
								sql` OR `
							)}`
						)
				: conflict.column('user_id').doNothing()
		)
		.execute()
}

export async function createUserIfNotExists(
	database: Database,
	id: number,
	name: string,
	initialGroupId: number,
	username?: string | null
) {
	await database.transaction().execute(async transaction => {
		await upsertUser(transaction, id, name || null, username)
		// Appends the membership unless the user is already in that group.
		await transaction
			.insertInto('user_groups')
			.columns(['user_id', 'group_id', 'group_index'])
			.expression(eb =>
				eb
					.selectFrom('user_groups')
					.select([
						eb.val(id).as('user_id'),
						eb.val(initialGroupId).as('group_id'),
						sql<number>`COALESCE(MAX(group_index), -1) + 1`.as('group_index')
					])
					.where('user_id', '=', id)
					.having(
						sql<number>`COUNT(CASE WHEN group_id = ${initialGroupId} THEN 1 END)`,
						'=',
						0
					)
			)
			.execute()
	})
}

export async function updateUserDayRate(
	database: Database,
	id: number,
	name: string,
	pollId: string,
	value: number,
	date: Date,
	username?: string | null
) {
	await database.transaction().execute(async transaction => {
		await upsertUser(transaction, id, name, username)

		const existingRate = await transaction
			.selectFrom('day_rates')
			.select('rate_index')
			.where('user_id', '=', id)
			.where('poll_id', '=', pollId)
			.orderBy('rate_index')
			.executeTakeFirst()

		if (existingRate) {
			await transaction
				.updateTable('day_rates')
				.set({ value, date: date.getTime() })
				.where('user_id', '=', id)
				.where('rate_index', '=', existingRate.rate_index)
				.execute()
			return
		}

		await transaction
			.insertInto('day_rates')
			.values({
				user_id: id,
				poll_id: pollId,
				value,
				date: date.getTime(),
				rate_index: sql<number>`(
					SELECT COALESCE(MAX(rate_index), -1) + 1
					FROM day_rates
					WHERE user_id = ${id}
				)`
			})
			.execute()
	})
}

export async function getUserProfile(
	database: Database,
	userId: number,
	localGroupId: number
) {
	const row = await database
		.selectFrom('users')
		.select('name')
		.where('user_id', '=', userId)
		.executeTakeFirst()
	if (!row) {
		return null
	}

	// Shrunk like the group's list, so a few votes do not read as extreme.
	const user: UserProfile = {
		name: row.name ?? undefined,
		lifeQuality: await getUserLifeQuality(database, userId, localGroupId)
	}
	const averageLifeQuality = await getAverageLifeQuality(database, localGroupId)
	const state = getValueState(user.lifeQuality, averageLifeQuality)

	return { user, averageLifeQuality, state }
}
