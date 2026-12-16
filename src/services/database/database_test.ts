import { beforeEach, describe, expect, test } from 'bun:test'

import { connectToDb } from '../../init/database.ts'
import { openSqlite } from '../../init/sqlite.ts'
import type { Database } from '../../types/index.ts'
import { getUserRecap, hasWrappedVotes } from '../statistics/recap.ts'
import {
	createGroupIfNotExists,
	getGroup,
	setGroupTagUser,
	updateGroupSettings
} from './group.crud.ts'
import { createPoll } from './poll.ts'
import { shrunkAverage } from './statistics.ts'
import { createUserIfNotExists, updateUserDayRate } from './user.crud.ts'
import {
	fetchUserRatesGraph,
	getIdiots,
	getLifeQualityBoards,
	longestRun
} from './user.graph.ts'

let db: Database

beforeEach(async () => {
	db = await connectToDb(':memory:')
})

describe('createUserIfNotExists', () => {
	test('is idempotent and only appends new memberships', async () => {
		await createUserIfNotExists(db, 10, 'Ann', -1)
		await createUserIfNotExists(db, 10, 'Ann', -1)
		await createUserIfNotExists(db, 10, 'Ann', -2)
		const memberships = await db
			.selectFrom('user_groups')
			.selectAll()
			.orderBy('group_index')
			.execute()
		expect(memberships).toEqual([
			{ user_id: 10, group_index: 0, group_id: -1 },
			{ user_id: 10, group_index: 1, group_id: -2 }
		])
	})

	test('updates the name but never clears it', async () => {
		await createUserIfNotExists(db, 10, 'Ann', -1)
		await createUserIfNotExists(db, 10, 'Anna', -1)
		await createUserIfNotExists(db, 10, '', -1)
		const user = await db.selectFrom('users').selectAll().executeTakeFirst()
		expect(user).toEqual({ user_id: 10, name: 'Anna', username: null })
	})

	test('keeps the username in step, leaving it alone when unknown', async () => {
		const username = async () =>
			(await db.selectFrom('users').select('username').executeTakeFirst())
				?.username
		await createUserIfNotExists(db, 10, 'Ann', -1, 'ann')
		expect(await username()).toBe('ann')
		await createUserIfNotExists(db, 10, 'Ann', -1)
		expect(await username()).toBe('ann')
		await createUserIfNotExists(db, 10, '', -1, 'ann_new')
		expect(await username()).toBe('ann_new')
		await updateUserDayRate(db, 10, 'Ann', 'poll-1', 1, new Date(), null)
		expect(await username()).toBeNull()
	})
})

describe('updateUserDayRate', () => {
	test('replaces the vote for the same poll', async () => {
		const date = new Date(2025, 5, 1)
		await updateUserDayRate(db, 10, 'Ann', 'poll-1', 2, date)
		await updateUserDayRate(db, 10, 'Ann', 'poll-1', -1, date)
		await updateUserDayRate(db, 10, 'Ann', 'poll-2', 1, date)
		const rates = await db
			.selectFrom('day_rates')
			.select(['rate_index', 'poll_id', 'value'])
			.orderBy('rate_index')
			.execute()
		expect(rates).toEqual([
			{ rate_index: 0, poll_id: 'poll-1', value: -1 },
			{ rate_index: 1, poll_id: 'poll-2', value: 1 }
		])
	})
})

describe('life quality', () => {
	test('a few +2 votes do not outrank a steady regular', () => {
		const mood = 66 / 123
		expect(shrunkAverage(6, 3, mood)).toBeLessThan(shrunkAverage(60, 60, mood))
		expect(Math.round(shrunkAverage(6, 3, mood) * 10) / 10).toBe(0.7)
		expect(Math.round(shrunkAverage(60, 60, mood) * 10) / 10).toBe(0.8)
		expect(Math.round(shrunkAverage(0, 60, mood) * 10) / 10).toBe(0.2)
	})
})

