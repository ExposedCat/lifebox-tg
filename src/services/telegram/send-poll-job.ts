import { setTimeout } from 'node:timers/promises'
import type { I18n } from '@grammyjs/i18n'
import { type Api, GrammyError } from 'grammy'
import type { InputPollOption } from 'grammy/types'
import cron from 'node-schedule'

import { APP_ENV, WRAPPED_URL } from '../../config.ts'
import { POLL_TIME_ZONE, pollCalendar } from '../../helpers/calendar.ts'
import { escapeHtml } from '../../helpers/html.ts'
import type { Database, Group } from '../../types/index.ts'
import { TelegramApiError } from '../../types/index.ts'
import { fetchGroups } from '../database/group.crud.ts'
import { createPoll, getDailyPoll } from '../database/poll.ts'
import { getUserNames } from '../database/user.names.ts'

const WORD_JOINER = '⁠'
const INITIAL_POLL_ATTEMPTS = 10
const SEND_ATTEMPTS = 6
const WRAPPED_DESCRIPTION = `<a href="${WRAPPED_URL}">Wrapped 2026</a>`

const t = (i18n: I18n, key: string, data?: Record<string, unknown>) =>
	i18n.t(APP_ENV.POLL_LANG, key, data)

function pollOption(
	number: string,
	label: string,
	customEmojiId: string
): InputPollOption {
	return {
		text: `${number} ▫️ · ${label}`,
		text_entities: [
			{
				type: 'custom_emoji',
				offset: number.length + 1,
				length: 2,
				custom_emoji_id: customEmojiId
			}
		]
	}
}

export async function sendDailyPoll(args: {
	api: Api
	i18n: I18n
	chatId: number | string
	description?: string
	signal?: AbortSignal
}) {
	const { api, i18n, chatId, description } = args
	const pollDescription = description
		? `${escapeHtml(description)}\n${WRAPPED_DESCRIPTION}`
		: WRAPPED_DESCRIPTION
	const { poll, message_id: messageId } = await api.sendPoll(
		chatId,
		t(i18n, 'poll.question'),
		[
			pollOption('+2', 'best ever', '6334732769079330250'),
			pollOption('+1', 'great', '6334334234768967026'),
			pollOption(`${WORD_JOINER}  0`, 'usual', '6334831862564783755'),
			pollOption('-1', 'bad', '6334458694331270658'),
			pollOption('-2', 'worst possible', '6334676346093963090')
		],
		{
			is_anonymous: false,
			description: pollDescription,
			description_parse_mode: 'HTML'
		},
		// grammY types this as the Node polyfill, but accepts native signals at runtime.
		args.signal as Parameters<Api['sendPoll']>[4]
	)
	return { pollId: poll.id, messageId }
}

// Telegram intermittently answers "chat not found" for chats that exist, so
// only that error is worth retrying.
function isChatNotFoundError(error: unknown) {
	if (
		error instanceof GrammyError &&
		error.description === TelegramApiError.CHAT_NOT_FOUND
	) {
		return true
	}
	console.warn(
		"Job | Can't post poll:",
		error instanceof GrammyError ? error.description : error
	)
	return false
}

export async function resendPoll(args: {
	database: Database
	group: Group
	api: Api
	i18n: I18n
	messageId: number
	firstGroupId: number
}) {
	const { database, api, i18n, group, firstGroupId, messageId } = args
	if (group.isChannel) {
		await api.sendMessage(group.groupId, t(i18n, 'poll.channelQuestion'), {
			parse_mode: 'HTML',
			reply_markup: {
				inline_keyboard: [
					[
						{
							text: t(i18n, 'button.channelAction'),
							url: `https://t.me/${APP_ENV.PUBLIC_POLLS_CHAT_NAME}/${messageId}`
						}
					]
				]
			}
		})
		return
	}

	await api.forwardMessage(group.groupId, firstGroupId, messageId)
	await sendRemindersSafely(database, api, i18n, group)
}

async function sendRemindersSafely(
	database: Database,
	api: Api,
	i18n: I18n,
	group: Group
) {
	try {
		await sendReminders(database, api, i18n, group)
	} catch (error) {
		console.warn(
			`Job | Poll delivered but reminder failed for ${group.groupId}:`,
			error
		)
	}
}

async function sendReminders(
	database: Database,
	api: Api,
	i18n: I18n,
	group: Group
) {
	const { tagUsers } = group.settings
	if (tagUsers.length === 0) return

	const names = await getUserNames(
		database,
		tagUsers.map(user => user.userId)
	)
	const users = tagUsers
		.map(user =>
			t(i18n, 'partial.userTag', {
				id: user.userId,
				name: escapeHtml(names[user.userId] || APP_ENV.UNNAMED)
			})
		)
		.join(', ')
	await api.sendMessage(group.groupId, t(i18n, 'job.reminder', { users }), {
		parse_mode: 'HTML'
	})
}

