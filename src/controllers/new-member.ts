import { Composer } from 'grammy'

import { wrappedYear } from '../services/statistics/recap.ts'
import type { CustomContext } from '../types/index.ts'

const controller = new Composer<CustomContext>()
controller
	.chatType(['supergroup', 'group'])
	.on('msg:new_chat_members:me', async ctx => {
		await ctx.text('state.startedGroup', { year: wrappedYear() })
	})

export { controller }
