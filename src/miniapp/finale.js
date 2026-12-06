/**
 * The Type screen: a sealed kraft LifeBox lands, shakes as your year's colour
 * builds inside, snaps open, and glides downward while your year's name,
 * 4-quadrant score ring, and summary rise cleanly out of the box.
 */
import { palette, sum } from './metrics.js'
import { sound } from './sound.js'

export const RUNES = {
	hearth: {
		name: 'Radiant',
		line: 'Warm days, few interruptions.',
		colors: ['#ffc37a', '#ff7a59', '#d9467a']
	},
	aurora: {
		name: 'Vivid',
		line: 'High peaks, sharp turns.',
		colors: ['#7cf5c4', '#3ec7d6', '#9b7bff']
	},
	fjord: {
		name: 'Measured',
		line: 'Calm water, steady pace.',
		colors: ['#9fc2ff', '#5c74d6', '#7fd6d0']
	},
	wind: {
		name: 'Restless',
		line: 'Constantly shifting, never still.',
		colors: ['#c4f4ff', '#5ab0ff', '#7a63e6']
	},
	winter: {
		name: 'Resolute',
		line: 'A heavy stretch, faced head-on.',
		colors: ['#e6eeff', '#9fb4dc', '#8a7fc4']
	},
	storm: {
		name: 'Turbulent',
		line: 'Rough ground, sharp rebounds.',
		colors: ['#c79bff', '#5b6cff', '#f2637c']
	},
	sun: {
		name: 'Redemptive',
		line: 'Your year grew brighter as it went.',
		colors: ['#ffe07a', '#ff9159', '#34dec2'],
		rare: true
	},
	chron: {
		name: 'Methodical',
		line: 'You showed up nearly every day.',
		colors: ['#f4d79c', '#c9a15a', '#34dec2'],
		rare: true
	},
	keel: {
		name: 'Stoic',
		line: 'Most days landed right in the middle.',
		colors: ['#bdf0d2', '#77d99e', '#9fb4dc'],
		rare: true
	}
}

const monthShort = new Intl.DateTimeFormat('en-US', {
	month: 'short',
	timeZone: 'UTC'
})
const mean = values => (values.length ? sum(values) / values.length : null)
const clamp01 = x => Math.max(0, Math.min(1, x))
const easeOut = t => 1 - (1 - t) ** 3
const easeInCubic = t => t * t * t
const spring = (t, freq = 6.2, damp = 5.0) =>
	t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.exp(-damp * t) * Math.cos(freq * t)

function summaryFacts(recap) {
	const items = [[recap.counts[3] + recap.counts[4], 'Good days']]
	const comebacks = recap.next[0].filter(v => v >= 0).length
	if (comebacks) {
		items.push([comebacks, comebacks === 1 ? 'Comeback' : 'Comebacks'])
	} else if (recap.stretches[0]) {
		const [a, b] = recap.stretches[0]
		items.push([`${b - a + 1}d`, 'Best streak'])
	}
	const averages = recap.monthly.map(v => (v.length >= 5 ? mean(v) : null))
	const top = Math.max(...averages.filter(v => v !== null))
	if (Number.isFinite(top)) {
		items.push([
			monthShort.format(
				new Date(Date.UTC(recap.year, averages.indexOf(top), 1))
			),
			'Best month'
		])
	} else {
		items.push([recap.values.length, 'Days rated'])
	}
	return items.slice(0, 3)
}

