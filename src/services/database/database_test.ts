import { beforeEach, describe, expect, test } from 'bun:test'

import { connectToDb } from '../../init/database.ts'
import { type Database, ValueState } from '../../types/index.ts'
import { getValueState } from '../statistics/get-value-state.ts'
import { getUserRecap, hasWrappedVotes } from '../statistics/recap.ts'
import {
	createGroupIfNotExists,
	getGroup,
	setGroupTagUser,
	updateGroupSettings
} from './group.crud.ts'
import { getAverageLifeQuality, getUserAverages } from './statistics.ts'
import {
	createUserIfNotExists,
	getUserProfile,
	updateUserDayRate
} from './user.crud.ts'
import {
	getIdiots,
	getLifeQualityBoards,
	getTopLifeUsers,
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
	test('a few +2 votes do not outrank a steady regular', async () => {
		const day = (i: number) => new Date(2025, 0, 1 + i)
		for (const id of [1, 2, 3])
			await createUserIfNotExists(db, id, `U${id}`, -1)
		await createUserIfNotExists(db, 4, 'U4', -2)
		// U1: three +2 votes. U2: sixty +1 votes. U3: sixty 0 votes.
		for (let i = 0; i < 3; i++)
			await updateUserDayRate(db, 1, 'U1', `a${i}`, 2, day(i))
		for (let i = 0; i < 60; i++) {
			await updateUserDayRate(db, 2, 'U2', `b${i}`, 1, day(i))
			await updateUserDayRate(db, 3, 'U3', `c${i}`, 0, day(i))
		}
		await updateUserDayRate(db, 4, 'U4', 'd0', -2, day(0))
		// The group's pooled mood is 66 / 123 ≈ 0.54; each average starts with
		// 30 votes of it: U1 (6 + 16.1) / 33, U2 (60 + 16.1) / 90, U3 16.1 / 90.
		expect(await getUserAverages(db, -1)).toEqual([
			{ userId: 1, name: 'U1', lifeQuality: 0.7 },
			{ userId: 2, name: 'U2', lifeQuality: 0.8 },
			{ userId: 3, name: 'U3', lifeQuality: 0.2 }
		])
		const top = await getTopLifeUsers(db, -1)
		expect(top.list.map(user => user.name)).toEqual(['U2', 'U1', 'U3'])
		expect(top.average).toBe(0.6)
		expect(await getAverageLifeQuality(db, -1)).toBe(0.6)
		expect(await getAverageLifeQuality(db, -3)).toBe(0)
		// A profile shows the same shrunk value as the list.
		expect((await getUserProfile(db, 1, -1))?.user.lifeQuality).toBe(0.7)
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

test('profile and ranking ignore missing votes and agree with each other', async () => {
	for (const id of [1, 2, 3])
		await createUserIfNotExists(db, id, `User ${id}`, -1)
	const values = [[1, null], [-1, 0, 0, 0], [null]]
	for (const [user, votes] of values.entries()) {
		await db
			.insertInto('day_rates')
			.values(
				votes.map((value, i) => ({
					user_id: user + 1,
					poll_id: `p${i}`,
					date: 0,
					rate_index: i,
					value
				}))
			)
			.execute()
	}
	const top = await getTopLifeUsers(db, -1)
	// Pooled mood 0: user 1 is 1 / 31, user 2 is −1 / 34, both round to 0.
	expect(top.list.map(it => it.lifeQuality)).toEqual([0, 0])
	for (const [index, entry] of top.list.entries()) {
		const profile = await getUserProfile(db, index + 1, -1)
		expect(profile?.user.lifeQuality).toBe(entry.lifeQuality)
		expect(profile?.averageLifeQuality).toBe(top.average)
	}
	expect(top.average).toBe(0)
})

test('normal rating band includes negative and zero group averages', () => {
	expect(getValueState(-2, -1)).toBe(ValueState.Low)
	expect(getValueState(-1, -1)).toBe(ValueState.Normal)
	expect(getValueState(0, -1)).toBe(ValueState.High)
	expect(getValueState(0, 0)).toBe(ValueState.Normal)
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
		await updateGroupSettings(db, -1, { receiveCustomPolls: true })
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
				receiveDailyPolls: true
			}
		})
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
		// …and out of /life_quality's list.
		for (const id of [1, 2, 4, 6])
			await createUserIfNotExists(db, id, `U${id}`, -1)
		const listed = (await getTopLifeUsers(db, -1, now)).list.map(
			user => user.name
		)
		expect(listed).toEqual(['U2'])
	})
})
