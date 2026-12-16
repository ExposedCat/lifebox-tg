import { join } from 'node:path'
import { getMoodMate, rememberPhoto } from '../services/statistics/mood-mate.ts'
import {
	getUserRecap,
	getsBoardEntrance,
	wrappedYear
} from '../services/statistics/recap.ts'
import { userAvatar } from '../services/telegram/avatar.ts'
import { verifiedProfile } from '../services/telegram/miniapp-auth.ts'
import type { Database } from '../types/index.ts'

const assets = new Map(
	Object.entries({
		'/': 'index.html',
		'/recap.css': 'recap.css',
		'/recap.js': 'recap.js',
		'/finale.js': 'finale.js',
		'/outro.js': 'outro.js',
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
			if (
				!['/api/recap', '/api/viewer-photo', '/api/mate-photo'].includes(path)
			)
				return new Response(null, { status: 404, headers })
			if (request.method !== 'POST')
				return new Response(null, {
					status: 405,
					headers: { ...headers, Allow: 'POST' }
				})
			const profile = verifiedProfile(await request.text(), token)
			if (!profile) return new Response(null, { status: 401, headers })
			const userId = profile.id
			const now = new Date()
			try {
				if (path !== '/api/recap') {
					const own = path === '/api/viewer-photo'
					const mate = own
						? null
						: await getMoodMate(database, userId, wrappedYear(now), now)
					const owner = own
						? userId
						: mate && !mate.isAnonymous
							? mate.userId
							: undefined
					const avatar = owner
						? await userAvatar(
								database,
								token,
								owner,
								own ? profile.photoUrl : null
							)
						: null
					if (!avatar) return new Response(null, { status: 404, headers })
					return new Response(avatar.body, {
						headers: { ...headers, 'Content-Type': avatar.type }
					})
				}
				const year = wrappedYear(now)
				const [recap, boardEntrance, mate] = await Promise.all([
					getUserRecap(database, userId, year, now),
					getsBoardEntrance(database, userId),
					getMoodMate(database, userId, year, now),
					rememberPhoto(database, userId, profile.photoUrl)
				])
				// The mate's id stays on the server; the photo comes from /api/mate-photo.
				const {
					userId: _,
					isAnonymous: __,
					...shownMate
				} = mate ?? { userId: 0, isAnonymous: false }
				return Response.json(
					{
						...recap,
						boardEntrance,
						mate: mate ? shownMate : null
					},
					{ headers }
				)
			} catch {
				console.error('Failed to load Wrapped from the database')
				return new Response(null, { status: 503, headers })
			}
		}
	})
}
