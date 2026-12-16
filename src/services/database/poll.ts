import type { Database, DatabaseSchema, Poll } from '../../types/index.ts'

function mapPoll(poll: DatabaseSchema['polls']): Poll {
	return {
		pollId: poll.poll_id,
		messageId: poll.message_id ?? undefined,
		date: new Date(poll.date),
		groupId: poll.group_id ?? undefined
	}
}

export async function getPoll(
	database: Database,
	pollId: string
): Promise<Poll | null> {
	const poll = await database
		.selectFrom('polls')
		.selectAll()
		.where('poll_id', '=', pollId)
		.executeTakeFirst()
	return poll ? mapPoll(poll) : null
}

export async function getDailyPoll(
	database: Database,
	since: Date,
	to: Date
): Promise<Poll | null> {
	const poll = await database
		.selectFrom('polls')
		.selectAll()
		.where('date', '>=', since.getTime())
		.where('date', '<', to.getTime())
		.where('message_id', '>', 0)
		.where('group_id', 'is', null)
		.orderBy('message_id')
		.limit(1)
		.executeTakeFirst()
	return poll ? mapPoll(poll) : null
}

export async function createPoll(database: Database, poll: Poll) {
	await database
		.insertInto('polls')
		.values({
			poll_id: poll.pollId,
			message_id: poll.messageId ?? null,
			date: poll.date.getTime(),
			group_id: poll.groupId ?? null
		})
		.execute()
}
