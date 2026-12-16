import { beforeEach, describe, expect, test } from 'bun:test'
import path from 'node:path'
import { I18n } from '@grammyjs/i18n'
import { Bot } from 'grammy'
import type { InputRichMessage, Update } from 'grammy/types'

import { APP_ENV } from '../config.ts'
import { connectToDb } from '../init/database.ts'
import {
	createGroupIfNotExists,
	getGroup
} from '../services/database/group.crud.ts'
import { createReplyWithTextFunc } from '../services/telegram/context.ts'
import type { CustomContext, Database } from '../types/index.ts'
import { settingsController } from './group-settings.ts'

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
			username: 'lifebox_test_bot',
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
		if (method === 'answerCallbackQuery') {
			return { ok: true, result: true } as never
		}
		return {
			ok: true,
			result: {
				message_id: 42,
				date: 1700000000,
				chat: { id: -100, type: 'supergroup', title: 'Test' }
			}
		} as never
	})

	bot.use(async (ctx, next) => {
		ctx.db = db
		ctx.text = createReplyWithTextFunc(ctx)
		await next()
	})
	bot.use(i18n.middleware())
	bot.use(settingsController)

	return { bot, calls }
}

function commandUpdate(chatId: number, userId: number, text: string): Update {
	return {
		update_id: 1,
		message: {
			message_id: 10,
			date: 1700000000,
			chat: { id: chatId, type: 'supergroup', title: 'Group' },
			from: {
				id: userId,
				is_bot: false,
				first_name: 'Member',
				language_code: 'en'
			},
			text,
			entities: [{ type: 'bot_command', offset: 0, length: text.length }]
		}
	}
}

function callbackUpdate(chatId: number, userId: number, data: string): Update {
	return {
		update_id: 2,
		callback_query: {
			id: 'cb-1',
			from: {
				id: userId,
				is_bot: false,
				first_name: 'Member',
				language_code: 'en'
			},
			chat_instance: 'ci-1',
			data,
			message: {
				message_id: 42,
				date: 1700000000,
				chat: { id: chatId, type: 'supergroup', title: 'Group' },
				rich_message: { blocks: [] }
			}
		}
	}
}

describe('/settings anonymous voting', () => {
	test('any group member can see and toggle Anonymous voting via menu and command', async () => {
		const memberId = APP_ENV.ADMIN_ID + 100
		await createGroupIfNotExists(db, -100)
		const { bot, calls } = await createTestBot()

		await bot.handleUpdate(commandUpdate(-100, memberId, '/settings'))
		const initial = calls[0].payload.rich_message as InputRichMessage
		expect(initial.html).toContain('Anonymous voting')
		expect(initial.html).toContain(`settings:av:on:${memberId}`)
		expect(initial.html).not.toContain('Daily polls')

		calls.length = 0
		await bot.handleUpdate(
			callbackUpdate(-100, memberId, `settings:av:on:${memberId}`)
		)
		expect(calls.map(c => c.method)).toEqual([
			'editMessageText',
			'answerCallbackQuery'
		])
		const updated = calls[0].payload.rich_message as InputRichMessage
		expect(updated.html).toContain(`settings:av:off:${memberId}`)
		expect((await getGroup(db, -100))?.settings.anonymousVoting).toBe(true)

		calls.length = 0
		await bot.handleUpdate(commandUpdate(-100, memberId, '/set_av_off'))
		expect((await getGroup(db, -100))?.settings.anonymousVoting).toBe(false)
		const turnedOff = calls[0].payload.rich_message as InputRichMessage
		expect(turnedOff.html).toContain(`settings:av:on:${memberId}`)
	})

	test('bot admin sees Anonymous voting alongside admin-only poll settings', async () => {
		await createGroupIfNotExists(db, -100)
		const { bot, calls } = await createTestBot()

		await bot.handleUpdate(commandUpdate(-100, APP_ENV.ADMIN_ID, '/settings'))
		const rich = calls[0].payload.rich_message as InputRichMessage
		expect(rich.html).toContain('Daily polls')
		expect(rich.html).toContain('Custom polls')
		expect(rich.html).toContain('Anonymous voting')
		expect(rich.html).toContain('Daily reminder')
	})
})