describe('getUserRecap', () => {
	test('summarises a year and compares with every year since 2024', async () => {
		await updateUserDayRate(db, 1, 'A', 'old', 2, new Date(2023, 3, 1))
		await updateUserDayRate(db, 1, 'A', 'p0', -1, new Date(2024, 3, 1))
		await updateUserDayRate(db, 1, 'A', 'p1', 2, new Date(2025, 0, 10))
		await updateUserDayRate(db, 1, 'A', 'p2', 1, new Date(2025, 0, 11))
		await updateUserDayRate(db, 1, 'A', 'p3', 0, new Date(2025, 2, 1))
		await updateUserDayRate(db, 2, 'B', 'p1', -2, new Date(2025, 0, 10))

		const recap = await getUserRecap(db, 1, 2025)
		expect(recap.days.filter(v => v !== null)).toEqual([2, 1, 0])
		expect(recap.history).toEqual([{ year: 2024, positive: 0, total: 1 }])
	})
})

test('Wrapped uses Prague calendar days for the year, months and autumn streak', async () => {
	const dates = [
		'2024-12-31T23:59:59+01:00',
		'2025-01-01T00:00:00+01:00',
		'2025-02-01T00:00:00+01:00',
		'2025-10-26T00:00:00+02:00',
		'2025-10-27T00:00:00+01:00',
		'2026-01-01T00:00:00+01:00'
	]
	for (const [i, date] of dates.entries()) {
		await updateUserDayRate(
			db,
			1,
			'Ann',
			`p${i}`,
			i === 2 ? 2 : 0,
			new Date(date)
		)
	}
	const recap = await getUserRecap(db, 1, 2025)
	expect(recap.days.filter(v => v !== null)).toEqual([0, 2, 0, 0])
	expect(recap.days[31]).toBe(2)
	expect(recap.days.slice(298, 300)).toEqual([0, 0])
	expect(await hasWrappedVotes(db, 1, 2025)).toBe(true)
	await updateUserDayRate(db, 2, 'Bob', 'old', 1, new Date(dates[0]))
	expect(await hasWrappedVotes(db, 2, 2025)).toBe(false)
	expect(
		(await getUserRecap(db, 2, 2025)).days.every(value => value === null)
	).toBe(true)
})

describe('group settings', () => {
	test('toggles poll settings and reminder users', async () => {
		await createGroupIfNotExists(db, -1)
		await updateGroupSettings(db, -1, {
			receiveCustomPolls: true,
			anonymousVoting: true
		})
		await setGroupTagUser(db, -1, 5, true)
		await setGroupTagUser(db, -1, 5, true)
		await setGroupTagUser(db, -1, 6, true)
		await setGroupTagUser(db, -1, 5, false)
		expect(await getGroup(db, -1)).toEqual({
			groupId: -1,
			isChannel: false,
			settings: {
				tagUsers: [{ userId: 6 }],
				receiveCustomPolls: true,
				receiveDailyPolls: true,
				anonymousVoting: true
			}
		})
	})

	test('migrates legacy databases without anonymous columns', async () => {
		const { mkdtemp, rm } = await import('node:fs/promises')
		const os = await import('node:os')
		const path = await import('node:path')
		const dir = await mkdtemp(path.join(os.tmpdir(), 'lifebox-migrate-'))
		const file = path.join(dir, 'legacy.sqlite')
		try {
			const legacy = openSqlite(file)
			legacy.run(
				'CREATE TABLE users (user_id INTEGER PRIMARY KEY, name TEXT, username TEXT)'
			)
			legacy.run(
				'CREATE TABLE groups (group_id INTEGER PRIMARY KEY, is_channel INTEGER NOT NULL, receive_custom_polls INTEGER NOT NULL, receive_daily_polls INTEGER NOT NULL)'
			)
			legacy.run(
				'CREATE TABLE polls (poll_id TEXT PRIMARY KEY, message_id INTEGER, date INTEGER NOT NULL)'
			)
			legacy.run('INSERT INTO groups VALUES (-99, 0, 0, 1)')
			legacy.run('INSERT INTO polls VALUES ("old-1", 5, 1700000000000)')
			legacy.close()

			const migrated = await connectToDb(file)
			try {
				expect(await getGroup(migrated, -99)).toEqual({
					groupId: -99,
					isChannel: false,
					settings: {
						tagUsers: [],
						receiveCustomPolls: false,
						receiveDailyPolls: true,
						anonymousVoting: false
					}
				})
				await updateGroupSettings(migrated, -99, { anonymousVoting: true })
				expect((await getGroup(migrated, -99))?.settings.anonymousVoting).toBe(
					true
				)
			} finally {
				await migrated.destroy()
			}
		} finally {
			await rm(dir, { recursive: true })
		}
	})
})