/** SVG circular arc path from startDeg to endDeg (0° = 12 o'clock, clockwise). */
function arcPath(r, startDeg, endDeg) {
	const rad = deg => ((deg - 90) * Math.PI) / 180
	const x1 = r * Math.cos(rad(startDeg)),
		y1 = r * Math.sin(rad(startDeg)),
		x2 = r * Math.cos(rad(endDeg)),
		y2 = r * Math.sin(rad(endDeg))
	const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0
	const sweep = endDeg > startDeg ? 1 : 0
	return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${r} ${r} 0 ${large} ${sweep} ${x2.toFixed(1)} ${y2.toFixed(1)}`
}

const QUADRANTS = [
	{ key: 'mood', label: 'Mood', start: -80, end: -10, color: '#34dec2' },
	{ key: 'kept', label: 'Kept', start: 10, end: 80, color: '#9fc2ff' },
	{ key: 'steady', label: 'Steady', start: 100, end: 170, color: '#c79bff' },
	{ key: 'bounce', label: 'Bounce', start: -170, end: -100, color: '#f59b62' }
]

function ringSvg(parts) {
	const r = 90
	const tracks = QUADRANTS.map(q => {
		const d = arcPath(r, q.start, q.end)
		const pct = Math.max(2, parts[q.key])
		return `<path class="q-track" d="${d}"/>
			<path class="q-fill" d="${d}" pathLength="100" style="--val:${pct};--qc:${q.color}"/>`
	}).join('')
	return `<svg class="rune-ring" viewBox="-116 -116 232 232" role="img" aria-label="Mood ${parts.mood}, Kept ${parts.kept}, Steady ${parts.steady}, Bounce ${parts.bounce}">
		${tracks}
	</svg>`
}

function drawMiniAurora(canvas, days) {
	if (!canvas) return
	const ctx = canvas.getContext('2d')
	if (!ctx) return
	const dpr = Math.min(2, devicePixelRatio || 1)
	const w = canvas.clientWidth || 320,
		h = canvas.clientHeight || 56
	canvas.width = Math.round(w * dpr)
	canvas.height = Math.round(h * dpr)
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
	ctx.clearRect(0, 0, w, h)
	const mid = h / 2
	ctx.strokeStyle = 'rgba(255,255,255,0.16)'
	ctx.lineWidth = 1
	ctx.beginPath()
	ctx.moveTo(0, mid)
	ctx.lineTo(w, mid)
	ctx.stroke()
	const n = Math.max(2, days.length)
	ctx.globalCompositeOperation = 'lighter'
	for (let i = 0; i < days.length; i++) {
		const v = days[i]
		if (v === null) continue
		const x = (i / (n - 1)) * w
		const col = palette[v + 2]
		if (v === 0) {
			ctx.fillStyle = `${col}88`
			ctx.fillRect(x - 0.9, mid - 2.5, 1.8, 5)
			continue
		}
		const rayH = (Math.abs(v) / 2) * (mid - 3)
		const yEnd = v > 0 ? mid - rayH : mid + rayH
		const g = ctx.createLinearGradient(x, mid, x, yEnd)
		g.addColorStop(0, `${col}55`)
		g.addColorStop(0.7, `${col}dd`)
		g.addColorStop(1, `${col}00`)
		ctx.fillStyle = g
		ctx.fillRect(x - 1.1, Math.min(mid, yEnd), 2.2, rayH)
	}
}

function hexRgb(hex) {
	const v = Number.parseInt(hex.slice(1), 16)
	return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}

let cachedKraftTile = null
function kraftTile() {
	if (cachedKraftTile) return cachedKraftTile
	const c = document.createElement('canvas')
	c.width = c.height = 160
	const g = c.getContext('2d')
	let s = 4207
	const rnd = () => {
		s = (s * 1664525 + 1013904223) >>> 0
		return s / 4294967296
	}
	g.fillStyle = '#b4875a'
	g.fillRect(0, 0, 160, 160)
	for (let y = 0; y < 160; y += 6) {
		g.fillStyle = 'rgba(42,24,10,0.05)'
		g.fillRect(0, y, 160, 2)
		g.fillStyle = 'rgba(255,232,200,0.035)'
		g.fillRect(0, y + 2, 160, 1.5)
	}
	const img = g.getImageData(0, 0, 160, 160)
	for (let i = 0; i < img.data.length; i += 4) {
		const n = (rnd() - 0.5) * 20
		img.data[i] = Math.max(0, Math.min(255, img.data[i] + n))
		img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n * 0.85))
		img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n * 0.65))
	}
	g.putImageData(img, 0, 0)
	for (let k = 0; k < 180; k++) {
		const x = rnd() * 160,
			y = rnd() * 160,
			len = 3 + rnd() * 8,
			ang = (rnd() - 0.5) * 0.7
		g.strokeStyle =
			rnd() > 0.45 ? 'rgba(54,32,14,0.14)' : 'rgba(244,216,180,0.12)'
		g.lineWidth = 0.7 + rnd() * 0.5
		g.beginPath()
		g.moveTo(x, y)
		g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
		g.stroke()
	}
	cachedKraftTile = c
	return c
}

const LIGHT_KEY = [-0.42, 0.82, 0.39]
const LIGHT_RIM = [0.64, 0.34, -0.69]
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const lerp3 = (a, b, t) => [
	a[0] + (b[0] - a[0]) * t,
	a[1] + (b[1] - a[1]) * t,
	a[2] + (b[2] - a[2]) * t
]
const quadPt = (q, u, v) => lerp3(lerp3(q[0], q[1], u), lerp3(q[3], q[2], u), v)

function shadeKraft(rgb, n, amb = 0.44) {
	const key = Math.max(0, dot3(n, LIGHT_KEY))
	const rim = Math.max(0, dot3(n, LIGHT_RIM))
	const up = Math.max(0, n[1])
	const lum = amb + key * 0.54 + up * 0.1 + rim * 0.09
	return `rgb(${Math.min(255, Math.round(rgb[0] * lum))},${Math.min(255, Math.round(rgb[1] * lum))},${Math.min(255, Math.round(rgb[2] * lum))})`
}

function buildFlap(side, ang) {
	const len = side === '+z' || side === '-z' ? 0.99 : 0.86
	const inset = side === '+x' || side === '-x' ? 0.04 : 0
	const co = Math.cos(ang),
		si = Math.sin(ang)
	if (side === '+z') {
		return {
			pts: [
				[-1, 1 + si * len, 1 - co * len],
				[1, 1 + si * len, 1 - co * len],
				[1, 1, 1],
				[-1, 1, 1]
			],
			n: [0, co, si]
		}
	}
	if (side === '-z') {
		return {
			pts: [
				[1, 1 + si * len, -1 + co * len],
				[-1, 1 + si * len, -1 + co * len],
				[-1, 1, -1],
				[1, 1, -1]
			],
			n: [0, co, -si]
		}
	}
	if (side === '+x') {
		return {
			pts: [
				[1 - co * len, 1 + si * len, 1 - inset],
				[1 - co * len, 1 + si * len, -1 + inset],
				[1, 1, -1 + inset],
				[1, 1, 1 - inset]
			],
			n: [si, co, 0]
		}
	}
	return {
		pts: [
			[-1 + co * len, 1 + si * len, -1 + inset],
			[-1 + co * len, 1 + si * len, 1 - inset],
			[-1, 1, 1 - inset],
			[-1, 1, -1 + inset]
		],
		n: [-si, co, 0]
	}
}

function runUnbox(canvas, { year, colors, alive, haptic, onOpen }) {
	const ctx = canvas.getContext('2d')
	if (!ctx) {
		onOpen()
		return
	}
	const dpr = Math.min(2, devicePixelRatio || 1)
	const w = canvas.clientWidth || 390,
		h = canvas.clientHeight || 760
	canvas.width = Math.round(w * dpr)
	canvas.height = Math.round(h * dpr)
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

	const pat = ctx.createPattern(kraftTile(), 'repeat')
	const c1 = hexRgb(colors[0]),
		c2 = hexRgb(colors[1]),
		c3 = hexRgb(colors[2])
	const baseScale = Math.min(w, h) * 0.175
	const restY = h * 0.54
	const fov = 6.6

	let start = null
	let opened = false
	let landed = false
	let shakeTick = 0

	const walls = [
		{
			side: '+z',
			n: [0, 0, 1],
			outer: [
				[-1, 1, 1],
				[1, 1, 1],
				[1, -1, 1],
				[-1, -1, 1]
			],
			inner: [
				[1, 1, 1],
				[-1, 1, 1],
				[-1, -1, 1],
				[1, -1, 1]
			],
			stamp: ['LIFEBOX', String(year)]
		},
		{
			side: '+x',
			n: [1, 0, 0],
			outer: [
				[1, 1, 1],
				[1, 1, -1],
				[1, -1, -1],
				[1, -1, 1]
			],
			inner: [
				[1, 1, -1],
				[1, 1, 1],
				[1, -1, 1],
				[1, -1, -1]
			]
		},
		{
			side: '-z',
			n: [0, 0, -1],
			outer: [
				[1, 1, -1],
				[-1, 1, -1],
				[-1, -1, -1],
				[1, -1, -1]
			],
			inner: [
				[-1, 1, -1],
				[1, 1, -1],
				[1, -1, -1],
				[-1, -1, -1]
			]
		},
		{
			side: '-x',
			n: [-1, 0, 0],
			outer: [
				[-1, 1, -1],
				[-1, 1, 1],
				[-1, -1, 1],
				[-1, -1, -1]
			],
			inner: [
				[-1, 1, 1],
				[-1, 1, -1],
				[-1, -1, -1],
				[-1, -1, 1]
			]
		}
	]

	function drawStamp(proj, q, leftText, rightText) {
		const pTL = proj(quadPt(q, 0.1, 0.78)),
			pTR = proj(quadPt(q, 0.9, 0.78)),
			pBL = proj(quadPt(q, 0.1, 0.9))
		const sw = 180,
			sh = 26
		ctx.save()
		ctx.globalCompositeOperation = 'multiply'
		ctx.globalAlpha = 0.62
		ctx.transform(
			(pTR[0] - pTL[0]) / sw,
			(pTR[1] - pTL[1]) / sw,
			(pBL[0] - pTL[0]) / sh,
			(pBL[1] - pTL[1]) / sh,
			pTL[0],
			pTL[1]
		)
		ctx.fillStyle = '#2d1a0b'
		ctx.font = '800 14px "Plus Jakarta Sans", sans-serif'
		ctx.textBaseline = 'middle'
		ctx.fillText(leftText, 0, 13)
		ctx.textAlign = 'right'
		ctx.font = '700 12px "Plus Jakarta Sans", sans-serif'
		ctx.fillText(rightText, sw, 13)
		ctx.restore()
	}

	function frame(now) {
		if (!alive()) {
			ctx.clearRect(0, 0, w, h)
			return
		}
		if (start === null) {
			start = now
			sound.play('leadIn', 0, 1.24)
		}
		const t = (now - start) / 1000
		if (t >= 2.28) {
			ctx.clearRect(0, 0, w, h)
			canvas.remove()
			return
		}

		if (!landed && t >= 0.24) {
			landed = true
			sound.play('settle', 0, 0.35)
			haptic('impact', 'light')
		}

		if (t >= 0.42 && t < 1.18) {
			const step = Math.floor((t - 0.35) / 0.24)
			if (step > shakeTick) {
				shakeTick = step
				sound.play('tick', 0, clamp01(step / 3))
				haptic('impact', 'light')
			}
		}

		if (!opened && t >= 1.22) {
			opened = true
			onOpen()
		}

		const landP = clamp01(t / 0.28)
		const landDrop = (1 - easeOut(landP)) * -h * 0.14

		let shakeX = 0,
			shakeY = 0,
			shakeYaw = 0,
			shakeRoll = 0,
			seamGlow = 0
		if (t > 0.3 && t < 1.24) {
			const sp = clamp01((t - 0.3) / 0.92)
			const amp = sp * sp
			const pulse = 0.45 + 0.55 * Math.abs(Math.sin(sp * Math.PI * 3.5))
			const w1 = Math.sin((t - 0.3) * 56)
			const w2 = Math.cos((t - 0.3) * 89)
			shakeX = w1 * 7.5 * amp * pulse
			shakeY = -Math.abs(w2) * 5.5 * amp * pulse
			shakeYaw = w1 * 0.085 * amp * pulse
			shakeRoll = w2 * 0.055 * amp * pulse
			seamGlow = clamp01((t - 0.38) / 0.82)
		}

		const openP = t > 1.2 ? spring(clamp01((t - 1.2) / 0.62), 6.0, 5.2) : 0
		const openInner = t > 1.27 ? spring(clamp01((t - 1.27) / 0.6), 5.8, 5.4) : 0

		const exitP = clamp01((t - 1.32) / 0.86)
		const exitY = easeInCubic(exitP) * (h * 0.72)
		const exitAlpha = 1 - clamp01((exitP - 0.52) / 0.48)
		const scale = baseScale * (1 + exitP * 0.12)

		const rx = 0.44 + openP * 0.06 - exitP * 0.18
		const ry = 0.58 + shakeYaw
		const cosY = Math.cos(ry),
			sinY = Math.sin(ry)
		const cosX = Math.cos(rx),
			sinX = Math.sin(rx)
		const cosR = Math.cos(shakeRoll),
			sinR = Math.sin(shakeRoll)
		const cx = w / 2 + shakeX
		const cy = restY + landDrop + shakeY + exitY

		const xform = ([x, y, z]) => {
			const xr = x * cosR - y * sinR
			const yr = x * sinR + y * cosR
			const x1 = xr * cosY - z * sinY
			const z1 = xr * sinY + z * cosY
			const y2 = yr * cosX - z1 * sinX
			const z2 = yr * sinX + z1 * cosX
			return [x1, y2, z2]
		}
		const proj = pt => {
			const [x1, y2, z2] = xform(pt)
			const k = fov / (fov - z2)
			return [cx + x1 * scale * k, cy - y2 * scale * k, z2, k]
		}
		const view = [cosX * sinY, sinX, cosX * cosY]

		ctx.clearRect(0, 0, w, h)
		ctx.save()
		ctx.globalAlpha = exitAlpha

		const plumeStr =
			openP > 0 ? clamp01(openP * 1.4) * (1 - exitP * 0.85) : seamGlow * 0.32
		if (plumeStr > 0.01) {
			const mouth = proj([0, 1.05, 0])
			const r = scale * (2.6 + openP * 1.4)
			const g = ctx.createRadialGradient(
				mouth[0],
				mouth[1] - openP * scale * 0.65,
				scale * 0.1,
				mouth[0],
				mouth[1] - openP * scale * 0.4,
				r
			)
			g.addColorStop(
				0,
				`rgba(${c1[0]},${c1[1]},${c1[2]},${(0.55 * plumeStr).toFixed(3)})`
			)
			g.addColorStop(
				0.45,
				`rgba(${c2[0]},${c2[1]},${c2[2]},${(0.28 * plumeStr).toFixed(3)})`
			)
			g.addColorStop(1, `rgba(${c3[0]},${c3[1]},${c3[2]},0)`)
			ctx.save()
			ctx.globalCompositeOperation = 'lighter'
			ctx.fillStyle = g
			ctx.fillRect(0, 0, w, h)
			ctx.restore()
		}

		const shAlpha = 0.72 * easeOut(landP) * (1 - exitP * 0.9)
		if (shAlpha > 0.01) {
			const shC = proj([0, -1.04, 0])
			const shRad = scale * (1.35 + (1 - landP) * 0.3)
			ctx.save()
			ctx.translate(shC[0], shC[1] + scale * 0.06)
			ctx.scale(1.2, 0.5)
			const sh = ctx.createRadialGradient(0, 0, scale * 0.12, 0, 0, shRad)
			sh.addColorStop(0, `rgba(0,0,0,${shAlpha.toFixed(3)})`)
			sh.addColorStop(0.6, `rgba(0,0,0,${(shAlpha * 0.3).toFixed(3)})`)
			sh.addColorStop(1, 'rgba(0,0,0,0)')
			ctx.fillStyle = sh
			ctx.beginPath()
			ctx.arc(0, 0, shRad, 0, Math.PI * 2)
			ctx.fill()
			ctx.restore()
		}

		const drawQuad = (pts, normal, opts = {}) => {
			const p = pts.map(proj)
			const ax = p[1][0] - p[0][0],
				ay = p[1][1] - p[0][1]
			const bx = p[2][0] - p[0][0],
				by = p[2][1] - p[0][1]
			const cross = ax * by - ay * bx
			if (!opts.doubleSided && cross < 0) return
			const flipped = cross < 0
			const effN = flipped ? [-normal[0], -normal[1], -normal[2]] : normal
			const baseRgb = opts.inside
				? [106, 76, 48]
				: flipped
					? [132, 96, 62]
					: [194, 152, 108]

			ctx.save()
			ctx.beginPath()
			p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
			ctx.closePath()
			ctx.fillStyle = shadeKraft(baseRgb, effN, opts.inside ? 0.34 : 0.44)
			ctx.fill()

			ctx.save()
			ctx.clip()
			ctx.globalAlpha *= 0.34
			ctx.globalCompositeOperation = 'multiply'
			ctx.fillStyle = pat
			ctx.fill()

			const topY = Math.min(...p.map(q => q[1])),
				botY = Math.max(...p.map(q => q[1]))
			ctx.globalCompositeOperation = 'source-over'
			ctx.globalAlpha = exitAlpha

			if (opts.inside) {
				const ig = ctx.createLinearGradient(0, topY, 0, botY)
				const glowA = 0.55 * clamp01(openP * 1.2)
				ig.addColorStop(
					0,
					`rgba(${c1[0]},${c1[1]},${c1[2]},${glowA.toFixed(3)})`
				)
				ig.addColorStop(
					0.55,
					`rgba(${c2[0]},${c2[1]},${c2[2]},${(glowA * 0.35).toFixed(3)})`
				)
				ig.addColorStop(1, 'rgba(8,5,2,0.52)')
				ctx.fillStyle = ig
				ctx.fillRect(0, 0, w, h)
			} else if (!opts.isFlap) {
				const ao = ctx.createLinearGradient(0, topY, 0, botY)
				ao.addColorStop(0, 'rgba(255,244,226,0.08)')
				ao.addColorStop(0.68, 'rgba(0,0,0,0)')
				ao.addColorStop(1, 'rgba(18,10,4,0.28)')
				ctx.fillStyle = ao
				ctx.fillRect(0, 0, w, h)
			}

			if (opts.stamp && !flipped) {
				drawStamp(proj, pts, opts.stamp[0], opts.stamp[1])
			}
			ctx.restore()

			ctx.strokeStyle = flipped
				? 'rgba(54,34,16,0.42)'
				: 'rgba(238,208,170,0.22)'
			ctx.lineWidth = opts.isFlap ? 1.3 : 0.9
			ctx.lineJoin = 'round'
			ctx.stroke()
			ctx.restore()
		}

		const backWalls = [],
			frontWalls = []
		for (const wall of walls)
			(dot3(wall.n, view) > 0 ? frontWalls : backWalls).push(wall)

		const flapSpecs = [
			{ side: '-z', ang: openP * 2.74, isOuter: true, nRef: [0, 0, -1] },
			{ side: '+z', ang: openP * 2.8, isOuter: true, nRef: [0, 0, 1] },
			{ side: '-x', ang: openInner * 2.52, isOuter: false, nRef: [-1, 0, 0] },
			{ side: '+x', ang: openInner * 2.56, isOuter: false, nRef: [1, 0, 0] }
		]
		const backFlaps = [],
			frontFlaps = []
		for (const fs of flapSpecs) {
			const item = { ...fs, ...buildFlap(fs.side, fs.ang) }
			if (dot3(fs.nRef, view) <= 0 && fs.ang > 0.25) backFlaps.push(item)
			else frontFlaps.push(item)
		}

		for (const fl of backFlaps)
			drawQuad(fl.pts, fl.n, { doubleSided: true, isFlap: true })
		if (openP > 0.02) {
			for (const wall of backWalls)
				drawQuad(wall.inner, [-wall.n[0], -wall.n[1], -wall.n[2]], {
					inside: true
				})
		}
		for (const wall of frontWalls)
			drawQuad(wall.outer, wall.n, { stamp: wall.stamp })

		frontFlaps.sort((a, b) => {
			if (openP < 0.25) return (a.isOuter ? 1 : 0) - (b.isOuter ? 1 : 0)
			return (
				xform(quadPt(a.pts, 0.5, 0.5))[2] - xform(quadPt(b.pts, 0.5, 0.5))[2]
			)
		})
		for (const fl of frontFlaps)
			drawQuad(fl.pts, fl.n, { doubleSided: true, isFlap: true })

		if (openP < 0.08) {
			const tapeHalf = 0.14
			const tp = [
				[-0.99, 1.01, -tapeHalf],
				[0.99, 1.01, -tapeHalf],
				[0.99, 1.01, tapeHalf],
				[-0.99, 1.01, tapeHalf]
			].map(proj)
			ctx.save()
			ctx.beginPath()
			tp.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
			ctx.closePath()
			ctx.fillStyle = 'rgba(220,188,146,0.62)'
			ctx.fill()
			ctx.strokeStyle = 'rgba(248,226,194,0.26)'
			ctx.lineWidth = 1
			ctx.stroke()

			if (seamGlow > 0.02) {
				const sL = proj([-0.96, 1.015, 0]),
					sR = proj([0.96, 1.015, 0])
				ctx.strokeStyle = `rgba(${c1[0]},${c1[1]},${c1[2]},${(0.95 * seamGlow).toFixed(3)})`
				ctx.lineWidth = 1.6 + seamGlow * 2.2
				ctx.shadowColor = `rgb(${c1[0]},${c1[1]},${c1[2]})`
				ctx.shadowBlur = 10 + seamGlow * 16
				ctx.beginPath()
				ctx.moveTo(sL[0], sL[1])
				ctx.lineTo(sR[0], sR[1])
				ctx.stroke()
			}
			ctx.restore()
		}

		ctx.restore()
		requestAnimationFrame(frame)
	}

	requestAnimationFrame(frame)
}

export function finaleScreen(recap) {
	const rune = RUNES[recap.rune.key],
		{ score, parts } = recap.rune
	const facts = summaryFacts(recap)
	const qItem = (q, align) =>
		`<div class="q-stat ${align}">
			<span class="q-lbl"><i style="--qc:${q.color}"></i>${q.label}</span>
			<b class="q-num">${parts[q.key]}</b>
		</div>`
	return `<div class="finale" data-rune="${recap.rune.key}" style="--c1:${rune.colors[0]};--c2:${rune.colors[1]};--c3:${rune.colors[2]}">
		<div class="rune-head">
			<div>
				<h1 class="name${rune.rare ? ' rare' : ''}">${rune.name}</h1>
				<p class="line">${rune.line}</p>
			</div>
		</div>
		<div class="rune-center">
			<div class="q-row top">
				${qItem(QUADRANTS[0], 'left')}
				${qItem(QUADRANTS[1], 'right')}
			</div>
			<div class="ring-wrap">
				${ringSvg(parts)}
				<div class="ring-score" aria-label="Score ${score} of 100"><b data-score="${score}">${score}</b><small>/100</small></div>
			</div>
			<div class="q-row bottom">
				${qItem(QUADRANTS[3], 'left')}
				${qItem(QUADRANTS[2], 'right')}
			</div>
		</div>
		<div class="rune-foot">
			<canvas class="mini-aurora" aria-hidden="true"></canvas>
			<dl class="stats c3">${facts
				.map(
					([value, label]) => `<div><dd>${value}</dd><dt>${label}</dt></div>`
				)
				.join('')}</dl>
		</div>
	</div>`
}

export function playFinale(root, recap, { instant, haptic, snow, opened }) {
	const finale = root.querySelector('.finale')
	if (!finale) return
	const rune = RUNES[recap.rune.key],
		mini = finale.querySelector('.mini-aurora'),
		number = finale.querySelector('[data-score]'),
		target = Number(number.dataset.score)

	drawMiniAurora(mini, recap.days)
	const onResize = () => {
		if (mini.isConnected) drawMiniAurora(mini, recap.days)
	}
	window.addEventListener('resize', onResize)

	const device = root.closest('.device') ?? document.body
	device.querySelector('.finale-fx')?.remove()
	const fx = document.createElement('div')
	fx.className = 'finale-fx'
	fx.style.setProperty('--c1', rune.colors[0])
	fx.style.setProperty('--c2', rune.colors[1])
	fx.style.setProperty('--c3', rune.colors[2])
	fx.innerHTML =
		'<div class="veil"></div><div class="bloom"></div><canvas class="unbox"></canvas>'
	root.before(fx)

	let skipped = false
	const alive = () => finale.isConnected && !skipped
	const cancel = () => {
		skipped = true
		window.removeEventListener('resize', onResize)
		sound.cancelRise()
	}

	function reveal(fast) {
		finale.classList.remove('unboxing')
		finale.classList.add('open')
		fx.classList.add('open')
		if (fast) {
			finale.classList.add('fast')
			fx.classList.add('fast')
			fx.querySelector('.unbox')?.remove()
			number.textContent = String(target)
			opened?.()
			return
		}
		sound.play('bloom')
		haptic('notify', 'success')
		opened?.()
		snow.fall(6, 14)
		const start = performance.now()
		let ticked = 0
		const step = now => {
			if (!finale.isConnected) return
			const t = Math.max(0, Math.min(1, (now - start) / 1100)),
				shown = String(Math.round(target * (1 - (1 - t) ** 3)))
			if (shown !== number.textContent && now - ticked > 65) {
				ticked = now
				sound.play('tick', 0, t)
			}
			number.textContent = shown
			if (t < 1) requestAnimationFrame(step)
			else {
				sound.play('land')
				haptic('impact', 'light')
			}
		}
		requestAnimationFrame(step)
	}

	if (instant) {
		reveal(true)
		return cancel
	}

	number.textContent = '0'
	finale.classList.add('unboxing')

	finale.addEventListener(
		'click',
		() => {
			if (!finale.classList.contains('unboxing')) return
			skipped = true
			sound.cancelRise()
			reveal(true)
		},
		{ once: true }
	)

	runUnbox(fx.querySelector('.unbox'), {
		year: recap.year,
		colors: rune.colors,
		alive,
		haptic,
		onOpen: () => {
			if (!alive()) return
			reveal(false)
		}
	})

	return cancel
}
