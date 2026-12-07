import { type Canvas, type SKRSContext2D, createCanvas } from '@napi-rs/canvas'

import { POLL_TIME_ZONE } from '../helpers/calendar.ts'

const FONT_STACK =
	'"Plus Jakarta Sans", "Liberation Sans", "Noto Sans", "Noto Sans Math", "Noto Sans Symbols", "Noto Sans Symbols 2", "Noto Sans CJK SC", "Noto Sans CJK JP", "Noto Color Emoji", "Symbola", sans-serif'

const HISTORY_W = 1600
const HISTORY_H = 840
const HISTORY_SCALE = 1.6
const HISTORY_OUT_W = Math.round(HISTORY_W * HISTORY_SCALE)
const HISTORY_OUT_H = Math.round(HISTORY_H * HISTORY_SCALE)

const SERIES_COLORS = [
	'#34dec2',
	'#a38bff',
	'#f59b62',
	'#f2637c',
	'#69b8ff',
	'#ffe07a'
]

const Y_TICKS = [
	{ v: 2, label: '+2', color: '#34dec2' },
	{ v: 1, label: '+1', color: '#77d99e' },
	{ v: 0, label: '0', color: '#7f93b0' },
	{ v: -1, label: '−1', color: '#f59b62' },
	{ v: -2, label: '−2', color: '#f2637c' }
] as const

const dayKeyFormatter = new Intl.DateTimeFormat('en-CA', {
	timeZone: POLL_TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
})
const monthFormatter = new Intl.DateTimeFormat('en-US', {
	timeZone: POLL_TIME_ZONE,
	month: 'short'
})
const shortDateFormatter = new Intl.DateTimeFormat('en-US', {
	timeZone: POLL_TIME_ZONE,
	month: 'short',
	day: 'numeric'
})
const yearFormatter = new Intl.DateTimeFormat('en-US', {
	timeZone: POLL_TIME_ZONE,
	year: '2-digit'
})

const dayKey = (date: Date) => dayKeyFormatter.format(date)

const formatSigned = (v: number) => {
	const rounded = Math.abs(v) < 0.005 ? 0 : v
	if (rounded > 0) return `+${rounded.toFixed(2)}`
	if (rounded < 0) return `−${Math.abs(rounded).toFixed(2)}`
	return '0.00'
}

const moodColor = (v: number) => {
	if (v >= 0.75) return '#34dec2'
	if (v >= 0.15) return '#77d99e'
	if (v > -0.15) return '#9db4d6'
	if (v > -0.75) return '#f59b62'
	return '#f2637c'
}

const BOARD_MOOD_STOPS: [number, [number, number, number]][] = [
	[-2.0, [255, 46, 95]],
	[-1.25, [245, 77, 132]],
	[-0.8, [223, 102, 184]],
	[-0.35, [168, 132, 245]],
	[0.0, [142, 170, 214]],
	[0.5, [140, 217, 124]],
	[0.9, [82, 224, 160]],
	[1.3, [38, 232, 200]],
	[2.0, [0, 245, 212]]
]

const boardMoodColor = (v: number) => {
	const clamped = Math.max(-2, Math.min(2, v))
	for (let i = 0; i < BOARD_MOOD_STOPS.length - 1; i++) {
		const [v0, c0] = BOARD_MOOD_STOPS[i]
		const [v1, c1] = BOARD_MOOD_STOPS[i + 1]
		if (clamped <= v1) {
			const t = (clamped - v0) / (v1 - v0)
			const r = Math.round(c0[0] + (c1[0] - c0[0]) * t)
			const g = Math.round(c0[1] + (c1[1] - c0[1]) * t)
			const b = Math.round(c0[2] + (c1[2] - c0[2]) * t)
			return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
		}
	}
	return '#00f5d4'
}

const backdropCache = new Map<boolean, Canvas>()

