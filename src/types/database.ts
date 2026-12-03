import type { Kysely } from 'kysely'

type Group = {
	groupId: number
	isChannel: boolean
	settings: {
		tagUsers: { userId: number }[]
		receiveCustomPolls: boolean
		receiveDailyPolls: boolean
	}
}

type Poll = {
	pollId: string
	messageId?: number
	date: Date
}

type DayRate = {
	pollId: string
	date: Date
	value: number
}

type DatabaseSchema = {
	users: {
		user_id: number
		name: string | null
		username: string | null
	}
	user_groups: {
		user_id: number
		group_index: number
		group_id: number
	}
	day_rates: {
		user_id: number
		rate_index: number
		poll_id: string
		date: number | null
		value: number | null
	}
	groups: {
		group_id: number
		is_channel: number
		receive_custom_polls: number
		receive_daily_polls: number
	}
	group_tag_users: {
		group_id: number
		user_index: number
		user_id: number
	}
	daily_poll_claims: { date: number; expires_at: number }
	polls: {
		poll_id: string
		message_id: number | null
		date: number
	}
	wrapped_profiles: {
		user_id: number
		photo_url: string | null
	}
}

enum ValueState {
	Low = 'low',
	Normal = 'normal',
	High = 'high'
}

type UserProfile = {
	name?: string
	lifeQuality: number
}

type Database = Kysely<DatabaseSchema>

export type { Group, Poll, UserProfile, Database, DatabaseSchema, DayRate }
export { ValueState }
