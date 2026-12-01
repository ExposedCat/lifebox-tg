import { Composer } from 'grammy'

import { escapeHtml } from '../helpers/html.ts'

import type { CustomContext } from '../types/index.ts'

const controller = new Composer<CustomContext>()
controller
	.chatType(['supergroup', 'group'])
	.on('msg:new_chat_members:me', async ctx => {
		await ctx.text('state.started', {
			username: escapeHtml(ctx.from.username || ctx.from.first_name)
		})
	})

export { controller }