function paintOledBackdrop(
	ctx: SKRSContext2D,
	w: number,
	h: number,
	warm: boolean
) {
	ctx.fillStyle = '#06080d'
	ctx.fillRect(0, 0, w, h)

	const topLeft = ctx.createRadialGradient(
		w * 0.18,
		-h * 0.08,
		0,
		w * 0.18,
		-h * 0.08,
		w * 0.62
	)
	topLeft.addColorStop(0, 'rgba(52, 222, 194, 0.14)')
	topLeft.addColorStop(0.55, 'rgba(52, 222, 194, 0.03)')
	topLeft.addColorStop(1, 'rgba(6, 8, 13, 0)')
	ctx.fillStyle = topLeft
	ctx.fillRect(0, 0, w, h)

	const topRight = ctx.createRadialGradient(
		w * 0.88,
		h * 0.12,
		0,
		w * 0.88,
		h * 0.12,
		w * 0.54
	)
	topRight.addColorStop(0, 'rgba(138, 126, 255, 0.11)')
	topRight.addColorStop(0.55, 'rgba(138, 126, 255, 0.025)')
	topRight.addColorStop(1, 'rgba(6, 8, 13, 0)')
	ctx.fillStyle = topRight
	ctx.fillRect(0, 0, w, h)

	if (warm) {
		const bottomWarm = ctx.createRadialGradient(
			w * 0.25,
			h * 0.92,
			0,
			w * 0.25,
			h * 0.92,
			w * 0.48
		)
		bottomWarm.addColorStop(0, 'rgba(242, 99, 124, 0.075)')
		bottomWarm.addColorStop(1, 'rgba(6, 8, 13, 0)')
		ctx.fillStyle = bottomWarm
		ctx.fillRect(0, 0, w, h)
	}
}

function getHistoryBackdrop(spectrum: boolean): Canvas {
	const cached = backdropCache.get(spectrum)
	if (cached) return cached

	const canvas = createCanvas(HISTORY_OUT_W, HISTORY_OUT_H)
	const ctx = canvas.getContext('2d')
	ctx.scale(HISTORY_SCALE, HISTORY_SCALE)
	paintOledBackdrop(ctx, HISTORY_W, HISTORY_H, spectrum)

	backdropCache.set(spectrum, canvas)
	return canvas
}

function traceSmooth(ctx: SKRSContext2D, pts: [number, number][]) {
	if (pts.length < 2) return
	ctx.beginPath()
	ctx.moveTo(pts[0][0], pts[0][1])
	for (let i = 0; i < pts.length - 1; i++) {
		const p0 = pts[Math.max(0, i - 1)]
		const p1 = pts[i]
		const p2 = pts[i + 1]
		const p3 = pts[Math.min(pts.length - 1, i + 2)]
		const minY = Math.min(p1[1], p2[1])
		const maxY = Math.max(p1[1], p2[1])
		const cp1x = p1[0] + (p2[0] - p0[0]) / 6
		const cp1y = Math.max(minY, Math.min(maxY, p1[1] + (p2[1] - p0[1]) / 6))
		const cp2x = p2[0] - (p3[0] - p1[0]) / 6
		const cp2y = Math.max(minY, Math.min(maxY, p2[1] - (p3[1] - p1[1]) / 6))
		ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2[0], p2[1])
	}
}

function truncateLabel(value: string, max = 18) {
	const chars = [...value]
	return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : value
}

function fitText(ctx: SKRSContext2D, value: string, maxWidth: number) {
	if (ctx.measureText(value).width <= maxWidth) return value
	const chars = [...value]
	while (
		chars.length > 1 &&
		ctx.measureText(`${chars.join('')}…`).width > maxWidth
	) {
		chars.pop()
	}
	return `${chars.join('')}…`
}

