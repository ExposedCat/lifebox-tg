import { Composer } from 'grammy'

import { isHumanUser } from '../helpers/telegram.ts'
import { ensureAnonymousNames } from '../services/database/anonymous.ts'
import { getPoll } from '../services/database/poll.ts'
import { updateUserDayRate } from '../services/index.ts'
import type { CustomContext } from '../types/index.ts'

const controller = new Composer<CustomContext>()
controller.on('poll_answer', async ctx => {
	const {
		user,
		voter_chat: voterChat,
		poll_id: pollId,
		option_ids: options
	} = ctx.pollAnswer
	if (voterChat || !isHumanUser(user)) return
	if (options.length === 0) {
		await ctx.db
			.deleteFrom('day_rates')
			.where('user_id', '=', user.id)
			.where('poll_id', '=', pollId)
			.execute()
		return
	}
	const value = [2, 1, 0, -1, -2][options[0]]
	if (value === undefined) return
	const poll = await getPoll(ctx.db, pollId)
	if (poll) {
		await updateUserDayRate(
			ctx.db,
			user.id,
			user.first_name,
			pollId,
			value,
			poll.date,
			user.username ?? null
		)
		if (poll.groupId !== undefined) {
			await ensureAnonymousNames(ctx.db, [user.id])
		}
	}
})

export { controller }
