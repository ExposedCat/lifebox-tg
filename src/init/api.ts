import { join } from 'node:path'
import {
	getUserRecap,
	getsBoardEntrance,
	wrappedYear
} from '../services/statistics/recap.ts'
import { verifiedUser } from '../services/telegram/miniapp-auth.ts'
import type { Database } from '../types/index.ts'

const assets = new Map(
	Object.entries({
		'/': 'index.html',
		'/recap.css': 'recap.css',
		'/recap.js': 'recap.js',
		'/finale.js': 'finale.js',
		'/aurora.js': 'aurora.js',
		'/metrics.js': 'metrics.js',
		'/board-entrance.js': 'board-entrance.js',
		'/sound.js': 'sound.js',
		'/stars.js': 'stars.js',
		'/snow.js': 'snow.js'
	})
)
const headers = {
	'Cache-Control': 'private, no-store',
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'no-referrer'
}

export function startApi(database: Database, port: number, token: string) {
	return Bun.serve({
		port,
		maxRequestBodySize: 16384,
		async fetch(request) {
			const path = new URL(request.url).pathname
			const asset = assets.get(path)
			if (asset && ['GET', 'HEAD'].includes(request.method)) {
				const file = Bun.file(join(import.meta.dir, '../miniapp', asset))
				return new Response(request.method === 'HEAD' ? null : file, {
					headers: { ...headers, 'Content-Type': file.type }
				})
			}
			if (path !== '/api/recap')
				return new Response(null, { status: 404, headers })
			if (request.method !== 'POST')
				return new Response(null, {
					status: 405,
					headers: { ...headers, Allow: 'POST' }
				})
			const userId = verifiedUser(await request.text(), token)
			if (!userId) return new Response(null, { status: 401, headers })
			try {
				const now = new Date()
				const [recap, boardEntrance] = await Promise.all([
					getUserRecap(database, userId, wrappedYear(now), now),
					getsBoardEntrance(database, userId)
				])
				return Response.json({ ...recap, boardEntrance }, { headers })
			} catch {
				console.error('Failed to load Wrapped from the database')
				return new Response(null, { status: 503, headers })
			}
		}
	})
}