/** Posts today's poll to the public chat once; returns its message ID. */
async function initializePoll(api: Api, i18n: I18n, database: Database) {
	const day = pollCalendar(new Date()).startOf('day')
	const date = day.toJSDate()
	const nextDay = day.plus({ days: 1 }).toJSDate()
	const key = date.getTime()
	for (;;) {
		const existing = await getDailyPoll(database, date, nextDay)
		if (existing?.messageId) return existing.messageId

		const now = Date.now()
		const expires = now + 120_000
		const claim = await database
			.insertInto('daily_poll_claims')
			.values({ date: key, expires_at: expires })
			.onConflict(conflict =>
				conflict
					.column('date')
					.doUpdateSet({ expires_at: expires })
					.where('daily_poll_claims.expires_at', '<=', now)
			)
			.returning('date')
			.executeTakeFirst()
		if (!claim) {
			await setTimeout(250)
			continue
		}
		try {
			// A previous owner may have completed between the lookup and the claim.
			const published = await getDailyPoll(database, date, nextDay)
			if (published?.messageId) return published.messageId
			return await publishDailyPoll(api, i18n, database, date)
		} finally {
			await database
				.deleteFrom('daily_poll_claims')
				.where('date', '=', key)
				.where('expires_at', '=', expires)
				.execute()
		}
	}
}

async function publishDailyPoll(
	api: Api,
	i18n: I18n,
	database: Database,
	date: Date
) {
	const signal = AbortSignal.timeout(60_000)
	for (let attempt = 1; attempt <= INITIAL_POLL_ATTEMPTS; attempt++) {
		let sent: Awaited<ReturnType<typeof sendDailyPoll>>
		try {
			sent = await sendDailyPoll({
				api,
				i18n,
				chatId: APP_ENV.PUBLIC_POLLS_CHAT_ID,
				signal
			})
		} catch (error) {
			if (!isChatNotFoundError(error) || signal.aborted) return null
			if (attempt < INITIAL_POLL_ATTEMPTS) await setTimeout(1_000)
			continue
		}
		await createPoll(database, { ...sent, date })
		return sent.messageId
	}
	console.error(
		"Job | Can't initiate poll job: something is wrong with first chat"
	)
	return null
}

async function sendAnonymousPoll(
	api: Api,
	i18n: I18n,
	database: Database,
	group: Group
) {
	const date = pollCalendar(new Date()).startOf('day').toJSDate()
	for (let attempt = 1; attempt <= SEND_ATTEMPTS; attempt++) {
		try {
			const sent = await sendDailyPoll({
				api,
				i18n,
				chatId: group.groupId,
				description: t(i18n, 'poll.privateDescription')
			})
			await createPoll(database, { ...sent, date, groupId: group.groupId })
			await sendRemindersSafely(database, api, i18n, group)
			return true
		} catch (error) {
			if (!isChatNotFoundError(error)) return false
		}
	}
	console.error(
		`Job | Can't post poll to ${group.groupId}: chat not found after ${SEND_ATTEMPTS} attempts`
	)
	return false
}

/** Delivers today's poll to one group; resolves to whether it was delivered. */
export async function sendPoll(
	api: Api,
	i18n: I18n,
	database: Database,
	group: Group,
	pollMessageId?: number
) {
	if (group.settings.anonymousVoting && !group.isChannel) {
		return sendAnonymousPoll(api, i18n, database, group)
	}

	const messageId = pollMessageId ?? (await initializePoll(api, i18n, database))
	if (!messageId) {
		console.error("Job | Can't post poll: today's poll is unavailable")
		return false
	}

	for (let attempt = 1; attempt <= SEND_ATTEMPTS; attempt++) {
		try {
			await resendPoll({
				database,
				api,
				i18n,
				group,
				firstGroupId: APP_ENV.PUBLIC_POLLS_CHAT_ID,
				messageId
			})
			return true
		} catch (error) {
			if (!isChatNotFoundError(error)) return false
		}
	}
	console.error(
		`Job | Can't post poll to ${group.groupId}: chat not found after ${SEND_ATTEMPTS} attempts`
	)
	return false
}

// The API throttler paces these sends, so groups are processed back-to-back.
export async function populatePoll(api: Api, i18n: I18n, database: Database) {
	let totalGroups = 0
	let success = 0
	const messageId = await initializePoll(api, i18n, database)
	for (const group of await fetchGroups(database)) {
		if (
			group.groupId === APP_ENV.PUBLIC_POLLS_CHAT_ID ||
			!group.settings.receiveDailyPolls
		) {
			continue
		}
		if (!group.settings.anonymousVoting && messageId === null) {
			continue
		}
		totalGroups += 1
		if (await sendPoll(api, i18n, database, group, messageId ?? undefined)) {
			success += 1
		}
	}
	return { totalGroups, success }
}

export function startSendPollJob(api: Api, i18n: I18n, database: Database) {
	return cron.scheduleJob(
		{ rule: APP_ENV.POLL_TIME, tz: POLL_TIME_ZONE },
		async () => {
			try {
				const { totalGroups, success } = await populatePoll(api, i18n, database)
				console.info(`Job | Poll sent to ${success}/${totalGroups} groups`)
			} catch (error) {
				console.error('Job | Daily poll failed:', error)
			}
		}
	)
}
