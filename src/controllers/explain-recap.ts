import { Composer } from 'grammy'

import type { CustomContext } from '../types/index.ts'

const explainRecapController = new Composer<CustomContext>()
explainRecapController
	.chatType(['supergroup', 'group', 'private'])
	.command('explain', async ctx => {
		await ctx.text('state.wrappedExplanation')
	})

export { explainRecapController }
