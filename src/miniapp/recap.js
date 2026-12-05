import { startAurora } from './aurora.js'
import { finaleScreen, playFinale } from './finale.js'
import {
	NO_POLL_DAYS,
	buildRecap,
	distribution,
	palette,
	sum,
	weekdays
} from './metrics.js'
import { startSnow } from './snow.js'
import { averagePitch, ratingPitch, sound } from './sound.js'
import { startStars } from './stars.js'

const $ = q => document.querySelector(q)
const empty = 'rgba(255, 255, 255, 0.08)',
	names = [
		'Horrible news',
		'Bad day',
		'Usual day',
		'Great day',
		'Amazing news'
	],
	short = ['Horrible', 'Bad', 'Usual', 'Great', 'Amazing']
const months = [
	'Jan',
	'Feb',
	'Mar',
	'Apr',
	'May',
	'Jun',
	'Jul',
	'Aug',
	'Sep',
	'Oct',
	'Nov',
	'Dec'
]
const week = [
	'Monday',
	'Tuesday',
	'Wednesday',
	'Thursday',
	'Friday',
	'Saturday',
	'Sunday'
]
const dateFormat = new Intl.DateTimeFormat('en-US', {
	month: 'short',
	day: 'numeric',
	timeZone: 'UTC'
})
const DAY = 864e5
const d = i => new Date(Date.UTC(recap.year, 0, i + 1)),
	formatDay = i => dateFormat.format(d(i)),
	range = (a, b) =>
		a === b
			? formatDay(a)
			: `${formatDay(a)} – ${d(a).getUTCMonth() === d(b).getUTCMonth() ? d(b).getUTCDate() : formatDay(b)}`,
	signed = x => (x > 0 ? `+${x}` : String(x).replace('-', '−')),
	percent = (a, b) => (b ? Math.round((100 * a) / b) : 0),
	plural = (n, s) => `${n} ${s}${n === 1 ? '' : 's'}`,
	labelColor = n => (n === null ? empty : palette[n + 2]),
	average = values => signed(Number((sum(values) / values.length).toFixed(2)))

const afterTitles = [
	'After a tough day',
	'After a normal day',
	'After a great day'
]
const titles = {
	lights: 'Your year in lights',
	cal: 'Calendar',
	stretch0: 'Streak',
	stretch1: 'Another streak',
	bright: 'Brightest streak',
	mix: 'Ratings',
	after0: afterTitles[0],
	after1: afterTitles[1],
	after2: afterTitles[2],
	weekBest: 'Best weekday',
	weekUsual: 'Most usual weekday',
	weekWorst: 'Toughest weekday',
	month: 'Months',
	year: 'Year over year',
	rune: 'Your type',
	mate: 'Mood Mate'
}

let recap,
	pageIndex = 0,
	streakOn = false,
	finaleSeen = false

const heading = (text, sub = '') =>
	`<h1>${text}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}`
const big = (num, unit) =>
	`<h1 class="hero"><span class="big" data-count="${num}">${num}</span> <span class="unit">${unit}</span></h1>`
const stats = (items, className = '') =>
	`<dl class="stats ${className}">${items.map(([label, value]) => `<div><dd>${value}</dd><dt>${label}</dt></div>`).join('')}</dl>`
const legend = (unrated = true, noPoll = false) =>
	`<div class="legend">${palette.map((c, i) => `<span><i class="sw" style="--c:${c}"></i>${signed(i - 2)}</span>`).join('')}${unrated ? `<span><i class="sw" style="--c:${empty}"></i>Unrated</span>` : ''}${noPoll ? '<span><i class="sw nopoll"></i>No poll</span>' : ''}</div>`

/** Generate a tiny procedural monochrome film-grain tile once for `.grain`. */
function initGrain() {
	const el = $('.grain')
	if (!el) return
	const c = document.createElement('canvas')
	c.width = c.height = 160
	const ctx = c.getContext('2d')
	if (!ctx) return
	const img = ctx.createImageData(160, 160)
	let s = 7
	for (let i = 0; i < img.data.length; i += 4) {
		s = (s * 16807) % 2147483647
		const v = (s & 255) | 0
		img.data[i] = v
		img.data[i + 1] = v
		img.data[i + 2] = v
		img.data[i + 3] = 255
	}
	ctx.putImageData(img, 0, 0)
	el.style.backgroundImage = `url("${c.toDataURL('image/png')}")`
}

/**
 * Vertical aurora columns rising off the open night floor (zero gray well boxes).
 * Each column shakes snowflakes off its top cap the moment it finishes growing.
 */
function columns(items, className = '') {
	const cols = items.map((item, j) => {
		const h = Math.max(0, Math.min(1, item.h)) * 0.92
		const fill = item.segments
			? `<i class="stack-pillar" style="--h:${h.toFixed(4)}">${item.segments
					.map(([n, c]) => (n ? `<b style="flex:${n};--c:${c}"></b>` : ''))
					.join('')}</i>`
			: `<i class="pillar${item.muted ? ' muted' : ''}" style="--h:${h.toFixed(4)};--c:${item.color}"></i>`
		return `<div class="col${item.lead ? ' lead' : ''}" style="--i:${j}">
			<div class="pillar-track">
				<span class="cap-val">${item.top}</span>
				${fill}
			</div>
			<div class="col-foot">
				<span class="col-lbl">${item.label}</span>${item.sub ? `<small class="col-sub">${item.sub}</small>` : ''}
			</div>
		</div>`
	})
	return `<div class="cols-stage"><div class="cols ${className}">${cols.join('')}</div></div>`
}

/**
 * Screen 0: Your year in lights — mirrored vertical aurora curtains across all
 * days of the year (+1/+2 rising into sky, −1/−2 reflecting below 0), interactive drag-to-scrub.
 */
function lightsScreen() {
	return `${heading('Your year in lights')}
		<div class="horizon-wrap" role="img" aria-label="Year mood aurora across ${recap.values.length} rated days">
			<canvas class="horizon-cv"></canvas>
		</div>
		<div class="horizon-bar">
			<span class="h-date"><strong>Jan – Dec</strong> · ${recap.values.length} days</span>
			<span class="h-val"><i style="--c:${palette[4]}"></i>Drag sky</span>
		</div>`
}

