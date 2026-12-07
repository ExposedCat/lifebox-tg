import { beforeEach, describe, expect, test } from 'bun:test'
import path from 'node:path'
import { I18n } from '@grammyjs/i18n'
import { Bot } from 'grammy'
import type { InputRichMessage, Update } from 'grammy/types'

import { connectToDb } from '../init/database.ts'
import {
	createUserIfNotExists,
	updateUserDayRate
} from '../services/database/user.crud.ts'
import type { CustomContext, Database } from '../types/index.ts'
import { createBoardsController } from './boards.ts'

type ApiCall = {
	method: string
	payload: Record<string, unknown>
}

let db: Database

beforeEach(async () => {
	db = await connectToDb(':memory:')
})

async function seedRatedUser(
	userId: number,
	name: string,
	groupId: number,
	value: number
) {
	await createUserIfNotExists(db, userId, name, groupId)
	const today = new Date()
	for (let i = 0; i < 10; i++) {
		const date = new Date(today)
		date.setDate(today.getDate() - i)
		await updateUserDayRate(
			db,
			userId,
			name,
			`poll-${userId}-${i}`,
			value,
			date
		)
	}
}

async function createTestBot() {
	const calls: ApiCall[] = []
	const renderedColumns: {
		title: string
		entries: { name: string; average: number }[]
	}[][] = []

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
		await next()
	})
	bot.use(i18n.middleware())
	bot.use(
		createBoardsController(async columns => {
			renderedColumns.push(columns)
			return Buffer.from('png-bytes')
		})
	)

	return { bot, calls, renderedColumns }
}

function commandUpdate(
	chatId: number,
	chatType: 'private' | 'supergroup'
): Update {
	return {
		update_id: 1,
		message: {
			message_id: 10,
			date: 1700000000,
			chat:
				chatType === 'private'
					? { id: chatId, type: 'private', first_name: 'User' }
					: { id: chatId, type: 'supergroup', title: 'Group' },
			from: { id: 1, is_bot: false, first_name: 'User', language_code: 'en' },
			text: '/board',
			entities: [{ type: 'bot_command', offset: 0, length: 6 }]
		}
	}
}

function callbackUpdate(chatId: number, data: string): Update {
	return {
		update_id: 2,
		callback_query: {
			id: 'cb-1',
			from: { id: 1, is_bot: false, first_name: 'User', language_code: 'en' },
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

describe('/board controller', () => {
	test('sends one rich message with chat board and side-by-side Chat/Global buttons in groups', async () => {
		await seedRatedUser(1, 'Alice', -100, 1)
		await seedRatedUser(2, 'Bob', -200, -1)

		const { bot, calls, renderedColumns } = await createTestBot()
		await bot.handleUpdate(commandUpdate(-100, 'supergroup'))

		expect(calls).toHaveLength(1)
		expect(calls[0].method).toBe('sendRichMessage')
		const rich = calls[0].payload.rich_message as InputRichMessage
		expect(rich.blocks).toHaveLength(2)
		expect(rich.blocks?.[0].type).toBe('photo')
		expect(rich.blocks?.[1]).toEqual({
			type: 'buttons',
			buttons: [
				{ text: 'Chat', style: 'primary', callback_data: 'board:active' },
				{ text: 'Global', callback_data: 'board:global' }
			]
		})
		expect(renderedColumns[0].map(col => col.title)).toEqual([
			'Happiest',
			'Saddest'
		])
		expect(renderedColumns[0][0].entries).toEqual([
			{ name: 'Alice', average: 1 }
		])
	})

	test('switches between Global and Chat in place and ignores active button clicks', async () => {
		await seedRatedUser(1, 'Alice', -100, 1)
		await seedRatedUser(2, 'Bob', -200, -1)

		const { bot, calls, renderedColumns } = await createTestBot()

		await bot.handleUpdate(callbackUpdate(-100, 'board:global'))
		expect(calls.map(call => call.method)).toEqual([
			'editMessageText',
			'answerCallbackQuery'
		])
		const globalRich = calls[0].payload.rich_message as InputRichMessage
		expect(globalRich.blocks?.[0].type).toBe('photo')
		expect(globalRich.blocks?.[1]).toEqual({
			type: 'buttons',
			buttons: [
				{ text: 'Chat', callback_data: 'board:chat' },
				{ text: 'Global', style: 'primary', callback_data: 'board:active' }
			]
		})
		// Ten votes each are pulled towards everyone's pooled mood (0 here) by
		// 30 votes' worth: ±10 / 40.
		expect(renderedColumns[0][0].entries).toEqual([
			{ name: 'Alice', average: 0.25 },
			{ name: 'Bob', average: -0.25 }
		])

		calls.length = 0
		await bot.handleUpdate(callbackUpdate(-100, 'board:active'))
		expect(calls.map(call => call.method)).toEqual(['answerCallbackQuery'])
		expect(renderedColumns).toHaveLength(1)

		calls.length = 0
		await bot.handleUpdate(callbackUpdate(-100, 'board:chat'))
		expect(calls.map(call => call.method)).toEqual([
			'editMessageText',
			'answerCallbackQuery'
		])
		const chatRich = calls[0].payload.rich_message as InputRichMessage
		expect(chatRich.blocks?.[1]).toEqual({
			type: 'buttons',
			buttons: [
				{ text: 'Chat', style: 'primary', callback_data: 'board:active' },
				{ text: 'Global', callback_data: 'board:global' }
			]
		})
		expect(renderedColumns[1][0].entries).toEqual([
			{ name: 'Alice', average: 1 }
		])
	})

	test('keeps switcher buttons when the current group has no rated users', async () => {
		await seedRatedUser(2, 'Bob', -200, 1)

		const { bot, calls } = await createTestBot()
		await bot.handleUpdate(commandUpdate(-100, 'supergroup'))

		const rich = calls[0].payload.rich_message as InputRichMessage
		expect(rich.blocks).toEqual([
			{ type: 'paragraph', text: 'No rated users in this group yet.' },
			{
				type: 'buttons',
				buttons: [
					{ text: 'Chat', style: 'primary', callback_data: 'board:active' },
					{ text: 'Global', callback_data: 'board:global' }
				]
			}
		])
	})

	test('shows only the global board without switcher buttons in private chats', async () => {
		await seedRatedUser(2, 'Bob', -200, 1)

		const { bot, calls, renderedColumns } = await createTestBot()
		await bot.handleUpdate(commandUpdate(1, 'private'))

		expect(calls).toHaveLength(1)
		expect(calls[0].method).toBe('sendRichMessage')
		const rich = calls[0].payload.rich_message as InputRichMessage
		expect(rich.blocks).toHaveLength(1)
		expect(rich.blocks?.[0].type).toBe('photo')
		expect(renderedColumns[0][0].entries).toEqual([{ name: 'Bob', average: 1 }])
	})
})
