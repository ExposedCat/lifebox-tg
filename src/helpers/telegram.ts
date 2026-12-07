import type { User } from 'grammy/types'

/** Telegram system accounts representing channels, anonymous admins, or linked-channel forwards. */
export const SERVICE_ACCOUNT_IDS = [136817688, 777000, 1087968824] as const

const SERVICE_ACCOUNTS = new Set<number>(SERVICE_ACCOUNT_IDS)

export function isHumanUser(user: User | undefined): user is User {
	return Boolean(user && !user.is_bot && !SERVICE_ACCOUNTS.has(user.id))
}
