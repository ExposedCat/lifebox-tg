import { expect, test } from 'bun:test'
import { connectToDb } from '../../init/database.ts'
import { updateUserDayRate } from '../database/user.crud.ts'
import { getMoodMate, mateScore } from './mood-mate.ts'

const day = (i: number) => new Date(Date.UTC(2025, 0, 1 + i, 12))
async function rate(
	db: Awaited<ReturnType<typeof connectToDb>>,
	id: number,
	name: string,
	values: number[]
) {
	for (const [i, value] of values.entries())
		await updateUserDayRate(db, id, name, `p${i}`, value, day(i))
}

test('closeness on shared days outweighs a similar mix, and short overlaps are trusted less', () => {
	const year = (values: number[]) => new Map(values.map((v, i) => [i + 1, v]))
	const me = year([0, 1, -1, 0, 2, 0, -1, 0, 1, 0])
	const twin = mateScore(me, year([0, 1, -1, 0, 2, 0, -1, 0, 1, 0]))
	const shuffled = mateScore(me, year([1, 0, 0, -1, 0, 2, 0, -1, 0, 1]))
	expect(twin.score).toBeGreaterThan(shuffled.score)
	expect(twin.shared).toBe(10)
	// Perfect agreement over 10 days still sits below 1: 10 days earn a third of full trust.
	expect(twin.score).toBeLessThan(1)
	const apart = mateScore(me, new Map([[400, 0]]))
	expect(apart.shared).toBe(0)
})

test('the Mood Mate is the closest named regular; casual and nameless raters are never mates', async () => {
	const db = await connectToDb(':memory:')
	try {
		const now = new Date('2025-12-01T12:00:00Z')
		const mine = Array.from({ length: 20 }, (_, i) => [0, 1, -1, 0][i % 4])
		await rate(db, 1, 'Me', mine)
		await rate(db, 2, 'Twin', mine)
		await rate(
			db,
			3,
			'Opposite',
			mine.map(v => -v * 2)
		)
		await rate(db, 4, 'Casual', mine.slice(0, 5))
		await rate(db, 5, '', mine)
		await rate(db, 6, 'Channel', mine)
		const mate = await getMoodMate(db, 1, 2025, now)
		expect(mate?.name).toBe('Twin')
		expect(mate?.shared).toBe(20)
		expect(mate?.same).toBe(20)
		expect(mate?.bothBad).toBe(5)
		expect(mate?.mix).toEqual([0, 5, 10, 5, 0])
		expect(mate?.monthly[0]).toBe(0)
		// A casual rater still gets a mate, chosen among the regulars.
		expect((await getMoodMate(db, 4, 2025, now))?.name).toBe('Me')
		expect(await getMoodMate(db, 99, 2025, now)).toBeNull()
	} finally {
		await db.destroy()
	}
})

test('the recap API sends the mate without their id and remembers the viewer’s photo', async () => {
	const { createHmac } = await import('node:crypto')
	const { startApi } = await import('../../init/api.ts')
	const { setSystemTime } = await import('bun:test')
	const db = await connectToDb(':memory:')
	const token = 'fixture-token'
	const server = startApi(db, 0, token)
	try {
		setSystemTime(new Date('2025-12-01T12:00:00Z'))
		const mine = Array.from({ length: 20 }, (_, i) => [0, 1, -1, 0][i % 4])
		await rate(db, 1, 'Me', mine)
		await rate(db, 2, 'Twin', mine)
		const sign = (user: object) => {
			const fields = new URLSearchParams({
				auth_date: String(Math.floor(Date.now() / 1000)),
				user: JSON.stringify(user)
			})
			const check = Array.from(fields, ([k, v]) => `${k}=${v}`).join('\n')
			const secret = createHmac('sha256', 'WebAppData').update(token).digest()
			fields.set(
				'hash',
				createHmac('sha256', secret).update(check).digest('hex')
			)
			return fields.toString()
		}
		const photo = 'https://t.me/i/userpic/320/abc.jpg'
		const response = await fetch(new URL('/api/recap', server.url), {
			method: 'POST',
			body: sign({ id: 1, photo_url: photo })
		})
		const data = (await response.json()) as { mate: Record<string, unknown> }
		expect(data.mate.name).toBe('Twin')
		expect(data.mate.userId).toBeUndefined()
		const stored = await db
			.selectFrom('wrapped_profiles')
			.select('photo_url')
			.where('user_id', '=', 1)
			.executeTakeFirst()
		expect(stored?.photo_url).toBe(photo)
		// Only Telegram's own userpic links are kept.
		await fetch(new URL('/api/recap', server.url), {
			method: 'POST',
			body: sign({ id: 2, photo_url: 'https://evil.example/x.jpg' })
		})
		expect(
			await db
				.selectFrom('wrapped_profiles')
				.select('photo_url')
				.where('user_id', '=', 2)
				.executeTakeFirst()
		).toBeUndefined()
	} finally {
		setSystemTime()
		await server.stop(true)
		await db.destroy()
	}
})
