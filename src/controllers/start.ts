import { Composer } from 'grammy'

import { wrappedYear } from '../services/statistics/recap.ts'
import type { CustomContext } from '../types/index.ts'

const SOURCE_CODE_URL = 'https://github.com/ExposedCat/lifebox-tg'

function startTemplateData() {
	return { year: wrappedYear(), sourceCodeUrl: SOURCE_CODE_URL }
}

const controller = new Composer<CustomContext>()
controller.command('start', async ctx => {
	await ctx.text(
		ctx.chat.type === 'private' ? 'state.startedPrivate' : 'state.startedGroup',
		startTemplateData()
	)
})

export { controller, startTemplateData }
