import { expect, test } from 'bun:test'
import { Api, Context } from 'grammy'

import { connectToDb } from '../init/database.ts'
import { createPoll } from '../services/database/poll.ts'
import { getUserAverages } from '../services/database/statistics.ts'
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
		expect((await getUserAverages(db, null)).map(u => u.lifeQuality)).toEqual([
			-2, 2
		])
		await answer(1, 'p1', [0])
		expect((await getUserAverages(db, null)).map(u => u.lifeQuality)).toEqual([
			0, 2
		])
	} finally {
		await db.destroy()
	}
})
