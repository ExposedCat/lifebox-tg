import { beforeEach, describe, expect, test } from 'bun:test'
import path from 'node:path'
import { I18n } from '@grammyjs/i18n'
import { Bot } from 'grammy'
import type { Update } from 'grammy/types'

import { connectToDb } from '../init/database.ts'
import {
	createUserIfNotExists,
	updateUserDayRate
} from '../services/database/user.crud.ts'
import { createReplyWithTextFunc } from '../services/telegram/context.ts'
import type { CustomContext, Database } from '../types/index.ts'
import { createMoodController } from './mood.ts'
import { controller as newMemberController } from './new-member.ts'
import { recapController } from './recap.ts'
import { controller as startController } from './start.ts'

type ApiCall = {
	method: string
	payload: Record<string, unknown>
}

let db: Database

beforeEach(async () => {
	db = await connectToDb(':memory:')
})

async function createTestBot() {
	const calls: ApiCall[] = []
	const i18n = new I18n({
		directory: path.join(import.meta.dir, '../locales'),
		defaultLanguage: 'en',
		defaultLanguageOnMissing: true,
		useSession: false
	})
	const bot = new Bot<CustomContext>('test-token', {
		botInfo: {
			id: 999,
			is_bot: true,
			first_name: 'LifeBox',
			username: 'Lifebox_Robot',
			can_join_groups: true,
			can_read_all_group_messages: false,
			supports_inline_queries: false,
			can_connect_to_business: false,
			has_main_web_app: false,
			has_topics_enabled: false,
			allows_users_to_create_topics: false,
			supports_guest_queries: false,
			needs_inline_query_location: false,
			has_topic_sidebar: false,
			can_manage_bots: false,
			supports_join_request_queries: false
		}
	})

	bot.api.config.use(async (_prev, method, payload) => {
		calls.push({ method, payload: payload as Record<string, unknown> })
		return {
			ok: true,
			result: {
				message_id: 42,
				date: 1700000000,
				chat: { id: 1, type: 'private' }
			}
		} as never
	})

	bot.use(async (ctx, next) => {
		ctx.db = db
		ctx.text = createReplyWithTextFunc(ctx)
		await next()
	})
	bot.use(i18n.middleware())
	bot.use(createMoodController(async () => Buffer.from('jpg-bytes')))
	bot.use(recapController)
	bot.use(startController)
	bot.use(newMemberController)

	return { bot, calls }
}

function commandUpdate(
	command: string,
	chatId: number,
	chatType: 'private' | 'supergroup',
	userId = 1
): Update {
	return {
		update_id: 1,
		message: {
			message_id: 10,
			date: 1700000000,
			chat:
				chatType === 'private'
					? { id: chatId, type: 'private', first_name: 'Alice' }
					: { id: chatId, type: 'supergroup', title: 'Test' },
			from: { id: userId, is_bot: false, first_name: 'Alice' },
			text: `/${command}`,
			entities: [{ type: 'bot_command', offset: 0, length: command.length + 1 }]
		}
	}
}

describe('/mood and /wrapped controllers', () => {
	test('/mood sends chart with Compare button in groups and without it in DMs', async () => {
		await createUserIfNotExists(db, 1, 'Alice', -100)
		await updateUserDayRate(db, 1, 'Alice', 'p1', 1, new Date())

		const { bot, calls } = await createTestBot()
		await bot.handleUpdate(commandUpdate('mood', -100, 'supergroup', 1))
		await bot.handleUpdate(commandUpdate('mood', 1, 'private', 1))

		expect(calls).toHaveLength(2)
		expect(calls[0].method).toBe('sendPhoto')
		expect(calls[0].payload.reply_markup).toEqual({
			inline_keyboard: [[{ text: 'Compare', callback_data: 'compare_1' }]]
		})
		expect(calls[1].method).toBe('sendPhoto')
		expect(calls[1].payload.reply_markup).toBeUndefined()
	})

	test('/mood replies with empty text when user has no recent ratings', async () => {
		const { bot, calls } = await createTestBot()
		await bot.handleUpdate(commandUpdate('mood', 1, 'private', 1))

		expect(calls).toHaveLength(1)
		expect(calls[0].method).toBe('sendMessage')
		expect(calls[0].payload.text).toBe(
			'No ratings in the last 6 months. Vote in a daily poll to start.'
		)
	})

	test('/wrapped sends a zero-width space with a large top link preview', async () => {
		await createUserIfNotExists(db, 1, 'Alice', -100)
		await updateUserDayRate(db, 1, 'Alice', 'p1', 2, new Date())

		const { bot, calls } = await createTestBot()
		await bot.handleUpdate(commandUpdate('wrapped', 1, 'private', 1))

		expect(calls).toHaveLength(1)
		expect(calls[0].method).toBe('sendMessage')
		expect(calls[0].payload.text).toBe(
			'<a href="https://t.me/Lifebox_Robot/wrapped26">\u2060</a>'
		)
		expect(calls[0].payload.parse_mode).toBe('HTML')
		expect(calls[0].payload.link_preview_options).toEqual({
			url: 'https://t.me/Lifebox_Robot/wrapped26',
			prefer_large_media: true,
			show_above_text: true
		})
		expect(calls[0].payload.reply_markup).toBeUndefined()
	})

	test('/start reflects actual commands and source code link for DMs vs groups', async () => {
		const { bot, calls } = await createTestBot()
		await bot.handleUpdate(commandUpdate('start', 1, 'private', 1))
		await bot.handleUpdate(commandUpdate('start', -100, 'supergroup', 1))
		await bot.handleUpdate({
			update_id: 2,
			message: {
				message_id: 11,
				date: 1700000000,
				chat: { id: -100, type: 'supergroup', title: 'Test' },
				from: { id: 1, is_bot: false, first_name: 'Alice' },
				new_chat_members: [
					{
						id: 999,
						is_bot: true,
						first_name: 'LifeBox',
						username: 'Lifebox_Robot'
					}
				]
			}
		})

		const sourceLink =
			'<a href="https://github.com/ExposedCat/lifebox-tg">Source code</a>'
		const expectedGroupText = `See your /mood.\nSee chat or global /board.\nConfigure bot in /settings.\n\n❄️ See your 2026 /wrapped\n\n${sourceLink}`

		expect(calls[0].payload.text).toBe(
			`See your /mood.\nSee global /board.\n\n❄️ See your 2026 /wrapped\n\n${sourceLink}`
		)
		expect(calls[0].payload.parse_mode).toBe('HTML')
		expect(calls[0].payload.link_preview_options).toEqual({
			is_disabled: true
		})
		expect(calls[1].payload.text).toBe(expectedGroupText)
		expect(calls[2].payload.text).toBe(expectedGroupText)
	})
})
