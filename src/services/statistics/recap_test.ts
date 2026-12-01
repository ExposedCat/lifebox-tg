import { expect, test } from 'bun:test'
import { createHmac } from 'node:crypto'
import { startApi } from '../../init/api.ts'
import { connectToDb } from '../../init/database.ts'
import { updateUserDayRate } from '../database/user.crud.ts'

test('recap API serves the signed user, with one vote per Prague calendar date', async () => {
	const db = await connectToDb(':memory:')
	const token = 'fixture-token'
	const server = startApi(db, 0, token)
	try {
		const day = new Date('2025-03-30T00:00:00+01:00')
		await updateUserDayRate(db, 7, 'Seven', 'p1', 2, day)
		await updateUserDayRate(db, 7, 'Seven', 'p2', 1, day)
		await updateUserDayRate(db, 8, 'Eight', 'p1', -1, day)
		const sign = (age: number) => {
			const fields = new URLSearchParams({
				auth_date: String(Math.floor(Date.now() / 1000) - age),
				user: '{"id":7}'
			})
			const check = Array.from(fields, ([k, v]) => k + '=' + v).join('\n')
			const secret = createHmac('sha256', 'WebAppData').update(token).digest()
			fields.set(
				'hash',
				createHmac('sha256', secret).update(check).digest('hex')
			)
			return fields.toString()
		}
		const request = (body: string) =>
			fetch(new URL('/api/recap?user_id=8', server.url), {
				method: 'POST',
				body
			})
		const signed = sign(0)
		const response = await request(signed)
		expect(response.status).toBe(200)
		const data = (await response.json()) as { days: (number | null)[] }
		expect(data.days.filter(v => v !== null)).toEqual([1])
		expect(data.days[88]).toBe(1)
		for (const invalid of [
			'',
			signed.replace('%3A7', '%3A8'),
			signed + '&user=8',
			sign(7200)
		])
			expect((await request(invalid)).status).toBe(401)
		expect(
			(await fetch(new URL('/?user_id=8', server.url))).headers.get(
				'content-type'
			)
		).toContain('text/html')
	} finally {
		await server.stop(true)
		await db.destroy()
	}
})
