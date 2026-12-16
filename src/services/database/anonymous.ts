import { randomInt } from 'node:crypto'

import { dayNumber } from '../../helpers/calendar.ts'
import type { Database } from '../../types/index.ts'

const ADJECTIVES = [
	'Amber',
	'Arctic',
	'Ashen',
	'Autumn',
	'Azure',
	'Birch',
	'Bright',
	'Brisk',
	'Calm',
	'Cedar',
	'Cinder',
	'Clear',
	'Cloud',
	'Cobalt',
	'Copper',
	'Coral',
	'Crisp',
	'Dawn',
	'Drift',
	'Dusk',
	'Echo',
	'Ember',
	'Faint',
	'Fern',
	'Flint',
	'Frost',
	'Gentle',
	'Gilded',
	'Glade',
	'Golden',
	'Granite',
	'Harbor',
	'Hazel',
	'Hollow',
	'Hushed',
	'Indigo',
	'Ivory',
	'Jade',
	'Kind',
	'Linen',
	'Lunar',
	'Maple',
	'Meadow',
	'Misty',
	'Mossy',
	'Nordic',
	'Ochre',
	'Opal',
	'Pale',
	'Pebble',
	'Pine',
	'Plum',
	'Quiet',
	'River',
	'Rustic',
	'Sable',
	'Sage',
	'Silent',
	'Silver',
	'Slate',
	'Snowy',
	'Solar',
	'Velvet',
	'Winter'
] as const

const NOUNS = [
	'Albatross',
	'Badger',
	'Beaver',
	'Bison',
	'Bobcat',
	'Caribou',
	'Condor',
	'Cougar',
	'Crane',
	'Crow',
	'Deer',
	'Dolphin',
	'Dove',
	'Eagle',
	'Elk',
	'Ermine',
	'Falcon',
	'Ferret',
	'Finch',
	'Fox',
	'Gazelle',
	'Gecko',
	'Goose',
	'Grouse',
	'Hare',
	'Hawk',
	'Heron',
	'Ibex',
	'Jay',
	'Kestrel',
	'Koala',
	'Lark',
	'Lemur',
	'Loon',
	'Lynx',
	'Magpie',
	'Marmot',
	'Marten',
	'Mink',
	'Moose',
	'Narwhal',
	'Newt',
	'Ocelot',
	'Oriole',
	'Osprey',
	'Otter',
	'Owl',
	'Panda',
	'Pelican',
	'Penguin',
	'Plover',
	'Puffin',
	'Quail',
	'Raven',
	'Robin',
	'Seal',
	'Sparrow',
	'Stag',
	'Stoat',
	'Swallow',
	'Swan',
	'Swift',
	'Wolf',
	'Wren'
] as const

function randomAnonymousName(suffixMax = 0): string {
	const adjective = ADJECTIVES[randomInt(ADJECTIVES.length)]
	const noun = NOUNS[randomInt(NOUNS.length)]
	return suffixMax > 0
		? `${adjective} ${noun} ${randomInt(10, suffixMax)}`
		: `${adjective} ${noun}`
}

function isUniqueConstraintError(error: unknown): boolean {
	if (!(error instanceof Error)) return false
	const code = (error as { code?: unknown }).code
	return (
		code === 'SQLITE_CONSTRAINT_UNIQUE' ||
		code === 'SQLITE_CONSTRAINT_PRIMARYKEY' ||
		error.message.includes('UNIQUE constraint failed')
	)
}

export async function ensureAnonymousNames(
	database: Database,
	userIds: number[]
): Promise<Map<number, string>> {
	const uniqueIds = [...new Set(userIds)]
	if (uniqueIds.length === 0) return new Map()

	const existing = await database
		.selectFrom('anonymous_profiles')
		.select(['user_id', 'name'])
		.where('user_id', 'in', uniqueIds)
		.execute()

	const names = new Map(existing.map(row => [row.user_id, row.name]))
	for (const userId of uniqueIds) {
		if (names.has(userId)) continue
		for (let attempt = 0; attempt < 24; attempt++) {
			const suffixMax = attempt < 8 ? 0 : attempt < 16 ? 100 : 10000
			const candidate = randomAnonymousName(suffixMax)
			try {
				await database
					.insertInto('anonymous_profiles')
					.values({ user_id: userId, name: candidate })
					.execute()
				names.set(userId, candidate)
				break
			} catch (error) {
				if (!isUniqueConstraintError(error)) throw error
				const raced = await database
					.selectFrom('anonymous_profiles')
					.select('name')
					.where('user_id', '=', userId)
					.executeTakeFirst()
				if (raced) {
					names.set(userId, raced.name)
					break
				}
			}
		}
	}
	return names
}

/**
 * Drops anonymous/local votes on any Prague calendar day where the same user
 * also voted publicly, so public votes always take over local ones.
 */
export function suppressOverriddenAnonymousRates<
	T extends { user_id: number; date: number; group_id: number | null }
>(rows: T[]): T[] {
	const publicDays = new Set<string>()
	for (const row of rows) {
		if (row.group_id === null) {
			publicDays.add(`${row.user_id}:${dayNumber(row.date)}`)
		}
	}
	if (publicDays.size === 0) return rows
	return rows.filter(
		row =>
			row.group_id === null ||
			!publicDays.has(`${row.user_id}:${dayNumber(row.date)}`)
	)
}
