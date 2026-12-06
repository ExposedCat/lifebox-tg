import { expect, setSystemTime, test } from 'bun:test'
import { createHmac } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { startApi } from '../../init/api.ts'
import { connectToDb } from '../../init/database.ts'
import { updateUserDayRate } from '../database/user.crud.ts'

import { getsBoardEntrance, wrappedYear } from './recap.ts'

test.each([
	['2026-11-30T22:59:59Z', 2025],
	['2026-11-30T23:00:00Z', 2026],
	['2026-12-31T22:59:59Z', 2026],
	['2026-12-31T23:00:00Z', 2026],
	['2027-11-30T23:00:00Z', 2027]
])('Wrapped edition at %s is %i', (iso, year) => {
	expect(wrappedYear(new Date(iso))).toBe(year)
})

test('recap API serves the signed user, with one vote per Prague calendar date', async () => {
	const db = await connectToDb(':memory:')
	const token = 'fixture-token'
	const server = startApi(db, 0, token)
	try {
		setSystemTime(new Date('2025-12-01T12:00:00Z'))
		await updateUserDayRate(
			db,
			7,
			'Seven',
			'prior',
			1,
			new Date('2024-12-01T12:00:00Z')
		)
		await updateUserDayRate(
			db,
			7,
			'Seven',
			'prior-late',
			-1,
			new Date('2024-12-02T12:00:00Z')
		)
		const day = new Date('2025-03-30T00:00:00+01:00')
		await updateUserDayRate(db, 7, 'Seven', 'p1', 2, day)
		await updateUserDayRate(db, 7, 'Seven', 'p2', 1, day)
		await updateUserDayRate(db, 8, 'Eight', 'p1', -1, day)
		const sign = (age: number, userId = 7) => {
			const fields = new URLSearchParams({
				auth_date: String(Math.floor(Date.now() / 1000) - age),
				user: JSON.stringify({ id: userId })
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
		const data = (await response.json()) as {
			year: number
			boardEntrance: boolean
			history: { year: number; positive: number; total: number }[]
			days: (number | null)[]
		}
		expect(data.year).toBe(2025)
		expect(data.boardEntrance).toBe(false)
		const forced = (await (await request(sign(0, 424242))).json()) as {
			boardEntrance: boolean
			days: (number | null)[]
		}
		expect(forced.boardEntrance).toBe(true)
		expect(forced.days.every(day => day === null)).toBe(true)
		expect(data.history).toEqual([{ year: 2024, positive: 1, total: 1 }])
		expect(data.days).toHaveLength(335)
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
		setSystemTime()
		await server.stop(true)
		await db.destroy()
	}
})

test('board entrance follows the ranked global top ten, including both extremes', async () => {
	const db = await connectToDb(':memory:')
	try {
		const now = new Date()
		// Idiots need more than 20 days of it in a row.
		for (let id = 1; id <= 11; id++) {
			for (let vote = 0; vote < 31; vote++) {
				await updateUserDayRate(
					db,
					id,
					'Fixture',
					String(vote),
					id % 2 === 0 ? -2 : 2,
					new Date(now.getTime() - vote * 24 * 60 * 60 * 1000)
				)
			}
		}
		expect(await getsBoardEntrance(db, 1)).toBe(true)
		expect(await getsBoardEntrance(db, 10)).toBe(true)
		expect(await getsBoardEntrance(db, 11)).toBe(false)
	} finally {
		await db.destroy()
	}
})

test('recap API serves every miniapp module imported by the client', async () => {
	const db = await connectToDb(':memory:')
	const server = startApi(db, 0, 'fixture-token')
	try {
		const miniappDir = join(import.meta.dir, '../../miniapp')
		const paths = new Set<string>(['/', '/recap.css', '/recap.js'])
		for (const file of readdirSync(miniappDir)) {
			if (!file.endsWith('.js') || file.endsWith('_test.js')) continue
			const src = readFileSync(join(miniappDir, file), 'utf8')
			for (const match of src.matchAll(
				/(?:from|import\()\s*['"]\.\/([^'"]+)['"]/g
			))
				paths.add(`/${match[1]}`)
		}
		for (const path of paths) {
			const res = await fetch(new URL(path, server.url), { method: 'HEAD' })
			expect(res.status, `expected 200 for ${path}`).toBe(200)
		}
	} finally {
		await server.stop(true)
		await db.destroy()
	}
})
