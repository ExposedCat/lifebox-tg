import { createHmac, timingSafeEqual } from 'node:crypto'

export function verifiedUser(
	initData: string,
	token: string,
	now = Date.now()
) {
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
		const id = JSON.parse(fields.get('user') ?? 'null')?.id
		return typeof id === 'number' && Number.isSafeInteger(id) && id > 0
			? id
			: null
	} catch {
		return null
	}
}
