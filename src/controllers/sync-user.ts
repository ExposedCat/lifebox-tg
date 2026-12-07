import { Composer } from 'grammy'

import { isAdmin } from '../config.ts'
import { isHumanUser } from '../helpers/telegram.ts'
import { createUserIfNotExists } from '../services/index.ts'
import type { CustomContext } from '../types/index.ts'

const controller = new Composer<CustomContext>()
controller.chatType(['supergroup', 'group']).command('sync', async ctx => {
	if (!isAdmin(ctx.from.id)) {
		return
	}

	const target = ctx.message.reply_to_message?.from
	if (!isHumanUser(target)) {
		await ctx.reply('Reply to a user message with /sync.')
		return
	}

	await createUserIfNotExists(
		ctx.db,
		target.id,
		target.first_name,
		ctx.chat.id,
		target.username ?? null
	)
	await ctx.reply(`Synced ${target.first_name}.`)
})

export { controller }
