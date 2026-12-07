import { Composer } from 'grammy'

import { wrappedYear } from '../services/statistics/recap.ts'
import type { CustomContext } from '../types/index.ts'

const controller = new Composer<CustomContext>()
controller.command('start', async ctx => {
	await ctx.text(
		ctx.chat.type === 'private' ? 'state.startedPrivate' : 'state.startedGroup',
		{ year: wrappedYear() }
	)
})

export { controller }
