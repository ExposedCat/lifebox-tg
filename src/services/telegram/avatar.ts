import type { Database } from '../../types/index.ts'
import { storedPhotoUrl } from '../statistics/mood-mate.ts'

type Avatar = { body: ArrayBuffer; type: string }
const DAY = 864e5
const cache = new Map<number, { at: number; avatar: Avatar | null }>()

async function download(url: string): Promise<Avatar | null> {
	const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
	const type = response.headers.get('content-type') ?? 'image/jpeg'
	if (!response.ok || !type.startsWith('image/')) return null
	return { body: await response.arrayBuffer(), type }
}

async function fromBot(token: string, userId: number) {
	const api = async (method: string, query: Record<string, string>) => {
		const response = await fetch(
			`https://api.telegram.org/bot${token}/${method}?${new URLSearchParams(query)}`,
			{ signal: AbortSignal.timeout(8000) }
		)
		const data = (await response.json()) as { ok: boolean; result?: never }
		return data.ok ? data.result : null
	}
	const photos = (await api('getUserProfilePhotos', {
		user_id: String(userId),
		limit: '1'
	})) as { photos: { file_id: string; width: number }[][] } | null
	const sizes = photos?.photos[0]
	if (!sizes?.length) return null
	// The smallest size that still looks sharp at 2× on a phone.
	const size =
		[...sizes].sort((a, b) => a.width - b.width).find(s => s.width >= 160) ??
		sizes[sizes.length - 1]
	const file = (await api('getFile', { file_id: size.file_id })) as {
		file_path?: string
	} | null
	return file?.file_path
		? download(`https://api.telegram.org/file/bot${token}/${file.file_path}`)
		: null
}

/**
 * A user's profile photo: the link they shared when opening the mini app, or
 * the bot's view of their profile. Null when neither is available, e.g. the
 * bot has never met them or their privacy settings hide the photo. Cached for
 * a day either way.
 */
export async function userAvatar(
	database: Database,
	token: string,
	userId: number
): Promise<Avatar | null> {
	const hit = cache.get(userId)
	if (hit && Date.now() - hit.at < DAY) return hit.avatar
	let avatar: Avatar | null = null
	try {
		const stored = await storedPhotoUrl(database, userId)
		avatar =
			(stored ? await download(stored) : null) ?? (await fromBot(token, userId))
	} catch {
		avatar = null
	}
	cache.set(userId, { at: Date.now(), avatar })
	return avatar
}