function hexAlpha(hex: string, alpha: number) {
	const r = Number.parseInt(hex.slice(1, 3), 16)
	const g = Number.parseInt(hex.slice(3, 5), 16)
	const b = Number.parseInt(hex.slice(5, 7), 16)
	return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function traceRoundedRect(
	ctx: SKRSContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number
) {
	const rr = Math.min(r, w / 2, h / 2)
	ctx.beginPath()
	ctx.moveTo(x + rr, y)
	ctx.arcTo(x + w, y, x + w, y + h, rr)
	ctx.arcTo(x + w, y + h, x, y + h, rr)
	ctx.arcTo(x, y + h, x, y, rr)
	ctx.arcTo(x, y, x + w, y, rr)
	ctx.closePath()
}

type Point = { date: Date; value: number }

export type Dataset = { userId: number; label: string; points: Point[] }

type BoardChartEntry = { name: string; average: number }
export type BoardChartColumn = {
	title: string
	entries: BoardChartEntry[]
}

async function generateChart(userDatasets: Dataset[], averagePoints: Point[]) {
	const spectrum = userDatasets.length === 1
	const canvas = createCanvas(HISTORY_OUT_W, HISTORY_OUT_H)
	const ctx = canvas.getContext('2d')

	ctx.drawImage(getHistoryBackdrop(spectrum), 0, 0)
	ctx.scale(HISTORY_SCALE, HISTORY_SCALE)

	// Unified sorted timeline across all users (falls back to average dates if empty).
	const dateMap = new Map<string, Date>()
	const allPoints = userDatasets.flatMap(d => d.points)
	for (const pt of allPoints.length ? allPoints : averagePoints) {
		const k = dayKey(pt.date)
		if (!dateMap.has(k)) dateMap.set(k, pt.date)
	}
	const timeline = [...dateMap.entries()].sort(
		(a, b) => a[1].getTime() - b[1].getTime()
	)
	const indexByKey = new Map(timeline.map(([k], i) => [k, i]))

	const padL = 104
	const padR = 122
	const padB = 86

	// Prepare inline multi-user-style legend items (always same layout, wraps cleanly).
	const series = userDatasets.map((ds, i) => {
		const byKey = new Map<string, number>()
		for (const pt of ds.points) byKey.set(dayKey(pt.date), pt.value)
		const indexed: { i: number; v: number }[] = []
		for (const [k, idx] of indexByKey) {
			const v = byKey.get(k)
			if (v !== undefined) indexed.push({ i: idx, v })
		}
		const lastV = indexed.at(-1)?.v
		const color = spectrum
			? lastV !== undefined
				? moodColor(lastV)
				: SERIES_COLORS[0]
			: SERIES_COLORS[i % SERIES_COLORS.length]
		return {
			name: truncateLabel(ds.label),
			color,
			indexed
		}
	})

	const avgByKey = new Map<string, number>()
	for (const pt of averagePoints) avgByKey.set(dayKey(pt.date), pt.value)
	const avgIndexed: { i: number; v: number }[] = []
	for (const [k, idx] of indexByKey) {
		const v = avgByKey.get(k)
		if (v !== undefined) avgIndexed.push({ i: idx, v })
	}

	// Layout & draw inline legend (wraps to row 2 when 5–6 users have long names).
	ctx.textBaseline = 'middle'
	ctx.textAlign = 'left'
	const maxLegendX = HISTORY_W - padR + 36
	let lx = padL
	let ly = 56
	let legendRows = 1
	const drawLegendItem = (
		label: string,
		kind: 'dot' | 'dash',
		color: string
	) => {
		ctx.font =
			kind === 'dot' ? `700 26px ${FONT_STACK}` : `600 24px ${FONT_STACK}`
		const textW = ctx.measureText(label).width
		const leadW = kind === 'dot' ? 24 : 34
		const itemW = leadW + textW
		if (lx > padL && lx + itemW > maxLegendX) {
			lx = padL
			ly += 38
			legendRows++
		}
		if (kind === 'dot') {
			ctx.fillStyle = color
			ctx.beginPath()
			ctx.arc(lx + 7, ly, 7, 0, Math.PI * 2)
			ctx.fill()
			ctx.fillStyle = '#ffffff'
		} else {
			ctx.save()
			ctx.strokeStyle = 'rgba(255, 220, 138, 0.65)'
			ctx.lineWidth = 3.2
			ctx.setLineDash([8, 5])
			ctx.beginPath()
			ctx.moveTo(lx, ly)
			ctx.lineTo(lx + 24, ly)
			ctx.stroke()
			ctx.restore()
			ctx.fillStyle = 'rgba(255, 224, 150, 0.72)'
		}
		ctx.fillText(label, lx + leadW, ly + 1)
		lx += itemW + 38
	}

	for (const s of series) drawLegendItem(s.name, 'dot', s.color)
	if (avgIndexed.length)
		drawLegendItem('Average', 'dash', 'rgba(255, 220, 138, 0.65)')

	const padT = legendRows > 1 ? 148 : 114
	const plotW = HISTORY_W - padL - padR
	const plotH = HISTORY_H - padT - padB
	const nSteps = Math.max(1, timeline.length - 1)
	const xAt = (idx: number) =>
		timeline.length <= 1 ? padL + plotW * 0.5 : padL + (idx / nSteps) * plotW
	const yAt = (v: number) =>
		padT + ((2 - Math.max(-2, Math.min(2, v))) / 4) * plotH
	const yZero = yAt(0)

	// Horizontal hairlines + colour-coded Y ticks (zero vertical gridlines).
	ctx.font = `600 22px ${FONT_STACK}`
	ctx.textAlign = 'right'
	ctx.textBaseline = 'middle'
	for (const tk of Y_TICKS) {
		const y = yAt(tk.v)
		ctx.save()
		if (tk.v === 0) {
			ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)'
			ctx.lineWidth = 1.6
			ctx.setLineDash([6, 8])
		} else {
			ctx.strokeStyle = 'rgba(255, 255, 255, 0.065)'
			ctx.lineWidth = 1.2
		}
		ctx.beginPath()
		ctx.moveTo(padL, y)
		ctx.lineTo(HISTORY_W - padR, y)
		ctx.stroke()
		ctx.restore()

		ctx.fillStyle = tk.color
		ctx.globalAlpha = tk.v === 0 ? 0.55 : 0.72
		ctx.beginPath()
		ctx.arc(padL - 58, y, 4, 0, Math.PI * 2)
		ctx.fill()
		ctx.globalAlpha = 1

		ctx.fillStyle =
			tk.v === 0 ? 'rgba(246, 248, 251, 0.74)' : 'rgba(246, 248, 251, 0.44)'
		ctx.fillText(tk.label, padL - 18, y)
	}

	// Clean horizontal X-axis month/date markers (never rotated).
	if (timeline.length > 0) {
		const spanDays =
			(timeline[timeline.length - 1][1].getTime() - timeline[0][1].getTime()) /
			86_400_000
		const ticks: { x: number; label: string }[] = []
		if (spanDays >= 40) {
			let prevMonth = ''
			let prevYear = ''
			for (let i = 0; i < timeline.length; i++) {
				const date = timeline[i][1]
				const m = monthFormatter.format(date)
				const y = yearFormatter.format(date)
				const key = `${y}-${m}`
				if (key !== prevMonth) {
					const x = xAt(i)
					if (!ticks.length || x - ticks[ticks.length - 1].x >= 115) {
						const label = prevYear && y !== prevYear ? `${m} '${y}` : m
						ticks.push({ x, label })
						prevYear = y
					}
					prevMonth = key
				}
			}
		} else {
			const maxTicks = Math.min(timeline.length, 6)
			const step = maxTicks > 1 ? (timeline.length - 1) / (maxTicks - 1) : 1
			for (let t = 0; t < maxTicks; t++) {
				const idx = Math.round(t * step)
				ticks.push({
					x: xAt(idx),
					label: shortDateFormatter.format(timeline[idx][1])
				})
			}
		}

		ctx.font = `600 22px ${FONT_STACK}`
		ctx.fillStyle = 'rgba(246, 248, 251, 0.44)'
		ctx.textAlign = 'center'
		ctx.textBaseline = 'top'
		for (const tk of ticks) {
			ctx.fillText(tk.label, tk.x, HISTORY_H - padB + 22)
			ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)'
			ctx.lineWidth = 1.2
			ctx.beginPath()
			ctx.moveTo(tk.x, HISTORY_H - padB)
			ctx.lineTo(tk.x, HISTORY_H - padB + 8)
			ctx.stroke()
		}
	}

	// Subordinate global Average curve (dashed champagne reference, no value label).
	if (avgIndexed.length >= 2) {
		const avgPts: [number, number][] = avgIndexed.map(({ i, v }) => [
			xAt(i),
			yAt(v)
		])
		ctx.save()
		traceSmooth(ctx, avgPts)
		ctx.strokeStyle = 'rgba(255, 218, 132, 0.56)'
		ctx.lineWidth = 3.2
		ctx.setLineDash([10, 8])
		ctx.lineCap = 'round'
		ctx.stroke()
		ctx.restore()
	}

	// Primary user curves.
	const endBadges: { y: number; value: number; color: string }[] = []
	for (const s of series) {
		if (!s.indexed.length) continue
		const pts: [number, number][] = s.indexed.map(({ i, v }) => [
			xAt(i),
			yAt(v)
		])
		const lastPt = pts[pts.length - 1]
		const lastV = s.indexed[s.indexed.length - 1].v

		if (spectrum && pts.length >= 2) {
			ctx.save()
			traceSmooth(ctx, pts)
			ctx.lineTo(lastPt[0], yZero)
			ctx.lineTo(pts[0][0], yZero)
			ctx.closePath()
			const fillGrad = ctx.createLinearGradient(0, padT, 0, padT + plotH)
			fillGrad.addColorStop(0.0, 'rgba(52, 222, 194, 0.34)')
			fillGrad.addColorStop(0.32, 'rgba(119, 217, 158, 0.18)')
			fillGrad.addColorStop(0.5, 'rgba(127, 147, 176, 0.02)')
			fillGrad.addColorStop(0.68, 'rgba(245, 155, 98, 0.18)')
			fillGrad.addColorStop(1.0, 'rgba(242, 99, 124, 0.34)')
			ctx.fillStyle = fillGrad
			ctx.fill()
			ctx.restore()
		}

		let strokeStyle:
			| string
			| ReturnType<SKRSContext2D['createLinearGradient']> = s.color
		if (spectrum) {
			const lg = ctx.createLinearGradient(0, padT, 0, padT + plotH)
			lg.addColorStop(0.0, '#34dec2')
			lg.addColorStop(0.24, '#34dec2')
			lg.addColorStop(0.41, '#77d99e')
			lg.addColorStop(0.5, '#9db4d6')
			lg.addColorStop(0.59, '#f59b62')
			lg.addColorStop(0.78, '#f2637c')
			lg.addColorStop(1.0, '#f2637c')
			strokeStyle = lg
		}

		if (pts.length >= 2) {
			ctx.save()
			traceSmooth(ctx, pts)
			ctx.strokeStyle = strokeStyle
			ctx.lineWidth = spectrum ? 5 : 4.4
			ctx.lineCap = 'round'
			ctx.lineJoin = 'round'
			ctx.stroke()
			ctx.restore()
		}

		// Clean endpoint dot (zero bead clutter).
		ctx.save()
		ctx.fillStyle = s.color
		ctx.beginPath()
		ctx.arc(lastPt[0], lastPt[1], 6.8, 0, Math.PI * 2)
		ctx.fill()
		ctx.strokeStyle = '#06080d'
		ctx.lineWidth = 2.6
		ctx.stroke()
		ctx.restore()

		endBadges.push({ y: lastPt[1], value: lastV, color: s.color })
	}

	// Right-edge latest user value callouts with bidirectional anti-collision spreading.
	const minBadgeY = padT + 14
	const maxBadgeY = HISTORY_H - padB - 14
	const minGap = 32
	endBadges.sort((a, b) => a.y - b.y)
	for (let i = 0; i < endBadges.length; i++) {
		if (endBadges[i].y < minBadgeY) endBadges[i].y = minBadgeY
		if (i > 0 && endBadges[i].y - endBadges[i - 1].y < minGap) {
			endBadges[i].y = endBadges[i - 1].y + minGap
		}
	}
	for (let i = endBadges.length - 1; i >= 0; i--) {
		if (endBadges[i].y > maxBadgeY) endBadges[i].y = maxBadgeY
		if (
			i < endBadges.length - 1 &&
			endBadges[i + 1].y - endBadges[i].y < minGap
		) {
			endBadges[i].y = endBadges[i + 1].y - minGap
		}
	}
	ctx.font = `700 23px ${FONT_STACK}`
	ctx.textAlign = 'left'
	ctx.textBaseline = 'middle'
	for (const b of endBadges) {
		ctx.fillStyle = b.color
		ctx.fillText(formatSigned(b.value), HISTORY_W - padR + 20, b.y)
	}

	return await canvas.encode('jpeg', 98)
}

