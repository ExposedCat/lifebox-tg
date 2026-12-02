import { createHmac, timingSafeEqual } from 'node:crypto'

/** The signed user's id, or null when the init data isn't genuine and fresh. */
export function verifiedUser(
	initData: string,
	token: string,
	now = Date.now()
) {
	return verifiedProfile(initData, token, now)?.id ?? null
}

/** The signed user's id and, when Telegram shares it, their photo link. */
export function verifiedProfile(
	initData: string,
	token: string,
	now = Date.now()
): { id: number; photoUrl: string | null } | null {
	const fields = new URLSearchParams(initData)
	const hash = fields.get('hash')
	if (
		!hash ||
		!/^[a-f0-9]{64}$/.test(hash) ||
		new Set(fields.keys()).size !== fields.size
	)
		return null
	fields.delete('hash')
	fields.sort()
	const message = Array.from(fields, ([key, value]) => `${key}=${value}`).join(
		'\n'
	)
	const secret = createHmac('sha256', 'WebAppData').update(token).digest()
	const signature = createHmac('sha256', secret).update(message).digest()
	if (!timingSafeEqual(signature, Buffer.from(hash, 'hex'))) return null
	const authTime = Number(fields.get('auth_date'))
	const age = now / 1000 - authTime
	if (!Number.isSafeInteger(authTime) || age < -30 || age > 3600) return null
	try {
		const user = JSON.parse(fields.get('user') ?? 'null')
		const id = user?.id
		if (!(typeof id === 'number' && Number.isSafeInteger(id) && id > 0))
			return null
		const photo = user.photo_url
		const photoUrl =
			typeof photo === 'string' && /^https:\/\/t\.me\/i\/userpic\//.test(photo)
				? photo
				: null
		return { id, photoUrl }
	} catch {
		return null
	}
}