describe('anonymous voting personas and precedence', () => {
	test('public votes take over local ones in both orders while merging distinct days personally and splitting globally', async () => {
		const now = new Date('2026-06-01T12:00:00Z')
		await createUserIfNotExists(db, 1, 'Alice', -10)
		await createUserIfNotExists(db, 1, 'Alice', -20)
		await createUserIfNotExists(db, 2, 'Bob', -10)

		const dateAt = (daysAgo: number) =>
			new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000)

		// Alice: 12 public-only days (+2), 12 anon-only days (-1) in group -10,
		// and 2 shared days where public (+1) takes over local (-2) regardless of order.
		for (let i = 0; i < 12; i++) {
			const date = dateAt(30 - i)
			await createPoll(db, { pollId: `pub-${i}`, messageId: i + 1, date })
			await updateUserDayRate(db, 1, 'Alice', `pub-${i}`, 2, date)
		}
		for (let i = 0; i < 12; i++) {
			const date = dateAt(16 - i)
			await createPoll(db, {
				pollId: `anon-${i}`,
				messageId: 100 + i,
				date,
				groupId: -10
			})
			await updateUserDayRate(db, 1, 'Alice', `anon-${i}`, -1, date)
		}
		// Shared day 1: local voted first, then public voted -> public wins.
		const shared1 = dateAt(3)
		await createPoll(db, {
			pollId: 'anon-shared-1',
			messageId: 201,
			date: shared1,
			groupId: -10
		})
		await createPoll(db, {
			pollId: 'pub-shared-1',
			messageId: 202,
			date: shared1
		})
		await updateUserDayRate(db, 1, 'Alice', 'anon-shared-1', -2, shared1)
		await updateUserDayRate(db, 1, 'Alice', 'pub-shared-1', 1, shared1)

		// Shared day 2: public voted first, then local voted -> public STILL wins.
		const shared2 = dateAt(2)
		await createPoll(db, {
			pollId: 'pub-shared-2',
			messageId: 203,
			date: shared2
		})
		await createPoll(db, {
			pollId: 'anon-shared-2',
			messageId: 204,
			date: shared2,
			groupId: -10
		})
		await updateUserDayRate(db, 1, 'Alice', 'pub-shared-2', 1, shared2)
		await updateUserDayRate(db, 1, 'Alice', 'anon-shared-2', -2, shared2)

		// Bob: 10 anon-only days in group -10 (never votes publicly).
		for (let i = 0; i < 10; i++) {
			const date = dateAt(14 - i)
			await createPoll(db, {
				pollId: `bob-anon-${i}`,
				messageId: 300 + i,
				date,
				groupId: -10
			})
			await updateUserDayRate(db, 2, 'Bob', `bob-anon-${i}`, 0, date)
		}

		// Personal Wrapped for Alice merges all 26 days, with +1 on both shared days.
		const recap = await getUserRecap(db, 1, 2026, now)
		const rated = recap.days.filter(v => v !== null)
		expect(rated).toHaveLength(26)
		expect(rated.filter(v => v === 2)).toHaveLength(12)
		expect(rated.filter(v => v === -1)).toHaveLength(12)
		expect(rated.filter(v => v === 1)).toHaveLength(2)
		expect(rated.filter(v => v === -2)).toHaveLength(0)

		// Globally, Alice appears as 2 separate people (real name + random name) and Bob as 1 random name.
		const globalBoards = await getLifeQualityBoards(db, null, now)
		expect(globalBoards.happiest).toHaveLength(3)
		const realAlice = globalBoards.happiest.find(
			u => u.userId === 1 && !u.isAnonymous
		)
		const anonAlice = globalBoards.happiest.find(
			u => u.userId === 1 && u.isAnonymous
		)
		const anonBob = globalBoards.happiest.find(
			u => u.userId === 2 && u.isAnonymous
		)
		expect(realAlice?.name).toBe('Alice')
		expect(realAlice?.rateCount).toBe(14)
		expect(anonAlice?.name).toBeTruthy()
		expect(anonAlice?.name).not.toBe('Alice')
		expect(anonAlice?.rateCount).toBe(12)
		expect(anonBob?.name).toBeTruthy()
		expect(anonBob?.name).not.toBe('Bob')
		expect(anonBob?.name).not.toBe(anonAlice?.name)

		// Random names are stable across queries.
		const globalBoardsAgain = await getLifeQualityBoards(db, null, now)
		expect(
			globalBoardsAgain.happiest.find(u => u.userId === 1 && u.isAnonymous)
				?.name
		).toBe(anonAlice?.name)

		// Group -10 chat board includes both Real Alice and Group -10's anon personas.
		const anonGroupBoards = await getLifeQualityBoards(db, -10, now)
		expect(anonGroupBoards.happiest).toHaveLength(3)

		// Group -20 chat board only includes Real Alice (no leakage of Group -10 anon personas).
		const otherGroupBoards = await getLifeQualityBoards(db, -20, now)
		expect(otherGroupBoards.happiest).toHaveLength(1)
		expect(otherGroupBoards.happiest[0].name).toBe('Alice')
		expect(otherGroupBoards.happiest[0].isAnonymous).toBe(false)

		// /mood graph: Alice sees merged curve & real name; Bob (anon-only) sees random name.
		const graph = await fetchUserRatesGraph({
			database: db,
			userIds: [1, 2],
			mode: 'all'
		})
		const aliceSeries = graph.userDatasets.find(d => d.userId === 1)
		const bobSeries = graph.userDatasets.find(d => d.userId === 2)
		expect(aliceSeries?.label).toBe('Alice')
		expect(aliceSeries?.points).toHaveLength(26)
		expect(bobSeries?.label).toBe(anonBob?.name ?? '')
		expect(bobSeries?.points).toHaveLength(10)
	})
})