function initLights(root) {
	const wrap = root.querySelector('.horizon-wrap')
	const cv = root.querySelector('.horizon-cv')
	if (!wrap || !cv) return
	const ctx = cv.getContext('2d')
	if (!ctx) return
	const dateEl = root.querySelector('.h-date')
	const valEl = root.querySelector('.h-val')
	let hoverIdx = -1
	let lastScrubIdx = -1

	function draw() {
		if (!wrap.isConnected) return
		const dpr = Math.min(2, devicePixelRatio || 1)
		const w = wrap.clientWidth || 340,
			h = wrap.clientHeight || 360
		if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
			cv.width = Math.round(w * dpr)
			cv.height = Math.round(h * dpr)
		}
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
		ctx.clearRect(0, 0, w, h)

		const pl = 34,
			pr = 18
		const midY = h * 0.49
		const maxAmp = h * 0.37

		for (let s = 0; s < 32; s++) {
			const sx = ((s * 83.1) % 1) * w
			const sy = ((s * 47.9) % 0.44) * h
			ctx.fillStyle = `rgba(255,255,255,${0.09 + (0.14 * ((s * 13) % 5)) / 5})`
			ctx.fillRect(sx, sy, 1.3, 1.3)
		}

		for (const [v, lbl] of [
			[2, '+2'],
			[1, '+1'],
			[0, '0'],
			[-1, '−1'],
			[-2, '−2']
		]) {
			const y = midY - (v / 2) * maxAmp
			ctx.strokeStyle =
				v === 0 ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.06)'
			ctx.lineWidth = v === 0 ? 1.2 : 1
			ctx.setLineDash(v === 0 ? [] : [3, 5])
			ctx.beginPath()
			ctx.moveTo(pl, y)
			ctx.lineTo(w - pr, y)
			ctx.stroke()
			ctx.setLineDash([])
			ctx.fillStyle =
				v === 0 ? 'rgba(246,248,251,0.74)' : 'rgba(246,248,251,0.44)'
			ctx.font = '600 12px "Plus Jakarta Sans", -apple-system, sans-serif'
			ctx.textAlign = 'right'
			ctx.fillText(lbl, pl - 8, y + 4)
		}

		const yearDays = Math.max(
			recap.days.length,
			(Date.UTC(recap.year + 1, 0, 1) - Date.UTC(recap.year, 0, 1)) / DAY
		)
		const N = Math.max(2, yearDays)
		ctx.globalCompositeOperation = 'lighter'
		for (let i = 0; i < recap.days.length; i++) {
			const v = recap.days[i]
			if (v === null) continue
			const x = pl + (i / (N - 1)) * (w - pl - pr)
			const col = palette[v + 2]
			const active = hoverIdx >= 0 && Math.abs(i - hoverIdx) < 3
			if (v === 0) {
				ctx.fillStyle = col + (active ? 'ff' : '99')
				ctx.fillRect(x - 1.2, midY - 3, 2.4, 6)
				continue
			}
			const rayH = (Math.abs(v) / 2) * maxAmp
			const yEnd = v > 0 ? midY - rayH : midY + rayH
			const grad = ctx.createLinearGradient(x, midY, x, yEnd)
			grad.addColorStop(0, col + (active ? 'dd' : '44'))
			grad.addColorStop(0.65, col + (active ? 'ff' : 'aa'))
			grad.addColorStop(1, `${col}00`)
			ctx.fillStyle = grad
			const bw = active ? 4 : 2.6
			ctx.fillRect(x - bw / 2, Math.min(midY, yEnd), bw, rayH)
		}

		ctx.globalCompositeOperation = 'source-over'
		ctx.fillStyle = 'rgba(246,248,251,0.48)'
		ctx.font = '600 12px "Plus Jakarta Sans", -apple-system, sans-serif'
		ctx.textAlign = 'center'
		for (let m = 0; m < 12; m += 2) {
			const mx = pl + ((m + 0.5) / 12) * (w - pl - pr)
			ctx.fillText(months[m], mx, h - 8)
		}

		if (hoverIdx >= 0) {
			const cx = pl + (hoverIdx / (N - 1)) * (w - pl - pr)
			ctx.strokeStyle = 'rgba(255,255,255,0.72)'
			ctx.lineWidth = 1.2
			ctx.beginPath()
			ctx.moveTo(cx, midY - maxAmp - 8)
			ctx.lineTo(cx, midY + maxAmp + 8)
			ctx.stroke()
		}
	}

	function scrub(clientX) {
		const rect = wrap.getBoundingClientRect()
		const pl = 34,
			pr = 18
		const frac = Math.max(
			0,
			Math.min(
				1,
				(clientX - rect.left - pl) / Math.max(1, rect.width - pl - pr)
			)
		)
		const yearDays = Math.max(
			recap.days.length,
			(Date.UTC(recap.year + 1, 0, 1) - Date.UTC(recap.year, 0, 1)) / DAY
		)
		let idx = Math.min(recap.days.length - 1, Math.round(frac * (yearDays - 1)))
		if (recap.days[idx] === null) {
			for (let delta = 1; delta <= 6; delta++) {
				if (
					idx + delta < recap.days.length &&
					recap.days[idx + delta] !== null
				) {
					idx += delta
					break
				}
				if (idx - delta >= 0 && recap.days[idx - delta] !== null) {
					idx -= delta
					break
				}
			}
		}
		hoverIdx = idx
		const v = recap.days[idx]
		dateEl.innerHTML = `<strong>${formatDay(idx)}</strong> · ${recap.year}`
		if (v === null || v === undefined) {
			valEl.innerHTML = `<i style="--c:${empty}"></i>Unrated`
		} else {
			valEl.innerHTML = `<i style="--c:${palette[v + 2]}"></i>${short[v + 2]} (${signed(v)})`
			if (idx !== lastScrubIdx) {
				lastScrubIdx = idx
				sound.play('tap', 0, v)
				haptic('selection')
			}
		}
		draw()
	}

	function reset() {
		hoverIdx = -1
		lastScrubIdx = -1
		dateEl.innerHTML = `<strong>Jan – Dec</strong> · ${recap.values.length} days`
		valEl.innerHTML = `<i style="--c:${palette[4]}"></i>Drag sky`
		draw()
	}

	let dragging = false
	wrap.addEventListener('pointerdown', e => {
		dragging = true
		wrap.setPointerCapture?.(e.pointerId)
		scrub(e.clientX)
	})
	wrap.addEventListener('pointermove', e => {
		if (dragging || e.pointerType === 'mouse') scrub(e.clientX)
	})
	wrap.addEventListener('pointerup', () => {
		dragging = false
	})
	wrap.addEventListener('pointercancel', () => {
		dragging = false
		reset()
	})
	wrap.addEventListener('pointerleave', e => {
		if (!dragging && e.pointerType === 'mouse') reset()
	})

	draw()
	wrap._redraw = draw
}

