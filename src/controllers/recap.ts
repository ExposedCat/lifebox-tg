import { Composer } from 'grammy'

import {
	getsBoardEntrance,
	hasWrappedVotes,
	wrappedYear
} from '../services/statistics/recap.ts'
import type { CustomContext } from '../types/index.ts'

const WRAPPED_URL = 'https://t.me/Lifebox_Robot/wrapped26'

// The Wrapped itself lives in the mini app, which reads the recap from the API.
const recapController = new Composer<CustomContext>()
recapController
	.chatType(['supergroup', 'group', 'private'])
	.command('wrapped', async ctx => {
		const year = wrappedYear()
		if (
			!(await hasWrappedVotes(ctx.db, ctx.from.id, year)) &&
			!(await getsBoardEntrance(ctx.db, ctx.from.id))
		) {
			await ctx.text('state.wrappedEmpty', { year })
			return
		}
		await ctx.reply(`<a href="${WRAPPED_URL}">\u200b</a>`, {
			parse_mode: 'HTML',
			link_preview_options: {
				url: WRAPPED_URL,
				prefer_large_media: true,
				show_above_text: true
			}
		})
	})

export { recapController }
