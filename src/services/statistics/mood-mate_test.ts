import { expect, spyOn, test } from 'bun:test'
import { connectToDb } from '../../init/database.ts'
import { createPoll } from '../database/poll.ts'
import { updateUserDayRate } from '../database/user.crud.ts'
import { getMoodMate, mateScore } from './mood-mate.ts'

// Every fifth day, so 30 ratings span five months.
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
		const mine = Array.from({ length: 32 }, (_, i) => [0, 1, -1, 0][i % 4])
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
		expect(mate?.shared).toBe(32)
		expect(mate?.same).toBe(32)
		expect(mate?.bothBad).toBe(8)
		expect(mate?.mix).toEqual([0, 8, 16, 8, 0])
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

test('a mate needs ratings spread over three months and at least 30 days', async () => {
	const db = await connectToDb(':memory:')
	try {
		const now = new Date('2025-12-01T12:00:00Z')
		const mine = Array.from({ length: 32 }, (_, i) => [0, 1, -1, 0][i % 4])
		await rate(db, 1, 'Me', mine)
		// A perfect twin, but all in one January–February burst.
		for (const [i, value] of mine.entries())
			await updateUserDayRate(
				db,
				2,
				'Burst',
				`b${i}`,
				value,
				new Date(Date.UTC(2025, 0, 1 + i, 12))
			)
		// Another perfect twin spread across 4 months, but under 30 days.
		await rate(db, 4, 'Brief', mine.slice(0, 20))
		await rate(
			db,
			3,
			'Steady',
			mine.map(v => (v < 0 ? 0 : v))
		)
		expect((await getMoodMate(db, 1, 2025, now))?.name).toBe('Steady')
		// Brief still gets a mate, just cannot be picked as one.
		const briefMate = await getMoodMate(db, 4, 2025, now)
		expect(briefMate?.name).toBe('Me')
		expect(briefMate?.mutual).toBe(false)
	} finally {
		await db.destroy()
	}
})

