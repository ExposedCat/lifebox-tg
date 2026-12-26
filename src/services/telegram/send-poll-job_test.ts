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
	setGroupTagUser,
	updateGroupSettings
} from '../database/group.crud.ts'
import { createPoll, getDailyPoll } from '../database/poll.ts'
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

test('anonymous voting groups receive unique per-group polls instead of forwards', async () => {
	const db = await connectToDb(':memory:')
	const api = new Api('test')
	const i18n = new I18n({
		directory: path.join(import.meta.dir, '../../locales')
	})
	const sentPolls: {
		chatId: number
		description?: string
		descriptionParseMode?: string
		options: string[]
	}[] = []
	const forwardedTo: number[] = []
	const remindedChats: number[] = []
	let nextId = 100
	api.config.use(async (_prev, method, payload) => {
		if (method === 'sendPoll') {
			const { chat_id, description, description_parse_mode, options } =
				payload as {
					chat_id: number
					description?: string
					description_parse_mode?: string
					options: { text: string }[]
				}
			sentPolls.push({
				chatId: Number(chat_id),
				description,
				descriptionParseMode: description_parse_mode,
				options: options.map(option => option.text)
			})
			const id = nextId++
			return {
				ok: true,
				result: { message_id: id, poll: { id: `poll-${id}` } }
			} as never
		}
		if (method === 'forwardMessage') {
			forwardedTo.push(Number((payload as { chat_id: number }).chat_id))
			return { ok: true, result: {} } as never
		}
		if (method === 'sendMessage') {
			remindedChats.push(Number((payload as { chat_id: number }).chat_id))
			return { ok: true, result: {} } as never
		}
		return { ok: true, result: {} } as never
	})
	try {
		await createGroupIfNotExists(db, -10)
		await createGroupIfNotExists(db, -20)
		await createGroupIfNotExists(db, -30)
		await updateGroupSettings(db, -20, { anonymousVoting: true })
		await updateGroupSettings(db, -30, { anonymousVoting: true })
		await createUserIfNotExists(db, 1, 'Alice', -20)
		await setGroupTagUser(db, -20, 1, true)

		const result = await populatePoll(api, i18n, db)
		expect(result).toEqual({ totalGroups: 3, success: 3 })
		expect(forwardedTo).toEqual([-10])
		const expectedOptions = [
			'+2 ▫️ · best ever',
			'+1 ▫️ · great',
			'⁠  0 ▫️ · usual',
			'-1 ▫️ · bad',
			'-2 ▫️ · worst possible'
		]
		const wrappedLink =
			'<a href="https://t.me/Lifebox_Robot/wrapped26">Wrapped 2026</a>'
		expect(sentPolls).toEqual([
			{
				chatId: Number(Bun.env.PUBLIC_POLLS_CHAT_ID),
				description: wrappedLink,
				descriptionParseMode: 'HTML',
				options: expectedOptions
			},
			{
				chatId: -30,
				description: `Only seen to members of this chat\n${wrappedLink}`,
				descriptionParseMode: 'HTML',
				options: expectedOptions
			},
			{
				chatId: -20,
				description: `Only seen to members of this chat\n${wrappedLink}`,
				descriptionParseMode: 'HTML',
				options: expectedOptions
			}
		])
		expect(remindedChats).toEqual([-20])

		const polls = await db
			.selectFrom('polls')
			.select(['poll_id', 'group_id'])
			.orderBy('message_id')
			.execute()
		expect(polls).toEqual([
			{ poll_id: 'poll-100', group_id: null },
			{ poll_id: 'poll-101', group_id: -30 },
			{ poll_id: 'poll-102', group_id: -20 }
		])

		const today = pollCalendar(new Date()).startOf('day')
		const daily = await getDailyPoll(
			db,
			today.toJSDate(),
			today.plus({ days: 1 }).toJSDate()
		)
		expect(daily?.pollId).toBe('poll-100')
		expect(daily?.groupId).toBeUndefined()
	} finally {
		await db.destroy()
	}
})
