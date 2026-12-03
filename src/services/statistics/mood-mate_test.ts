import { expect, test } from 'bun:test'
import { connectToDb } from '../../init/database.ts'
import { updateUserDayRate } from '../database/user.crud.ts'
import { getMoodMate, mateScore } from './mood-mate.ts'

// Every fifth day, so 20 ratings span four months.
const day = (i: number) => new Date(Date.UTC(2025, 0, 1 + i * 5, 12))
async function rate(
	db: Awaited<ReturnType<typeof connectToDb>>,
	id: number,
	name: string,
	values: number[],
	username?: string | null
) {
	for (const [i, value] of values.entries())
		await updateUserDayRate(db, id, name, `p${i}`, value, day(i), username)
}

test('mates feel the same at the same time: same ups and downs, same level', () => {
	// Weekly moods: a wave between −1 and +1 over 30 weeks.
	const weeks = (mood: (week: number) => number, count = 30) =>
		new Map(Array.from({ length: count }, (_, w) => [w, mood(w)]))
	const wave = (w: number) => Math.sin(w / 2)
	const mine = weeks(wave)
	const score = (theirs: Map<number, number>, myLevel = 0, theirLevel = 0) =>
		mateScore(mine, theirs, myLevel, theirLevel).score
	const twin = score(weeks(wave))
	// Down when you are up is the opposite of a mate.
	expect(score(weeks(w => -wave(w)))).toBeLessThan(0)
	// A flat year says nothing about when you felt what.
	expect(
		mateScore(
			mine,
			weeks(() => 0),
			0,
			0
		).together
	).toBe(0)
	// The same timing at a different level feels less the same: a quarter
	// point off per point apart.
	expect(score(weeks(wave), 0, 1.5)).toBeCloseTo(twin - 0.375)
	expect(twin).toBeGreaterThan(score(weeks(wave), 0, 0.5))
	// Four shared weeks are trusted far less than thirty.
	expect(score(weeks(wave, 4))).toBeLessThan(twin / 2)
	// Fewer than four shared weeks do not count at all.
	expect(mateScore(mine, weeks(wave, 3), 0, 0).together).toBe(0)
})

test('the Mood Mate moved with you; casual raters get none and nameless people are never mates', async () => {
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
		// Twin's mate is Me too: rare.
		expect(mate?.mutual).toBe(true)
		// Five ratings are too few to tell when someone felt what.
		expect(await getMoodMate(db, 4, 2025, now)).toBeNull()
		expect(await getMoodMate(db, 99, 2025, now)).toBeNull()
	} finally {
		await db.destroy()
	}
})

test('idiots get a mate but are never one', async () => {
	const db = await connectToDb(':memory:')
	try {
		const now = new Date('2025-07-01T12:00:00Z')
		// +2 every day from January to April: over 20 days in a row.
		const daily = async (id: number, name: string) => {
			for (let i = 0; i < 100; i++)
				await updateUserDayRate(
					db,
					id,
					name,
					`d${i}`,
					2,
					new Date(Date.UTC(2025, 0, 1 + i, 12))
				)
		}
		await daily(1, 'Always fine')
		await daily(3, 'Also always fine')
		await rate(db, 2, 'Mostly fine', [
			...Array(25).fill(2),
			...Array(10).fill(1)
		])
		expect((await getMoodMate(db, 3, 2025, now))?.name).toBe('Mostly fine')
		// Without them, nobody else qualifies.
		expect(await getMoodMate(db, 2, 2025, now)).toBeNull()
	} finally {
		await db.destroy()
	}
})

test('a mate needs ratings spread over three months', async () => {
	const db = await connectToDb(':memory:')
	try {
		const now = new Date('2025-12-01T12:00:00Z')
		const mine = Array.from({ length: 20 }, (_, i) => [0, 1, -1, 0][i % 4])
		await rate(db, 1, 'Me', mine)
		// A perfect twin, but all in one January burst.
		for (const [i, value] of mine.entries())
			await updateUserDayRate(
				db,
				2,
				'Burst',
				`b${i}`,
				value,
				new Date(Date.UTC(2025, 0, 1 + i, 12))
			)
		await rate(
			db,
			3,
			'Steady',
			mine.map(v => (v < 0 ? 0 : v))
		)
		expect((await getMoodMate(db, 1, 2025, now))?.name).toBe('Steady')
	} finally {
		await db.destroy()
	}
})

test('a mate with a username shows as @username', async () => {
	const db = await connectToDb(':memory:')
	try {
		const now = new Date('2025-12-01T12:00:00Z')
		const mine = Array.from({ length: 20 }, (_, i) => [0, 1, -1, 0][i % 4])
		await rate(db, 1, 'Me', mine)
		await rate(db, 2, 'Twin', mine, 'twin_handle')
		expect((await getMoodMate(db, 1, 2025, now))?.name).toBe('@twin_handle')
		// Losing the username falls back to the first name.
		await rate(db, 2, 'Twin', mine.slice(0, 1), null)
		expect((await getMoodMate(db, 1, 2025, now))?.name).toBe('Twin')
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
