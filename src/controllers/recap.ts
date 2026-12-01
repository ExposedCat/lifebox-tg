import { Composer } from 'grammy'

import { WRAPPED_YEAR, hasWrappedVotes } from '../services/statistics/recap.ts'
import type { CustomContext } from '../types/index.ts'

// The Wrapped itself lives in the mini app, which reads the recap from the API.
const recapController = new Composer<CustomContext>()
recapController
	.chatType(['supergroup', 'group', 'private'])
	.command('wrapped', async ctx => {
		if (!(await hasWrappedVotes(ctx.db, ctx.from.id))) {
			await ctx.text('state.wrappedEmpty', { year: WRAPPED_YEAR })
			return
		}
		await ctx.text(
			'state.wrapped',
			{ year: WRAPPED_YEAR },
			{
				link_preview_options: {
					is_disabled: false,
					prefer_large_media: true,
					show_above_text: true
				}
			}
		)
	})

export { recapController }