test('a mate with a username shows as @username', async () => {
	const db = await connectToDb(':memory:')
	try {
		const now = new Date('2025-12-01T12:00:00Z')
		const mine = Array.from({ length: 32 }, (_, i) => [0, 1, -1, 0][i % 4])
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

test('the recap API remembers shared photos and serves both avatars through signed requests', async () => {
	const { createHmac } = await import('node:crypto')
	const { startApi } = await import('../../init/api.ts')
	const { setSystemTime } = await import('bun:test')
	const db = await connectToDb(':memory:')
	const token = 'fixture-token'
	const server = startApi(db, 0, token)
	try {
		setSystemTime(new Date('2025-12-01T12:00:00Z'))
		const mine = Array.from({ length: 32 }, (_, i) => [0, 1, -1, 0][i % 4])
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

		const expired = 'https://t.me/i/userpic/320/expired.jpg'
		await fetch(new URL('/api/recap', server.url), {
			method: 'POST',
			body: sign({ id: 2, photo_url: expired })
		})
		const realFetch = globalThis.fetch
		const upstream = spyOn(globalThis, 'fetch').mockImplementation(
			Object.assign(
				async (...[input, init]: Parameters<typeof fetch>) => {
					const url = new URL(
						input instanceof Request ? input.url : String(input)
					)
					if (url.href === photo)
						return new Response('shared JPEG', {
							headers: { 'Content-Type': 'image/jpeg' }
						})
					if (url.href === expired) throw new Error('Photo host timed out')
					if (url.hostname !== 'api.telegram.org') return realFetch(input, init)
					if (url.pathname.endsWith('/getUserProfilePhotos')) {
						const id = url.searchParams.get('user_id')
						return Response.json({
							ok: true,
							result: { photos: [[{ file_id: id, width: 160 }]] }
						})
					}
					if (url.pathname.endsWith('/getFile'))
						return Response.json({
							ok: true,
							result: {
								file_path: `photos/${url.searchParams.get('file_id')}.jpg`
							}
						})
					return new Response(url.pathname.split('/').at(-1), {
						headers: { 'Content-Type': 'application/octet-stream' }
					})
				},
				{ preconnect: realFetch.preconnect }
			)
		)
		try {
			const requestPhoto = (path: string, body: string) =>
				fetch(new URL(`/api/${path}-photo`, server.url), {
					method: 'POST',
					body
				})
			const unauthorised = await requestPhoto('viewer', 'user={"id":1}')
			expect(unauthorised.status).toBe(401)
			const viewer = await requestPhoto(
				'viewer',
				sign({ id: 1, photo_url: photo })
			)
			expect(viewer.headers.get('Content-Type')).toBe('image/jpeg')
			expect(await viewer.text()).toBe('shared JPEG')
			const mate = await requestPhoto('mate', sign({ id: 1, photo_url: photo }))
			expect(mate.headers.get('Content-Type')).toBe('image/jpeg')
			expect(await mate.text()).toBe('2.jpg')
			const unshared = await requestPhoto('viewer', sign({ id: 3 }))
			expect(unshared.status).toBe(200)
			expect(await unshared.text()).toBe('3.jpg')
		} finally {
			upstream.mockRestore()
		}
	} finally {
		setSystemTime()
		await server.stop(true)
		await db.destroy()
	}
})

test('anonymous Mood Mates use random names, never serve avatars, and users never match their own anonymous persona', async () => {
	const { createHmac } = await import('node:crypto')
	const { startApi } = await import('../../init/api.ts')
	const { setSystemTime } = await import('bun:test')
	const db = await connectToDb(':memory:')
	const token = 'fixture-token'
	const server = startApi(db, 0, token)
	try {
		setSystemTime(new Date('2025-12-01T12:00:00Z'))
		const pattern = Array.from({ length: 32 }, (_, i) => [0, 1, -1, 0][i % 4])
		// User 1 votes publicly.
		await rate(db, 1, 'Viewer', pattern, 'viewer_handle')
		// User 2 votes exclusively in an anonymous group with the same pattern and has a username & photo.
		for (const [i, value] of pattern.entries()) {
			const pollId = `anon-u2-${i}`
			await createPoll(db, { pollId, date: day(i), groupId: -77 })
			await updateUserDayRate(
				db,
				2,
				'SecretName',
				pollId,
				value,
				day(i),
				'secret_handle'
			)
		}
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

		// User 2 shares a Telegram photo when opening their own Wrapped.
		await fetch(new URL('/api/recap', server.url), {
			method: 'POST',
			body: sign({ id: 2, photo_url: 'https://t.me/i/userpic/320/secret.jpg' })
		})

		const recapRes = await fetch(new URL('/api/recap', server.url), {
			method: 'POST',
			body: sign({ id: 1 })
		})
		const payload = (await recapRes.json()) as {
			mate: Record<string, unknown>
		}
		expect(payload.mate).toBeTruthy()
		expect(payload.mate.name).not.toBe('SecretName')
		expect(payload.mate.name).not.toBe('@secret_handle')
		expect(payload.mate.userId).toBeUndefined()
		expect(payload.mate.isAnonymous).toBeUndefined()

		// Anonymous mate must never serve an avatar (404, no upstream fetch).
		const matePhoto = await fetch(new URL('/api/mate-photo', server.url), {
			method: 'POST',
			body: sign({ id: 1 })
		})
		expect(matePhoto.status).toBe(404)

		// A user with both public and anonymous votes never matches their own anonymous persona.
		const soloDb = await connectToDb(':memory:')
		try {
			for (let i = 0; i < 32; i++) {
				await updateUserDayRate(
					soloDb,
					10,
					'Solo',
					`pub-${i}`,
					pattern[i],
					new Date(Date.UTC(2025, 0, 1 + i * 5, 12))
				)
				const anonDate = new Date(Date.UTC(2025, 0, 2 + i * 5, 12))
				await createPoll(soloDb, {
					pollId: `anon-${i}`,
					date: anonDate,
					groupId: -88
				})
				await updateUserDayRate(
					soloDb,
					10,
					'Solo',
					`anon-${i}`,
					pattern[i],
					anonDate
				)
			}
			expect(
				await getMoodMate(soloDb, 10, 2025, new Date('2025-12-01T12:00:00Z'))
			).toBeNull()
		} finally {
			await soloDb.destroy()
		}
	} finally {
		setSystemTime()
		await server.stop(true)
		await db.destroy()
	}
})
