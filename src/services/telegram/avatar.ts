import type { Database } from '../../types/index.ts'
import { storedPhotoUrl } from '../statistics/mood-mate.ts'

type Avatar = { body: ArrayBuffer; type: string }
const PHOTO_TTL = 864e5
const MISSING_TTL = 5 * 60e3
const cache = new Map<
	number,
	{
		url: string | null
		expires: number
		avatar: Promise<Avatar | null>
	}
>()

function imageTypeForPath(path: string): string {
	const lower = path.toLowerCase()
	if (lower.endsWith('.png')) return 'image/png'
	if (lower.endsWith('.webp')) return 'image/webp'
	if (lower.endsWith('.gif')) return 'image/gif'
	return 'image/jpeg'
}

async function download(
	url: string,
	fallbackType: string | null = null
): Promise<Avatar | null> {
	const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
	if (!response.ok) return null
	const header = response.headers.get('content-type')?.split(';')[0]?.trim()
	const type = header?.startsWith('image/')
		? header
		: header === 'application/octet-stream' || !header
			? fallbackType
			: null
	if (!type) return null
	const body = await response.arrayBuffer()
	return body.byteLength ? { body, type } : null
}

async function fromBot(token: string, userId: number) {
	const api = async <T>(method: string, query: Record<string, string>) => {
		const response = await fetch(
			`https://api.telegram.org/bot${token}/${method}?${new URLSearchParams(query)}`,
			{ signal: AbortSignal.timeout(8000) }
		)
		if (!response.ok) return null
		const data = (await response.json()) as { ok: boolean; result?: T }
		return data.ok ? (data.result ?? null) : null
	}
	const photos = await api<{ photos: { file_id: string; width: number }[][] }>(
		'getUserProfilePhotos',
		{
			user_id: String(userId),
			limit: '1'
		}
	)
	const sizes = photos?.photos[0]
	if (!sizes?.length) return null
	// The smallest size that still looks sharp at 2× on a phone.
	const ordered = sizes.toSorted((a, b) => a.width - b.width)
	const size = ordered.find(s => s.width >= 160) ?? ordered[ordered.length - 1]
	const file = await api<{ file_path?: string }>('getFile', {
		file_id: size.file_id
	})
	return file?.file_path
		? download(
				`https://api.telegram.org/file/bot${token}/${file.file_path}`,
				imageTypeForPath(file.file_path)
			)
		: null
}

async function loadAvatar(token: string, userId: number, url: string | null) {
	const shared = url ? await download(url).catch(() => null) : null
	if (shared && !shared.type.startsWith('image/svg+xml')) return shared
	// Telegram can provide an SVG placeholder even when the bot can see a photo.
	return (await fromBot(token, userId).catch(() => null)) ?? shared
}

/** Uses the current or remembered Telegram link and the bot's profile access. */
export async function userAvatar(
	database: Database,
	token: string,
	userId: number,
	photoUrl: string | null = null
): Promise<Avatar | null> {
	const url = photoUrl ?? (await storedPhotoUrl(database, userId))
	const hit = cache.get(userId)
	if (hit?.url === url && hit.expires > Date.now()) return hit.avatar
	const entry = {
		url,
		expires: Infinity,
		avatar: loadAvatar(token, userId, url)
	}
	cache.set(userId, entry)
	const avatar = await entry.avatar
	entry.expires = Date.now() + (avatar ? PHOTO_TTL : MISSING_TTL)
	return avatar
}
