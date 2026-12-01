import { Composer } from 'grammy'

import { escapeHtml } from '../helpers/html.ts'

import type { CustomContext } from '../types/index.ts'

const controller = new Composer<CustomContext>()
controller.command('start', async ctx => {
	await ctx.text('state.started', {
		username: escapeHtml(ctx.from?.username || ctx.from?.first_name || '')
	})
})

export { controller }