describe('idiots', () => {
	const now = new Date('2026-06-01T12:00:00Z')
	// One vote every `step` days, the last one `endDaysAgo` before `now`.
	async function votes(id: number, values: number[], endDaysAgo = 1, step = 1) {
		for (const [i, value] of values.entries()) {
			const date = new Date(now)
			date.setDate(date.getDate() - endDaysAgo - (values.length - 1 - i) * step)
			await updateUserDayRate(db, id, `U${id}`, `p${id}-${i}`, value, date)
		}
	}
	const fill = (n: number, value: number) => Array(n).fill(value)

	test('runs survive one skipped day, not two, and break on any other rating', () => {
		const day = (n: number) => Date.UTC(2026, 0, 1 + n, 12)
		const run = (days: number[], values: number[]) =>
			longestRun(
				days.map((d, i) => ({ date: day(d), value: values[i] })),
				2
			)
		expect(run([0, 1, 2, 3, 4, 5, 6], [2, 0, 0, 0, 2, 2, 2])).toBe(3)
		expect(run([0, 2, 4, 6], [2, 2, 2, 2])).toBe(4)
		expect(run([0, 3, 6, 9], [2, 2, 2, 2])).toBe(1)
		// The latest rating of a day owns it.
		expect(
			longestRun(
				[
					{ date: day(0), value: 2 },
					{ date: day(1), value: 2 },
					{ date: day(1) + 1000, value: 0 },
					{ date: day(2), value: 2 }
				],
				2
			)
		).toBe(1)
	})

	test('over 90% one extreme, with more than 20 days of it in a row', async () => {
		await votes(1, [...fill(21, 2), 1]) // 21 in a row, 95% +2
		await votes(2, fill(20, 2)) // only 20 in a row
		await votes(3, [...fill(36, 2), ...fill(4, 1)]) // exactly 90%
		await votes(4, [...fill(40, -2), 0]) // −2 counts too
		await votes(5, [...fill(16, 2), ...fill(16, -2)]) // half and half
		await votes(6, fill(30, 2), 1, 2) // every other day still runs
		await votes(7, fill(30, 2), 1, 3) // two skipped days break it
		await votes(8, [...fill(15, 2), 0, ...fill(15, 2)]) // broken in the middle
		// All +2, but more than a year ago; this year's votes are mixed.
		await votes(9, fill(60, 2), 400)
		await votes(9, [...fill(20, 1), ...fill(20, 0)])
		const ids = (await getIdiots(db, null, now)).map(user => user.userId)
		expect(ids.toSorted()).toEqual([1, 4, 6])
		// Idiots leave the happiest and saddest boards for their own.
		const boards = await getLifeQualityBoards(db, null, now)
		expect(boards.idiots.map(user => user.userId).toSorted()).toEqual([1, 4, 6])
		const ranked = [...boards.happiest, ...boards.saddest].map(u => u.userId)
		for (const id of [1, 4, 6]) expect(ranked).not.toContain(id)
	})
})
