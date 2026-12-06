import { type Canvas, type SKRSContext2D, createCanvas } from '@napi-rs/canvas'
import type { ChartConfiguration, ChartItem } from 'chart.js'
import ChartDataLabels, {
	type Context as DataLabelContext
} from 'chartjs-plugin-datalabels'

import { POLL_TIME_ZONE } from '../helpers/calendar.ts'

// The datalabels plugin uses Chart.js's CommonJS element classes for instanceof checks.
const { Chart }: typeof import('chart.js/auto') = require('chart.js/auto')

const FONT_STACK =
	'"Plus Jakarta Sans", "Liberation Sans", "Noto Sans", "Noto Color Emoji", sans-serif'

const HISTORY_W = 1600
const HISTORY_H = 840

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

const backdropCache = new Map<boolean, Canvas>()

function getHistoryBackdrop(spectrum: boolean): Canvas {
	const cached = backdropCache.get(spectrum)
	if (cached) return cached

	const canvas = createCanvas(HISTORY_W, HISTORY_H)
	const ctx = canvas.getContext('2d')

	ctx.fillStyle = '#06080d'
	ctx.fillRect(0, 0, HISTORY_W, HISTORY_H)

	const topLeft = ctx.createRadialGradient(
		HISTORY_W * 0.18,
		-HISTORY_H * 0.08,
		0,
		HISTORY_W * 0.18,
		-HISTORY_H * 0.08,
		HISTORY_W * 0.62
	)
	topLeft.addColorStop(0, 'rgba(52, 222, 194, 0.14)')
	topLeft.addColorStop(0.55, 'rgba(52, 222, 194, 0.03)')
	topLeft.addColorStop(1, 'rgba(6, 8, 13, 0)')
	ctx.fillStyle = topLeft
	ctx.fillRect(0, 0, HISTORY_W, HISTORY_H)

	const topRight = ctx.createRadialGradient(
		HISTORY_W * 0.88,
		HISTORY_H * 0.12,
		0,
		HISTORY_W * 0.88,
		HISTORY_H * 0.12,
		HISTORY_W * 0.54
	)
	topRight.addColorStop(0, 'rgba(138, 126, 255, 0.11)')
	topRight.addColorStop(0.55, 'rgba(138, 126, 255, 0.025)')
	topRight.addColorStop(1, 'rgba(6, 8, 13, 0)')
	ctx.fillStyle = topRight
	ctx.fillRect(0, 0, HISTORY_W, HISTORY_H)

	if (spectrum) {
		const bottomWarm = ctx.createRadialGradient(
			HISTORY_W * 0.25,
			HISTORY_H * 0.92,
			0,
			HISTORY_W * 0.25,
			HISTORY_H * 0.92,
			HISTORY_W * 0.48
		)
		bottomWarm.addColorStop(0, 'rgba(242, 99, 124, 0.075)')
		bottomWarm.addColorStop(1, 'rgba(6, 8, 13, 0)')
		ctx.fillStyle = bottomWarm
		ctx.fillRect(0, 0, HISTORY_W, HISTORY_H)
	}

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

async function renderChart<T extends 'line' | 'bar'>(
	width: number,
	height: number,
	config: ChartConfiguration<T>
) {
	const canvas = createCanvas(width, height)
	const ctx = canvas.getContext('2d')
	const chart = new Chart(canvas as unknown as ChartItem, config)
	try {
		// Fill behind the chart so axes and labels stay readable in dark Telegram themes.
		ctx.globalCompositeOperation = 'destination-over'
		ctx.fillStyle = '#ffffff'
		ctx.fillRect(0, 0, width, height)
		return await canvas.encode('png')
	} finally {
		chart.destroy()
	}
}

type Point = { date: Date; value: number }

export type Dataset = { userId: number; label: string; points: Point[] }

type BoardChartEntry = { name: string; average: number }
type BoardChartColumn = {
	title: string
	entries: BoardChartEntry[]
}

async function generateChart(userDatasets: Dataset[], averagePoints: Point[]) {
	const spectrum = userDatasets.length === 1
	const canvas = createCanvas(HISTORY_W, HISTORY_H)
	const ctx = canvas.getContext('2d')

	ctx.drawImage(getHistoryBackdrop(spectrum), 0, 0)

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
			ctx.lineWidth = 10
			ctx.globalAlpha = 0.16
			ctx.lineCap = 'round'
			ctx.lineJoin = 'round'
			ctx.stroke()
			ctx.restore()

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
		ctx.globalAlpha = 0.26
		ctx.beginPath()
		ctx.arc(lastPt[0], lastPt[1], 14, 0, Math.PI * 2)
		ctx.fill()
		ctx.globalAlpha = 1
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

	return await canvas.encode('jpeg', 94)
}

async function generateBoardsChart(columns: BoardChartColumn[]) {
	const heatStyle = (average: number) => {
		if (average <= -1.5)
			return { fill: '#d98282', text: '#381616', line: '#e2a08e' }
		if (average <= -0.75)
			return { fill: '#e2a08e', text: '#3a1d17', line: '#e8c19c' }
		if (average < -0.1)
			return { fill: '#e8c19c', text: '#3a2915', line: '#e5d69a' }
		if (average <= 0.1)
			return { fill: '#e5d69a', text: '#332b0e', line: '#c7d4a5' }
		if (average < 0.75)
			return { fill: '#c7d4a5', text: '#273016', line: '#9fbd9d' }
		if (average < 1.5)
			return { fill: '#9fbd9d', text: '#17301b', line: '#79a58a' }
		return { fill: '#79a58a', text: '#10291a', line: '#608d75' }
	}
	const rowCount = Math.max(1, ...columns.map(column => column.entries.length))
	const truncate = (value: string) => {
		const characters = [...value]
		return characters.length > 20
			? `${characters.slice(0, 19).join('')}…`
			: value
	}
	const datasets = Array.from({ length: rowCount }, (_, datasetIndex) => {
		const entryIndex = rowCount - 1 - datasetIndex
		const entries = columns.map(column => column.entries[entryIndex])
		const positions = entries.map(entry => (entry ? `${entryIndex + 1}.` : ''))
		const names = entries.map((entry, columnIndex) => {
			if (entry) return truncate(entry.name)
			return columns[columnIndex].entries.length === 0 && entryIndex === 0
				? '—'
				: ''
		})
		const values = entries.map(entry =>
			entry ? `${entry.average > 0 ? '+' : ''}${entry.average.toFixed(2)}` : ''
		)
		const styles = entries.map((entry, columnIndex) =>
			entry
				? columnIndex === 2
					? { fill: '#8b674c', text: '#ffffff', line: '#75533e' }
					: heatStyle(entry.average)
				: {
						fill: 'rgba(0, 0, 0, 0)',
						text: '#9ca3af',
						line: 'rgba(0, 0, 0, 0)'
					}
		)
		const poops = entries.map((entry, columnIndex) => {
			if (!entry || columnIndex !== 2) return []
			const count = Math.random() < 0.5 ? 2 : 3
			return Array.from({ length: count }, (_, poopIndex) => {
				const placeLeft =
					poopIndex === 0 || (poopIndex === 2 && Math.random() < 0.5)
				const angle = placeLeft
					? 174 + Math.random() * 12
					: -6 + Math.random() * 12
				return {
					angle,
					offset:
						poopIndex < 2 ? 58 + Math.random() * 14 : 30 + Math.random() * 14,
					rotation: -12 + Math.random() * 24
				}
			})
		})

		return {
			data: columns.map(() => 1),
			isHeader: false,
			positions,
			names,
			textColors: styles.map(style => style.text),
			values,
			poops,
			backgroundColor: styles.map(style => style.fill),
			borderColor: styles.map(style => style.line),
			borderWidth: entries.map(entry =>
				entry && entryIndex > 0 ? { top: 1, right: 0, bottom: 0, left: 0 } : 0
			),
			inflateAmount: 1,
			borderRadius: entries.map((entry, columnIndex) => {
				if (!entry) return 0
				const isTop = entryIndex === 0
				const isBottom = entryIndex === columns[columnIndex].entries.length - 1
				return {
					topLeft: isTop ? 7 : 0,
					topRight: isTop ? 7 : 0,
					bottomLeft: isBottom ? 7 : 0,
					bottomRight: isBottom ? 7 : 0
				}
			}),
			borderSkipped: false as const
		}
	})
	const headerDataset = {
		data: columns.map(() => 1),
		isHeader: true,
		positions: columns.map(() => ''),
		names: columns.map(column => column.title),
		textColors: columns.map(() => '#4b5563'),
		values: columns.map(() => ''),
		poops: columns.map(() => []),
		backgroundColor: columns.map(() => 'rgba(0, 0, 0, 0)'),
		borderColor: columns.map(() => 'rgba(0, 0, 0, 0)'),
		borderWidth: 0
	}

	const rows = [...datasets, headerDataset]
	const row = (context: DataLabelContext) => rows[context.datasetIndex]
	function decoration(index: number) {
		const item = (ctx: DataLabelContext) =>
			row(ctx).poops[ctx.dataIndex]?.[index]
		return {
			display: (ctx: DataLabelContext) => Boolean(item(ctx)),
			anchor: 'center' as const,
			align: (ctx: DataLabelContext) => item(ctx)?.angle ?? 0,
			offset: (ctx: DataLabelContext) => item(ctx)?.offset ?? 0,
			rotation: (ctx: DataLabelContext) => (item(ctx)?.rotation ?? 0) + 180,
			color: 'rgba(255, 246, 225, 0.5)',
			font: { size: 21, family: 'Noto Color Emoji' },
			formatter: () => '👍'
		}
	}
	return renderChart(1200, Math.max(240, 80 + rowCount * 60), {
		type: 'bar',
		plugins: [ChartDataLabels],
		data: {
			labels: columns.map(column => column.title),
			datasets: rows
		},
		options: {
			animation: false,
			responsive: false,
			layout: { padding: { left: 28, right: 28, bottom: 16 } },
			datasets: { bar: { barPercentage: 0.9, categoryPercentage: 0.92 } },
			plugins: {
				legend: { display: false },
				datalabels: {
					clip: true,
					labels: {
						poop1: decoration(0),
						poop2: decoration(1),
						poop3: decoration(2),
						position: {
							display(context: DataLabelContext) {
								return !row(context).isHeader
							},
							anchor: 'center',
							align: 180,
							offset: 123,
							color(context: DataLabelContext) {
								return row(context).textColors[context.dataIndex]
							},
							font: { size: 16, weight: 'bold' },
							formatter(_value: number, context: DataLabelContext) {
								return row(context).positions[context.dataIndex]
							}
						},
						name: {
							anchor: 'center',
							align: 'center',
							color(context: DataLabelContext) {
								return row(context).textColors[context.dataIndex]
							},
							font(context: DataLabelContext) {
								return row(context).isHeader
									? { size: 29, weight: 'bold' }
									: { size: 18, weight: 'bold' }
							},
							formatter(_value: number, context: DataLabelContext) {
								return row(context).names[context.dataIndex]
							}
						},
						value: {
							display(context: DataLabelContext) {
								return !row(context).isHeader
							},
							anchor: 'center',
							align: 0,
							offset: 97,
							color(context: DataLabelContext) {
								return row(context).textColors[context.dataIndex]
							},
							font: { size: 17, weight: 'bold' },
							formatter(_value: number, context: DataLabelContext) {
								return row(context).values[context.dataIndex]
							}
						}
					}
				}
			},
			scales: {
				x: {
					stacked: true,
					display: false
				},
				y: {
					display: false,
					stacked: true,
					min: 0,
					max: rowCount + 1
				}
			}
		}
	})
}

export { generateBoardsChart, generateChart }
export type { Point }