const BOARD_SCALE = 1.6
const BOARD_ACCENTS: Record<string, string> = {
	Happiest: '#26e8c8',
	Saddest: '#ff3b72',
	Idiots: '#b57c45'
}

async function generateBoardsChart(columns: BoardChartColumn[]) {
	const visible = columns.filter(
		column => column.entries.length > 0 || column.title !== 'Idiots'
	)
	const active = visible.length ? visible : columns
	const colCount = active.length
	const logicalW = colCount === 3 ? 1600 : colCount === 2 ? 1140 : 640
	const padX = 48
	const colGap = colCount === 3 ? 44 : 48
	const colW = (logicalW - padX * 2 - colGap * (colCount - 1)) / colCount

	const rowCount = Math.max(1, ...active.map(column => column.entries.length))
	const padTop = 44
	const headerH = 54
	const rowH = 56
	const rowGap = 10
	const padBottom = 44
	const logicalH =
		padTop + headerH + rowCount * rowH + (rowCount - 1) * rowGap + padBottom

	const outW = Math.round(logicalW * BOARD_SCALE)
	const outH = Math.round(logicalH * BOARD_SCALE)
	const canvas = createCanvas(outW, outH)
	const ctx = canvas.getContext('2d')
	ctx.scale(BOARD_SCALE, BOARD_SCALE)

	paintOledBackdrop(ctx, logicalW, logicalH, true)

	const bodyBottom =
		padTop + headerH + rowCount * rowH + (rowCount - 1) * rowGap

	for (let ci = 0; ci < colCount; ci++) {
		const col = active[ci]
		const colX = padX + ci * (colW + colGap)
		const isIdiot = col.title === 'Idiots'
		const accent = BOARD_ACCENTS[col.title] ?? '#34dec2'

		if (ci > 0) {
			const divX = colX - colGap / 2
			ctx.strokeStyle = 'rgba(255, 255, 255, 0.065)'
			ctx.lineWidth = 1.4
			ctx.beginPath()
			ctx.moveTo(divX, padTop)
			ctx.lineTo(divX, bodyBottom)
			ctx.stroke()
		}

		const headerY = padTop + 16
		ctx.fillStyle = accent
		ctx.beginPath()
		ctx.arc(colX + 7, headerY, 6.5, 0, Math.PI * 2)
		ctx.fill()

		ctx.font = `800 28px ${FONT_STACK}`
		ctx.fillStyle = '#ffffff'
		ctx.textAlign = 'left'
		ctx.textBaseline = 'middle'
		ctx.fillText(col.title, colX + 24, headerY + 1)

		if (col.entries.length === 0) {
			ctx.font = `600 23px ${FONT_STACK}`
			ctx.fillStyle = 'rgba(246, 248, 251, 0.3)'
			ctx.fillText('—', colX + 16, padTop + headerH + rowH / 2)
			continue
		}

		for (let ri = 0; ri < col.entries.length; ri++) {
			const entry = col.entries[ri]
			const rowY = padTop + headerH + ri * (rowH + rowGap)
			const midY = rowY + rowH / 2
			const vc = isIdiot ? '#b57c45' : boardMoodColor(entry.average)
			const rightPad = 16
			const valueX = colX + colW - rightPad
			let scoreText = ''
			let scoreW = 36
			if (!isIdiot) {
				scoreText = formatSigned(entry.average)
				ctx.font = `700 22px ${FONT_STACK}`
				scoreW = ctx.measureText(scoreText).width
			}

			const maxBarW = Math.max(48, colW - rightPad - scoreW - 18)
			const fillRatio = Math.max(0.14, Math.min(1, Math.abs(entry.average) / 2))
			const fillW = Math.round(maxBarW * fillRatio)

			ctx.save()
			traceRoundedRect(ctx, colX, rowY, colW, rowH, 12)
			ctx.fillStyle = 'rgba(255, 255, 255, 0.024)'
			ctx.fill()
			ctx.clip()

			const grad = ctx.createLinearGradient(colX, rowY, colX + fillW, rowY)
			grad.addColorStop(0, hexAlpha(vc, 0.27))
			grad.addColorStop(1, hexAlpha(vc, 0.065))
			ctx.fillStyle = grad
			ctx.fillRect(colX, rowY, fillW, rowH)

			ctx.fillStyle = hexAlpha(vc, 0.56)
			ctx.fillRect(colX + fillW - 2, rowY, 2, rowH)
			ctx.restore()

			ctx.font = `${ri === 0 ? 800 : 700} 20px ${FONT_STACK}`
			ctx.fillStyle = ri === 0 ? accent : 'rgba(246, 248, 251, 0.42)'
			ctx.textAlign = 'left'
			ctx.textBaseline = 'middle'
			ctx.fillText(String(ri + 1), colX + 16, midY + 1)

			ctx.textAlign = 'right'
			if (isIdiot) {
				ctx.font = `24px ${FONT_STACK}`
				ctx.fillStyle = '#ffffff'
				ctx.fillText('💩', valueX, midY + 1)
			} else {
				ctx.font = `700 22px ${FONT_STACK}`
				ctx.fillStyle = vc
				ctx.fillText(scoreText, valueX, midY + 1)
			}

			const nameX = colX + 50
			const maxNameW = Math.max(60, colW - 50 - rightPad - scoreW - 14)
			ctx.font = `${ri === 0 ? 700 : 600} 23px ${FONT_STACK}`
			ctx.textAlign = 'left'
			ctx.fillStyle = ri === 0 ? '#ffffff' : '#f6f8fb'
			ctx.fillText(fitText(ctx, entry.name, maxNameW), nameX, midY + 1)
		}
	}

	return await canvas.encode('jpeg', 98)
}

export { generateBoardsChart, generateChart }
export type { Point }
