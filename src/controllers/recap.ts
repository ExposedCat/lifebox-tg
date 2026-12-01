import { Composer, InlineKeyboard } from 'grammy'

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
		const year = WRAPPED_YEAR
		const label = ctx.i18n.t('state.wrapped', { year })
		const keyboard = new InlineKeyboard()
		if (ctx.chat.type === 'private') {
			keyboard.webApp(label, 'https://lifebox.mercat-pumpkinseed.ts.net/')
		} else {
			keyboard.url(label, `https://t.me/${ctx.me.username}?startapp`)
		}
		await ctx.reply(`LifeBox Wrapped · ${year}`, { reply_markup: keyboard })
	})

export { recapController }
