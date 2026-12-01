import { expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { I18n } from '@grammyjs/i18n'
import { Api } from 'grammy'

import { pollCalendar } from '../../helpers/calendar.ts'
import { connectToDb } from '../../init/database.ts'
import {
	createGroupIfNotExists,
	setGroupTagUser
} from '../database/group.crud.ts'
import { createPoll } from '../database/poll.ts'
import { createUserIfNotExists } from '../database/user.crud.ts'
import { populatePoll } from './send-poll-job.ts'

test('overlapping jobs sharing SQLite reuse one public poll even with an incomplete legacy row', async () => {
	const dir = await mkdtemp(path.join(os.tmpdir(), 'lifebox-polls-'))
	const file = path.join(dir, 'test.sqlite')
	const db = await connectToDb(file)
	const other = await connectToDb(file)
	const api = new Api('test')
	const i18n = new I18n({
		directory: path.join(import.meta.dir, '../../locales')
	})
	const forwards: number[] = []
	const reminders: string[] = []
	let sent = 0
	api.config.use(async (_prev, method, payload) => {
		if (method === 'sendPoll') {
			sent++
			await Bun.sleep(10)
			return {
				ok: true,
				result: { message_id: 7, poll: { id: 'public' } }
			} as never
		}
		if ('text' in payload && method === 'sendMessage') {
			reminders.push(String(payload.text))
			return {
				ok: false,
				error_code: 403,
				description: 'test reminder failure'
			}
		}
		if ('message_id' in payload && method === 'forwardMessage')
			forwards.push(Number(payload.message_id))
		return { ok: true, result: {} } as never
	})
	try {
		await createGroupIfNotExists(db, -2)
		await createUserIfNotExists(db, 1, 'A & B <3', -2)
		await setGroupTagUser(db, -2, 1, true)
		const today = pollCalendar(new Date()).startOf('day').toJSDate()
		await createPoll(db, { pollId: 'legacy', date: today })
		const results = await Promise.all(
			[db, other].map(connection => populatePoll(api, i18n, connection))
		)
		expect(results).toEqual(Array(2).fill({ totalGroups: 1, success: 1 }))
		expect(sent).toBe(1)
		expect(forwards).toEqual([7, 7])
		expect(reminders[0]).toContain('@A &amp; B &lt;3</a>')
		expect(
			await db.selectFrom('daily_poll_claims').selectAll().execute()
		).toEqual([])
	} finally {
		await Promise.all([db.destroy(), other.destroy()])
		await rm(dir, { recursive: true })
	}
})
