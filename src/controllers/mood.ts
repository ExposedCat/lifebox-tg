import { Composer, InlineKeyboard, InputFile } from 'grammy'

import { generateChart } from '../services/charts.ts'
import { fetchUserRatesGraph } from '../services/index.ts'
import type { CustomContext } from '../types/index.ts'

export function createMoodController(renderChart = generateChart) {
	const controller = new Composer<CustomContext>()
	controller
		.chatType(['supergroup', 'group', 'private'])
		.command('mood', async ctx => {
			const { userDatasets, averagePoints } = await fetchUserRatesGraph({
				database: ctx.db,
				userIds: [ctx.from.id],
				mode: 'halfYear'
			})
			if (!userDatasets[0]?.points.length) {
				await ctx.text('state.moodEmpty')
				return
			}
			const chart = await renderChart(userDatasets, averagePoints)
			const extra =
				ctx.chat.type === 'private'
					? undefined
					: {
							reply_markup: new InlineKeyboard().text(
								ctx.i18n.t('button.compare'),
								`compare_${ctx.from.id}`
							)
						}
			await ctx.replyWithPhoto(new InputFile(chart, 'mood.jpg'), extra)
		})
	return controller
}

const controller = createMoodController()

export { controller }