/**
 * Horizontal Light-Beam Wave for streak screens: smooth Catmull-Rom wave with
 * colored vertical light beams connecting each rated day back to the 0 horizon.
 */
const strip = (left, right) =>
	`<div class="beam-stage vstrip" data-from="${left}" data-to="${right}" role="img" aria-label="Daily ratings ${range(left, right)}"></div>`

function drawStrip(box) {
	const left = Number(box.dataset.from),
		right = Number(box.dataset.to),
		points = recap.days.slice(left, right + 1),
		W = box.clientWidth,
		H = box.clientHeight
	if (!W || !H) return
	const pl = 38,
		pr = 20,
		pt = 20,
		pb = 34,
		n = points.length,
		x = i => pl + (n > 1 ? (i / (n - 1)) * (W - pl - pr) : (W - pl - pr) / 2),
		y = v => pt + ((2 - v) / 4) * (H - pt - pb),
		y0 = y(0),
		pace = dotPace(n),
		beamW = Math.max(2, Math.min(5.5, (W - pl - pr) / Math.max(n * 3.8, 18))),
		dotR = Math.max(2.4, Math.min(4.6, (W - pl - pr) / Math.max(n * 4.5, 22)))

	const pts = []
	points.forEach((v, i) => {
		if (v !== null) pts.push([x(i), y(v), v, i])
	})

	let pathD = ''
	if (pts.length > 1) {
		pathD = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`
		for (let i = 0; i < pts.length - 1; i++) {
			const p0 = pts[Math.max(0, i - 1)],
				p1 = pts[i],
				p2 = pts[i + 1],
				p3 = pts[Math.min(pts.length - 1, i + 2)]
			const c1x = p1[0] + (p2[0] - p0[0]) / 6,
				c1y = Math.max(pt, Math.min(H - pb, p1[1] + (p2[1] - p0[1]) / 6)),
				c2x = p2[0] - (p3[0] - p1[0]) / 6,
				c2y = Math.max(pt, Math.min(H - pb, p2[1] - (p3[1] - p1[1]) / 6))
			pathD += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
		}
	}

	const grid = [2, 1, 0, -1, -2]
		.map(
			v =>
				`<line x1="${pl}" x2="${W - pr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${v === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.055)'}" ${v === 0 ? '' : 'stroke-dasharray="3 5"'}/>
				<text class="axis" x="${pl - 10}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${signed(v)}</text>`
		)
		.join('')

	const uid = `bm${left}`
	const defs = pts
		.map(([px, py, v, j]) => {
			if (v === 0) return ''
			const col = labelColor(v)
			return `<linearGradient id="${uid}_${j}" gradientUnits="userSpaceOnUse" x1="${px.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}">
				<stop offset="0%" stop-color="${col}" stop-opacity="0.06"/>
				<stop offset="100%" stop-color="${col}" stop-opacity="0.65"/>
			</linearGradient>`
		})
		.join('')

	const beams = pts
		.map(([px, py, v, j]) =>
			v === 0
				? ''
				: `<line class="beam" x1="${px.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="url(#${uid}_${j})" stroke-width="${beamW.toFixed(1)}" stroke-linecap="round" style="--t:${100 + j * pace}ms"/>`
		)
		.join('')

	const dots = pts
		.map(
			([px, py, v, j]) =>
				`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${dotR.toFixed(1)}" fill="${labelColor(v)}" stroke="#080b11" stroke-width="2" style="--t:${120 + j * pace}ms"><title>${formatDay(left + j)} · ${signed(v)}</title></circle>`
		)
		.join('')

	const ticks =
		n >= 5
			? [
					[0, formatDay(left), 'start'],
					[
						Math.floor((n - 1) / 2),
						formatDay(left + Math.floor((n - 1) / 2)),
						'middle'
					],
					[n - 1, formatDay(right), 'end']
				]
			: [
					[0, formatDay(left), 'start'],
					[n - 1, formatDay(right), 'end']
				]
	const xLabels = ticks
		.map(
			([i, lbl, anchor]) =>
				`<text class="axis" x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="${anchor}">${lbl}</text>`
		)
		.join('')

	box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
		<defs>${defs}</defs>
		${grid}
		${beams}
		${pathD ? `<path class="trace" d="${pathD}" fill="none" stroke="rgba(255,255,255,0.84)" stroke-width="2.4" stroke-linecap="round"/>` : ''}
		${dots}
		${xLabels}
	</svg>`
}

const drawStrips = () => {
	document.querySelectorAll('.vstrip').forEach(drawStrip)
	document.querySelectorAll('.horizon-wrap').forEach(w => w._redraw?.())
}
const dotPace = n => Math.min(70, 1500 / Math.max(1, n))

function playStrip(box) {
	const left = Number(box.dataset.from),
		points = recap.days.slice(left, Number(box.dataset.to) + 1),
		pace = dotPace(points.length),
		every = Math.ceil(45 / pace)
	points.forEach((v, j) => {
		if (v === null || j % every) return
		sound.play('note', (120 + j * pace) / 1000, ratingPitch(v), v / -4)
	})
	return (120 + points.length * pace) / 1000
}

function monthGrid() {
	const marked = new Set()
	const biggest = streakOn ? recap.stretches[0] : null
	if (recap.stretches[0]) {
		const [l, r] = recap.stretches[0]
		for (let i = l; i <= r; i++) marked.add(i)
	}
	const jan1 = Date.UTC(recap.year, 0, 1)
	return months
		.map((name, m) => {
			const first = Date.UTC(recap.year, m, 1),
				offset = (first - jan1) / DAY,
				len = new Date(Date.UTC(recap.year, m + 1, 0)).getUTCDate(),
				lead = (new Date(first).getUTCDay() + 6) % 7
			let cells = '<i class="pad"></i>'.repeat(lead)
			for (let k = 0; k < len; k++) {
				const i = offset + k,
					future = i >= recap.days.length,
					v = future ? null : recap.days[i],
					noPoll = v === null && !future && hasNoPoll(i),
					kind = future ? 'future' : noPoll ? 'nopoll' : '',
					status = future
						? 'Upcoming'
						: noPoll
							? 'No poll'
							: v === null
								? 'Unrated'
								: signed(v)
				cells += `<i class="${kind}${marked.has(i) ? ' run' : ''}" style="--c:${labelColor(v)}" data-v="${v ?? ''}" title="${formatDay(i)} · ${status}"></i>`
			}
			const on = biggest && offset <= biggest[1] && offset + len > biggest[0]
			return `<div class="month${on ? ' on' : ''}" style="--m:${m}"><span>${name}</span><div class="grid">${cells}</div></div>`
		})
		.join('')
}

const hasNoPoll = i => NO_POLL_DAYS.has(d(i).toISOString().slice(0, 10))

function calendarScreen() {
	const { values, dates, stretches } = recap
	if (values.length === 1) {
		const value = values[0]
		return `${big(1, 'day rated')}<div class="plot singleday">
			<b style="--c:${labelColor(value)}">${signed(value)}</b>
			<div>${formatDay(dates[0])}<div class="micro">${names[value + 2]}</div></div></div>`
	}
	const run = stretches[0]
	const toggle = run
		? `<div class="seg" role="group" aria-label="Calendar highlight">
			<button data-mode="all" aria-pressed="${!streakOn}">All days</button>
			<button data-mode="run" aria-pressed="${streakOn}">Streak</button>
		</div>`
		: ''
	return `${big(values.length, 'days rated')}
		<div class="plot months ${streakOn ? 'dim' : ''}">${monthGrid()}</div>
		${legend(
			true,
			recap.days.some((v, i) => v === null && hasNoPoll(i))
		)}${toggle}`
}

function stretchScreen(key) {
	const bright = key === 'bright'
	const [start, end] = bright ? recap.bright : recap.stretches[key.at(-1)]
	const length = end - start + 1
	const values = recap.days.slice(start, end + 1)
	const counts = distribution(values)
	const title = bright ? `${length} bright days` : `${length} days in a row`
	const sub = bright
		? `<strong>${range(start, end)}</strong> · longest run of good days.`
		: `<strong>${range(start, end)}</strong> · ${key === 'stretch0' ? 'longest unbroken streak.' : 'second longest streak.'}`
	const facts = bright
		? [
				['Average', average(values)],
				['Amazing', counts[4]],
				['Great', counts[3]]
			]
		: [
				['Average', average(values)],
				['Good', counts[3] + counts[4]],
				['Usual', counts[2]],
				['Rough', counts[0] + counts[1]]
			]
	return (
		heading(title, sub) + strip(start, end) + stats(facts, bright ? 'c3' : 'c4')
	)
}

function ratingScreen() {
	const { counts, values } = recap
	const max = Math.max(...counts)
	const leaders = names.filter((_, i) => counts[i] === max)
	const frequency = `${max} of ${values.length} days`
	let title = 'An even split',
		description = `Each rating appeared on <strong>${frequency}</strong>.`
	if (leaders.length === 1) {
		title = leaders[0]
		description = `Most frequent rating · <strong>${frequency}</strong>`
	} else if (leaders.length < 5) {
		title = 'A shared lead'
		description = `${leaders.join(' and ')} · <strong>${frequency}</strong>`
	}
	return (
		heading(title, description) +
		columns(
			counts.map((n, i) => ({
				h: max ? n / max : 0,
				color: palette[i],
				top: n,
				label: signed(i - 2),
				sub: short[i],
				lead: n === max
			}))
		) +
		stats(
			[
				['Year average', average(values)],
				['Positive days', `${percent(counts[3] + counts[4], values.length)}%`]
			],
			'c2'
		)
	)
}

function afterScreen(index) {
	const values = recap.next[index]
	const [low, down, neutral, up, high] = distribution(values)
	const groups = [
		[low + down, 'Negative', palette[1]],
		[neutral, 'Neutral', palette[2]],
		[up + high, 'Positive', palette[4]]
	]
	const max = Math.max(...groups.map(([n]) => n))
	const common = groups
		.filter(([n]) => n === max)
		.map(([, label]) => label.toLowerCase())
	const description =
		common.length === 3
			? `Negative, neutral and positive equally often, ${max} times each.`
			: `Next day was most often <strong>${common.join(' or ')}</strong> · ${max} of ${plural(values.length, 'occasion')}${common.length > 1 ? ' each' : ''}.`
	return (
		heading(afterTitles[index], description) +
		columns(
			groups.map(([n, label, color]) => ({
				h: max ? n / max : 0,
				color,
				top: n,
				label,
				sub: `${percent(n, values.length)}%`,
				lead: n === max
			})),
			'wide'
		)
	)
}

const days = indices => indices.map(i => `${week[i]}s`).join(', ')
function weekdayScreen(kind) {
	const standings = weekdays(recap.weekly)
	const usual = kind === 'Usual'
	const leads =
		standings[{ Best: 'best', Usual: 'usualest', Worst: 'worst' }[kind]]
	const scores = usual ? standings.usual : standings.averages
	const show = score =>
		usual ? `${Math.round(score * 100)}%` : signed(score.toFixed(2))
	const value = `<strong>${show(scores[leads[0]])}</strong>`
	const several = leads.length > 1
	let title = days(leads),
		description = {
			Best: `Your best ${several ? 'weekdays' : 'weekday'}, averaging ${value}.`,
			Usual: `Your most neutral ${several ? 'weekdays' : 'weekday'}: ${value} rated 0.`,
			Worst: `Your toughest ${several ? 'weekdays' : 'weekday'}, averaging ${value}.`
		}[kind]
	if (leads.length === 7) {
		title = 'Perfect Consistency!'
		description = usual
			? `Every weekday had ${value} rated 0.`
			: `Every weekday averaged ${value}.`
	}
	return (
		heading(title, description) +
		columns(
			recap.weekly.map((values, i) => ({
				h: 1,
				segments: distribution(values).map((n, j) => [n, palette[j]]),
				top: show(scores[i]),
				label: week[i].slice(0, 2),
				lead: leads.includes(i)
			})),
			'week focus'
		) +
		legend(false)
	)
}

function monthScreen() {
	const counts = recap.monthly.map(values => values.length)
	const maxCount = Math.max(24, ...counts)
	const best = recap.monthly.map(values =>
		values.length ? sum(values) / values.length : Number.NEGATIVE_INFINITY
	)
	const top = Math.max(...best)
	const leader = best.indexOf(top)
	return (
		heading(
			'Month by month',
			`Brightest month: <strong>${new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(recap.year, leader, 1)))}</strong>, averaging <strong>${signed(Number(top.toFixed(2)))}</strong>.`
		) +
		columns(
			recap.monthly.map((values, i) => ({
				h: counts[i] / maxCount,
				segments: distribution(values).map((n, j) => [n, palette[j]]),
				top: counts[i] || '',
				label: months[i].slice(0, 1),
				lead: i === leader
			})),
			'month'
		) +
		legend(false)
	)
}

function yearScreen() {
	const years = [
		...recap.history,
		{
			year: recap.year,
			positive: recap.counts[3] + recap.counts[4],
			total: recap.values.length
		}
	].map(entry => ({ ...entry, share: percent(entry.positive, entry.total) }))
	const current = years.at(-1),
		last = years.at(-2)
	const when = last.year === recap.year - 1 ? 'last year' : `in ${last.year}`
	let description =
		current.share === last.share
			? `Same share of positive days as ${when}.`
			: `${current.share > last.share ? 'Up' : 'Down'} from <strong>${last.share}%</strong> ${when}.`
	const best = Math.max(...years.map(entry => entry.share))
	if (years.length > 2 && current.share === best)
		description += ' Your brightest year yet.'
	return (
		heading(`${current.share}% positive`, description) +
		columns(
			years.map((entry, i) => ({
				h: entry.share / 100,
				color: palette[4],
				muted: i !== years.length - 1,
				top: `${entry.share}%`,
				label: entry.year,
				sub: `${entry.positive}/${entry.total} days`,
				lead: i === years.length - 1
			})),
			years.length > 2 ? 'year' : 'year wide'
		)
	)
}

const escapeHtml = text =>
	String(text).replace(
		/[&<>"']/g,
		c =>
			({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
				c
			]
	)
const initial = name =>
	escapeHtml(
		[...String(name).trim().replace(/^@/, '')][0]?.toUpperCase() ?? '?'
	)
const mixRibbon = counts =>
	`<div class="mr-bar">${counts
		.map((n, i) =>
			n ? `<i style="flex:${n};background:${palette[i]}"></i>` : ''
		)
		.join('')}</div>`

/** Smooth cubic Bezier path helper for contiguous non-null runs. */
function smoothRuns(values, x, y, reverse = false) {
	const runs = []
	let cur = []
	values.forEach((v, i) => {
		if (v === null) {
			if (cur.length) runs.push(cur)
			cur = []
		} else cur.push([x(i), y(v), i])
	})
	if (cur.length) runs.push(cur)
	const build = pts => {
		const seq = reverse ? [...pts].reverse() : pts
		if (seq.length === 1)
			return `M${seq[0][0].toFixed(1)} ${seq[0][1].toFixed(1)}`
		let d = `M${seq[0][0].toFixed(1)} ${seq[0][1].toFixed(1)}`
		for (let i = 0; i < seq.length - 1; i++) {
			const p0 = seq[Math.max(0, i - 1)],
				p1 = seq[i],
				p2 = seq[i + 1],
				p3 = seq[Math.min(seq.length - 1, i + 2)]
			const c1x = p1[0] + (p2[0] - p0[0]) / 6,
				c1y = p1[1] + (p2[1] - p0[1]) / 6,
				c2x = p2[0] - (p3[0] - p1[0]) / 6,
				c2y = p2[1] - (p3[1] - p1[1]) / 6
			d += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
		}
		return d
	}
	return { paths: runs.map(build), points: runs.flat() }
}

/** Twin Aurora Rhythm: smooth dual curves + seamless luminous connecting ribbon. */
function mateMonths(mine, theirs) {
	const W = 352,
		H = 188,
		pl = 22,
		pr = 22,
		pt = 14,
		pb = 28
	const valid = [...mine, ...theirs].filter(v => v !== null)
	const lo = Math.min(-0.9, ...valid) - 0.15,
		hi = Math.max(0.9, ...valid) + 0.15
	const x = i => pl + (i / 11) * (W - pl - pr)
	const y = v => pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb)
	const y0 = y(0)

	const sM = smoothRuns(mine, x, y),
		sT = smoothRuns(theirs, x, y)

	// Build smooth ribbons only across contiguous months where BOTH have ratings.
	const ribbons = []
	let segM = [],
		segT = []
	const flushRibbon = () => {
		if (segM.length > 1) {
			const top = smoothRuns(segM, x, y).paths[0]
			const bot = smoothRuns(segT, x, y, true).paths[0]
			if (top && bot) ribbons.push(`${top} L${bot.slice(1)} Z`)
		}
		segM = []
		segT = []
	}
	for (let i = 0; i < 12; i++) {
		if (mine[i] !== null && theirs[i] !== null) {
			segM[i] = mine[i]
			segT[i] = theirs[i]
		} else {
			flushRibbon()
			segM[i] = null
			segT[i] = null
		}
	}
	flushRibbon()

	let ties = ''
	for (let i = 0; i < 12; i++) {
		if (
			mine[i] !== null &&
			theirs[i] !== null &&
			Math.abs(mine[i] - theirs[i]) <= 0.25
		) {
			const mx = x(i),
				y1 = y(mine[i]),
				y2 = y(theirs[i])
			ties += `<line x1="${mx.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${mx.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="rgba(255,255,255,0.34)" stroke-width="1.5"/>`
			ties += `<circle cx="${mx.toFixed(1)}" cy="${((y1 + y2) / 2).toFixed(1)}" r="9" fill="#34dec2" opacity="0.14"/>`
		}
	}

	return `<svg class="twin-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Average rating by month">
		<defs>
			<linearGradient id="twin-band" x1="0" y1="0" x2="1" y2="0">
				<stop offset="0%" stop-color="#34dec2" stop-opacity="0.18"/>
				<stop offset="50%" stop-color="#9b8cff" stop-opacity="0.16"/>
				<stop offset="100%" stop-color="#34dec2" stop-opacity="0.12"/>
			</linearGradient>
		</defs>
		<line x1="0" x2="${W}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}" stroke="rgba(255,255,255,0.14)" stroke-dasharray="3 5"/>
		${ribbons.map(r => `<path d="${r}" fill="url(#twin-band)"/>`).join('')}
		${ties}
		${sT.paths.map(p => `<path d="${p}" fill="none" stroke="#9b8cff" stroke-width="2.4" stroke-linecap="round"/>`).join('')}
		${sM.paths.map(p => `<path d="${p}" fill="none" stroke="#34dec2" stroke-width="2.6" stroke-linecap="round"/>`).join('')}
		${sT.points.map(([px, py]) => `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3" fill="#9b8cff" stroke="#080b11" stroke-width="1.5"/>`).join('')}
		${sM.points.map(([px, py]) => `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.2" fill="#34dec2" stroke="#080b11" stroke-width="1.5"/>`).join('')}
		${months.map((m, i) => `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${m[0]}</text>`).join('')}
	</svg>`
}

/** Mood Mate: zero-card twin portraits + Twin Aurora Rhythm + open unboxed stats. */
function mateScreen() {
	const mate = recap.mate,
		name = escapeHtml(mate.name),
		mine = recap.monthly.map(v => (v.length ? sum(v) / v.length : null)),
		myAvg = signed(
			Number((sum(recap.values) / recap.values.length).toFixed(2))
		),
		mateAvg = signed(Number(mate.average.toFixed(2)))
	return `<div class="mate-hero">
			${mate.mutual ? '<div class="eyebrow"><i></i>Each other’s mate</div>' : '<div class="eyebrow subtle">Mood Mate</div>'}
			<div class="portraits">
				<span class="avatar me" data-me>${initial(window.Telegram?.WebApp?.initDataUnsafe?.user?.first_name ?? 'You')}</span>
				<span class="avatar mate" data-mate>${initial(mate.name)}</span>
			</div>
			<h1 class="pair-title">You<span>&amp;</span>${name}</h1>
		</div>
		<div class="twin-stage">
			<div class="twin-leg">
				<span><b style="background:#34dec2"></b>You (${myAvg})</span>
				<span><b style="background:#9b8cff"></b>${name} (${mateAvg})</span>
			</div>
			${mateMonths(mine, mate.monthly)}
		</div>
		<div class="mate-ribbons">
			${mixRibbon(recap.counts)}
			${mixRibbon(mate.mix)}
		</div>
		${stats(
			[
				['Together', mate.shared],
				['Same mood', mate.same],
				['Both rough', mate.bothBad]
			],
			'c3'
		)}`
}

const photoPaths = { me: '/api/viewer-photo', mate: '/api/mate-photo' }
const photos = new Map()

function loadMatePhoto(role) {
	const cached = photos.get(role)
	if (cached) return cached
	const initData = window.Telegram?.WebApp?.initData
	if (!initData) return Promise.resolve(null)
	const pending = fetch(photoPaths[role], { method: 'POST', body: initData })
		.then(response => (response.ok ? response.blob() : null))
		.then(blob => {
			if (!blob?.size) return null
			const url = URL.createObjectURL(blob)
			return new Promise(resolve => {
				const image = new Image()
				image.onload = () => resolve(url)
				image.onerror = () => {
					URL.revokeObjectURL(url)
					resolve(null)
				}
				image.src = url
			})
		})
		.catch(() => null)
		.then(url => {
			if (!url) photos.delete(role)
			return url
		})
	photos.set(role, pending)
	return pending
}

function paintMate(root) {
	for (const role of Object.keys(photoPaths)) {
		const avatar = root.querySelector(`[data-${role}]`)
		if (!avatar) continue
		loadMatePhoto(role).then(url => {
			if (!url || !avatar.isConnected) return
			avatar.style.backgroundImage = `url("${url}")`
			avatar.textContent = ''
		})
	}
}

function screen(key) {
	if (key.startsWith('stretch') || key === 'bright') return stretchScreen(key)
	if (key.startsWith('after')) return afterScreen(Number(key.at(-1)))
	if (key.startsWith('week')) return weekdayScreen(key.slice(4))
	return {
		lights: lightsScreen,
		cal: calendarScreen,
		mix: ratingScreen,
		month: monthScreen,
		year: yearScreen,
		rune: () => finaleScreen(recap),
		mate: mateScreen
	}[key]()
}

const motion = matchMedia('(prefers-reduced-motion: reduce)')
let transition = null,
	cancelFinale = null

function countUp(root) {
	if (motion.matches) return
	for (const el of root.querySelectorAll('[data-count]')) {
		const target = Number(el.dataset.count),
			start = performance.now()
		if (!(target > 1)) continue
		let ticked = 0
		const step = now => {
			if (!el.isConnected) return
			const t = Math.min(1, (now - start) / 900),
				shown = String(Math.round(target * (1 - (1 - t) ** 3)))
			if (shown !== el.textContent && now - ticked > 55) {
				ticked = now
				sound.play('tick', 0, t)
			}
			el.textContent = shown
			if (t < 1) return requestAnimationFrame(step)
			sound.play('land')
			haptic('impact', 'light')
		}
		requestAnimationFrame(step)
	}
}

function haptic(kind, style) {
	const app = window.Telegram?.WebApp
	if (!app?.isVersionAtLeast?.('6.1')) return
	const feedback = app.HapticFeedback
	try {
		if (kind === 'impact') feedback.impactOccurred(style)
		else if (kind === 'notify') feedback.notificationOccurred(style)
		else feedback.selectionChanged()
	} catch {
		// Storage or haptics unavailable: carry on without.
	}
}

const mean = values => (values.length ? sum(values) / values.length : 0)
const clamp = x => Math.max(-1, Math.min(1, x))
function moodOf(key) {
	if (key === 'bright' || key === 'weekBest') return 1
	if (key === 'weekWorst') return -1
	if (key === 'weekUsual') return 0
	if (key.startsWith('stretch')) {
		const [a, b] = recap.stretches[key.at(-1)]
		return clamp(mean(recap.days.slice(a, b + 1)))
	}
	if (key.startsWith('after')) return clamp(mean(recap.next[key.at(-1)]))
	if (key === 'month')
		return clamp(Math.max(...recap.monthly.filter(v => v.length).map(mean)))
	if (key === 'rune') return clamp((recap.rune.score - 50) / 30)
	if (key === 'year') {
		const last = recap.history.at(-1),
			share = percent(recap.counts[3] + recap.counts[4], recap.values.length)
		return clamp((share - percent(last.positive, last.total)) / 10)
	}
	return clamp(mean(recap.values))
}

const aurora = { hue: 0, glow: 1 }
const auroraFilter = (glow = aurora.glow) =>
	`hue-rotate(${aurora.hue}deg) brightness(${glow})`
function setMood(m) {
	aurora.hue = m >= 0 ? 110 * (1 - m) ** 2 : 110 + 80 * -m
	aurora.glow = m < 0 ? 1 + 0.25 * m : 1
	$('.aurora').style.filter = auroraFilter()
	sound.mood(m)
}

function flare(delay = 0, sparkle = true) {
	setTimeout(() => {
		if (sparkle) {
			sound.play('shimmer')
			haptic('notify', 'success')
			snow.fall(6, 22)
		}
		if (motion.matches) return
		$('.aurora').animate(
			[
				{ filter: auroraFilter() },
				{ filter: auroraFilter(aurora.glow * 1.9), offset: 0.25 },
				{ filter: auroraFilter() }
			],
			{ duration: 2200, easing: 'ease-out' }
		)
	}, delay * 1000)
}

function playYear() {
	recap.monthly.forEach((values, m) => {
		if (values.length)
			sound.play(
				'note',
				0.06 + m * 0.06,
				averagePitch(mean(values)),
				-0.6 + m * 0.11
			)
	})
}

function tapDay(cell) {
	const value = cell.dataset.v === '' ? null : Number(cell.dataset.v)
	sound.play('tap', 0, value)
	haptic('impact', 'light')
	if (!motion.matches) {
		const color = getComputedStyle(cell).backgroundColor
		cell.animate(
			[
				{ transform: 'scale(1)', boxShadow: `0 0 0 0 ${color}` },
				{
					transform: 'scale(1.9)',
					boxShadow: `0 0 12px 2px ${color}`,
					offset: 0.3
				},
				{ transform: 'scale(1)', boxShadow: '0 0 0 0 transparent' }
			],
			{ duration: 520, easing: 'ease-out' }
		)
	}
	const device = $('.device'),
		box = device.getBoundingClientRect(),
		r = cell.getBoundingClientRect(),
		tip = document.createElement('div')
	tip.className = 'tip'
	tip.textContent = cell.title
	tip.style.left = `${Math.max(70, Math.min(box.width - 70, r.left + r.width / 2 - box.left))}px`
	tip.style.top = `${r.top - box.top}px`
	$('.tip')?.remove()
	device.append(tip)
	setTimeout(() => tip.remove(), 1600)
}

function underline() {
	const s = $('.seg')
	if (!s) return
	const b = s.querySelector('[aria-pressed=true]')
	s.style.setProperty('--left', `${b.offsetLeft}px`)
	s.style.setProperty('--width', `${b.offsetWidth}px`)
}

function fitMonths() {
	const slide = $('.slide'),
		grid = slide.querySelector('.months')
	if (!grid) return
	const month = grid.firstElementChild
	let best = null
	for (const perRow of [6, 4, 3, 2]) {
		grid.style.setProperty('--per-row', perRow)
		grid.style.width = ''
		for (let pass = 0; pass < 5; pass++) {
			const over = slide.scrollHeight - slide.clientHeight
			if (over <= 0) break
			const width = grid.offsetWidth * (1 - (over + 1) / grid.offsetHeight)
			grid.style.width = `${Math.max(200, Math.floor(width))}px`
		}
		const fits = slide.scrollHeight <= slide.clientHeight
		const size = month.offsetWidth
		if (
			!best ||
			(fits && !best.fits) ||
			(fits === best.fits && size > best.size + 1)
		)
			best = { perRow, width: grid.style.width, size, fits }
	}
	grid.style.setProperty('--per-row', best.perRow)
	grid.style.width = best.width
}

window.addEventListener('resize', () => {
	fitMonths()
	underline()
	drawStrips()
})

const icon = path =>
	`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`
$('#back').innerHTML = icon('M20 12H4m7-7-7 7 7 7')

function refresh(direction = 0) {
	const single = recap.keys.length === 1
	$('.control').hidden = single
	$('.marks').hidden = single
	const el = $('.slide'),
		key = recap.keys[pageIndex],
		screenKind = key.replace(/\d$/, '')
	transition?.cancel()
	cancelFinale?.()
	cancelFinale = null
	$('.finale-fx')?.remove()
	el.innerHTML = screen(key)
	el.dataset.screen = screenKind
	$('.device').dataset.screen = screenKind
	el.scrollTop = 0
	if (key === 'lights') initLights(el)
	fitMonths()
	underline()
	countUp(el)
	drawStrips()
	const mood = moodOf(key)
	setMood(mood)
	snow.clear()
	if (direction) {
		sound.play('turn', 0, direction)
		haptic('selection')
		stars.shift(direction)
	}
	let settle = 0
	if (key === 'lights') {
		playYear()
		snow.fall(5, 10)
	} else if (key === 'cal' && recap.values.length > 1) {
		snow.fall(4, 8)
	}
	if (key === 'weekBest') snow.fall(5, 12)
	for (const box of el.querySelectorAll('.vstrip')) settle = playStrip(box)
	const brightest =
		key === 'bright' ||
		(key === 'year' &&
			el.querySelector('.sub')?.textContent.includes('brightest year'))
	if (key === 'mate') paintMate(el)
	if (key === 'rune') {
		cancelFinale = playFinale(el, recap, {
			instant: motion.matches || finaleSeen,
			haptic,
			snow,
			opened: () => flare(0.2, false)
		})
		finaleSeen = true
	} else if (brightest) flare(settle)
	else if (direction > 0 && pageIndex === recap.keys.length - 1) {
		setTimeout(() => {
			sound.play('resolve')
			haptic('impact', 'medium')
		}, 400)
		flare(0.4, false)
		snow.fall(6, 16)
	}
	if (direction && !motion.matches) {
		transition = el.animate(
			[
				{
					opacity: 0,
					transform: `translateX(${22 * direction}px)`,
					filter: 'blur(5px)'
				},
				{ opacity: 1, transform: 'none', filter: 'none' }
			],
			{ duration: 360, easing: 'cubic-bezier(.2,.72,.24,1)' }
		)
	}
	el.querySelectorAll('[data-mode]').forEach(b =>
		b.addEventListener('click', () => {
			if (streakOn === (b.dataset.mode === 'run')) return
			sound.play('click')
			haptic('selection')
			streakOn = b.dataset.mode === 'run'
			el.querySelector('.months').outerHTML =
				`<div class="plot months settled ${streakOn ? 'dim' : ''}">${monthGrid()}</div>`
			fitMonths()
			el.querySelectorAll('[data-mode]').forEach(x =>
				x.setAttribute(
					'aria-pressed',
					String((x.dataset.mode === 'run') === streakOn)
				)
			)
			underline()
		})
	)
	$('.marks').replaceChildren(
		...recap.keys.map((k, j) => {
			const b = document.createElement('button')
			b.setAttribute('aria-label', titles[k])
			if (j === pageIndex) b.setAttribute('aria-current', 'true')
			else if (j < pageIndex) b.dataset.state = 'done'
			b.innerHTML = '<i></i>'
			b.onclick = () => go(j)
			return b
		})
	)
	$('#back').disabled = pageIndex === 0
	const end = pageIndex === recap.keys.length - 1
	$('#forward').innerHTML = icon(
		end ? 'M4 10a8 8 0 1 1 .8 6M4 5v5h5' : 'M4 12h16m-7-7 7 7-7 7'
	)
	$('#forward').setAttribute('aria-label', end ? 'Replay' : 'Next screen')
}

function go(n) {
	if (!recap) return
	const j = Math.max(0, Math.min(n, recap.keys.length - 1))
	if (j === pageIndex) return
	const dir = Math.sign(j - pageIndex)
	pageIndex = j
	refresh(dir)
}

$('#back').onclick = () => go(pageIndex - 1)
$('#forward').onclick = () =>
	go(pageIndex === recap.keys.length - 1 ? 0 : pageIndex + 1)
document.addEventListener('keydown', e => {
	if (e.key === 'ArrowRight') go(pageIndex + 1)
	if (e.key === 'ArrowLeft') go(pageIndex - 1)
})

function easingReaches(x1, y1, x2, y2, value) {
	const at = (a, b, s) =>
		3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3
	let low = 0,
		high = 1
	for (let i = 0; i < 24; i++) {
		const mid = (low + high) / 2
		if (at(y1, y2, mid) < value) low = mid
		else high = mid
	}
	return at(x1, x2, high)
}
const BAR_TOP = easingReaches(0.2, 0.75, 0.2, 1, 0.95)

// Columns shake a puff of snow off their frosted caps, with a settle tine, as they land.
$('.slide').addEventListener('animationstart', e => {
	const bar = e.target
	if (e.animationName !== 'grow' || !bar.matches('.pillar, .stack-pillar'))
		return
	const height = Number(bar.style.getPropertyValue('--h'))
	if (!(height > 0)) return
	const duration =
		Number.parseFloat(getComputedStyle(bar).animationDuration) * 1000
	setTimeout(() => {
		if (!bar.isConnected) return
		const rect = bar.getBoundingClientRect(),
			top = {
				left: rect.left,
				width: rect.width,
				top: rect.bottom - bar.offsetHeight
			}
		snow.shake(top, Math.max(3, Math.min(9, Math.round(rect.width / 6))))
		sound.play(
			'settle',
			0,
			height,
			((rect.left + rect.width / 2) / innerWidth) * 1.2 - 0.6
		)
	}, duration * BAR_TOP)
})

$('.slide').addEventListener('click', e => {
	const cell = e.target.closest?.('.months .grid i:not(.pad)')
	if (cell) tapDay(cell)
})

let touch = null
$('.slide').addEventListener(
	'touchstart',
	e => {
		if (e.target.closest?.('.horizon-wrap')) {
			touch = null
			return
		}
		touch = [e.touches[0].clientX, e.touches[0].clientY]
	},
	{ passive: true }
)
$('.slide').addEventListener(
	'touchend',
	e => {
		if (!touch) return
		const dx = e.changedTouches[0].clientX - touch[0],
			dy = e.changedTouches[0].clientY - touch[1]
		touch = null
		if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5)
			go(pageIndex - Math.sign(dx))
	},
	{ passive: true }
)

function showMessage(title, description, action) {
	const slide = $('.slide')
	slide.innerHTML = heading(title, description)
	if (action) slide.append(action)
}
const openBot = document.createElement('a')
openBot.href = 'https://t.me/Lifebox_Robot?startapp'
openBot.textContent = 'Open in Telegram'
openBot.className = 'action'

async function loadRecap() {
	const app = window.Telegram?.WebApp
	app?.ready()
	if (!app?.initData) {
		showMessage(
			'LifeBox Wrapped',
			'Open the mini app in Telegram to see your year.',
			openBot
		)
		return
	}
	app.expand()
	if (app.isVersionAtLeast('6.9')) {
		app.setHeaderColor('#080b11')
		app.setBackgroundColor('#080b11')
	}
	try {
		const response = await fetch('/api/recap', {
			method: 'POST',
			body: app.initData,
			cache: 'no-store'
		})
		if (response.status === 401) {
			showMessage(
				'Session expired',
				'Reopen the mini app to see your recap.',
				openBot
			)
			return
		}
		if (!response.ok) throw new Error('Recap unavailable')
		const payload = await response.json()
		recap = buildRecap(payload)
		$('.mast time').textContent = String(recap.year)
		if (payload.boardEntrance) {
			const slide = $('.slide')
			slide.innerHTML = recap.values.length ? calendarScreen() : ''
			slide.inert = true
			recap = null
			const { playBoardEntrance } = await import('./board-entrance.js')
			playBoardEntrance($('.device'), motion)
			return
		}
		if (!recap.values.length) {
			showMessage(
				'No rated days',
				`You have no recorded ratings for ${recap.year}.`
			)
			return
		}
		if (recap.mate)
			for (const role of Object.keys(photoPaths)) loadMatePhoto(role)
		refresh()
		document.fonts?.ready.then(() => {
			fitMonths()
			underline()
			drawStrips()
		})
	} catch {
		$('.slide').inert = false
		const retry = document.createElement('button')
		retry.className = 'action'
		retry.textContent = 'Try again'
		retry.onclick = loadRecap
		showMessage('Couldn’t load your recap', '', retry)
	}
}

const speaker = 'M4 9.5h3.5L12 6v12l-4.5-3.5H4z',
	soundButton = $('.sound')
function paintSoundButton() {
	soundButton.setAttribute('aria-pressed', String(sound.on))
	soundButton.setAttribute('aria-label', sound.on ? 'Mute sound' : 'Play sound')
	soundButton.innerHTML = icon(
		speaker +
			(sound.on
				? 'M15.5 9a4.2 4.2 0 0 1 0 6M18.5 6.5a7.8 7.8 0 0 1 0 11'
				: 'M16 9.5l5 5M21 9.5l-5 5')
	)
}
soundButton.onclick = () => {
	sound.set(!sound.on)
	haptic('selection')
	paintSoundButton()
}
paintSoundButton()
sound.autostart()
initGrain()
startAurora($('.aurora'), motion)
const stars = startStars($('.stars'), motion)
const snow = startSnow($('.snow'), motion)
loadRecap()
