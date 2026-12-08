import { Composer } from 'grammy'

import type { CustomContext } from '../types/index.ts'
import { startTemplateData } from './start.ts'

const controller = new Composer<CustomContext>()
controller
	.chatType(['supergroup', 'group'])
	.on('msg:new_chat_members:me', async ctx => {
		await ctx.text('state.startedGroup', startTemplateData())
	})

export { controller }
