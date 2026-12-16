import { expect, test } from 'bun:test'
import { Api, Context } from 'grammy'

import { connectToDb } from '../init/database.ts'
import { createPoll } from '../services/database/poll.ts'
import type { CustomContext } from '../types/index.ts'
import { controller } from './rate-day.ts'

test('withdrawal removes only this voter and poll and allows a later new vote', async () => {
	const db = await connectToDb(':memory:')
	async function answer(id: number, poll: string, options: number[]) {
		const ctx = new Context(
			{
				update_id: 1,
				poll_answer: {
					user: { id, is_bot: false, first_name: 'User' },
					poll_id: poll,
					option_ids: options,
					option_persistent_ids: []
				}
			},
			new Api('test'),
			{} as Context['me']
		) as CustomContext
		ctx.db = db
		await controller.middleware()(ctx, async () => undefined)
	}
	try {
		for (const pollId of ['p1', 'p2'])
			await createPoll(db, { pollId, date: new Date() })
		await answer(1, 'p1', [0])
		await answer(2, 'p1', [0])
		await answer(1, 'p2', [4])
		await answer(1, 'p1', [])
		await answer(1, 'p1', [])
		const votes = () =>
			db
				.selectFrom('day_rates')
				.select(['user_id', 'poll_id', 'value'])
				.orderBy('user_id')
				.orderBy('poll_id')
				.execute()
		expect(await votes()).toEqual([
			{ user_id: 1, poll_id: 'p2', value: -2 },
			{ user_id: 2, poll_id: 'p1', value: 2 }
		])
		await answer(1, 'p1', [0])
		expect(await votes()).toEqual([
			{ user_id: 1, poll_id: 'p1', value: 2 },
			{ user_id: 1, poll_id: 'p2', value: -2 },
			{ user_id: 2, poll_id: 'p1', value: 2 }
		])
	} finally {
		await db.destroy()
	}
})

test('ignores votes from channels, bots, and Telegram service accounts', async () => {
	const db = await connectToDb(':memory:')
	try {
		await createPoll(db, { pollId: 'p1', date: new Date() })
		const dispatch = async (poll_answer: Record<string, unknown>) => {
			const ctx = new Context(
				{ update_id: 1, poll_answer } as never,
				new Api('test'),
				{} as Context['me']
			) as CustomContext
			ctx.db = db
			await controller.middleware()(ctx, async () => undefined)
		}

		await dispatch({
			voter_chat: { id: -100123, type: 'channel', title: 'Some Channel' },
			poll_id: 'p1',
			option_ids: [0],
			option_persistent_ids: []
		})
		await dispatch({
			user: { id: 136817688, is_bot: true, first_name: 'Channel' },
			poll_id: 'p1',
			option_ids: [4],
			option_persistent_ids: []
		})
		await dispatch({
			user: { id: 1087968824, is_bot: true, first_name: 'Group' },
			poll_id: 'p1',
			option_ids: [4],
			option_persistent_ids: []
		})
		await dispatch({
			user: { id: 777000, is_bot: false, first_name: 'Telegram' },
			poll_id: 'p1',
			option_ids: [4],
			option_persistent_ids: []
		})
		await dispatch({
			user: { id: 999999, is_bot: true, first_name: 'RandomBot' },
			poll_id: 'p1',
			option_ids: [0],
			option_persistent_ids: []
		})
		await dispatch({
			user: { id: 42, is_bot: false, first_name: 'Human' },
			poll_id: 'p1',
			option_ids: [1],
			option_persistent_ids: []
		})

		const votes = await db
			.selectFrom('day_rates')
			.select(['user_id', 'value'])
			.execute()
		expect(votes).toEqual([{ user_id: 42, value: 1 }])
	} finally {
		await db.destroy()
	}
})

test('anonymous poll answers allocate a persistent random name and withdrawing public vote restores local vote', async () => {
	const db = await connectToDb(':memory:')
	async function answer(id: number, poll: string, options: number[]) {
		const ctx = new Context(
			{
				update_id: 1,
				poll_answer: {
					user: { id, is_bot: false, first_name: 'Alice', username: 'alice' },
					poll_id: poll,
					option_ids: options,
					option_persistent_ids: []
				}
			},
			new Api('test'),
			{} as Context['me']
		) as CustomContext
		ctx.db = db
		await controller.middleware()(ctx, async () => undefined)
	}
	try {
		const date = new Date('2026-06-01T12:00:00Z')
		await createPoll(db, { pollId: 'anon-1', date, groupId: -50 })
		await createPoll(db, { pollId: 'pub-1', date })

		await answer(7, 'anon-1', [4])
		const profile = await db
			.selectFrom('anonymous_profiles')
			.selectAll()
			.where('user_id', '=', 7)
			.executeTakeFirst()
		expect(profile?.name).toBeTruthy()
		expect(profile?.name).not.toBe('Alice')

		await answer(7, 'pub-1', [0])
		const { getUserRecap } = await import('../services/statistics/recap.ts')
		expect(
			(await getUserRecap(db, 7, 2026, date)).days.filter(v => v !== null)
		).toEqual([2])

		await answer(7, 'pub-1', [])
		expect(
			(await getUserRecap(db, 7, 2026, date)).days.filter(v => v !== null)
		).toEqual([-2])
	} finally {
		await db.destroy()
	}
})
