/**
 * The Type / Rune screen: calm, cohesive reveal — the rune carves smoothly in
 * the center while four radial quadrant arcs fill to the exact Mood / Kept /
 * Steady / Bounce scores so every user's shape is immediately distinct.
 */
import { palette, sum } from './metrics.js'
import { sound } from './sound.js'

export const RUNES = {
	hearth: {
		name: 'Hearthkeeper',
		line: 'Warm days, kept burning all year.',
		colors: ['#ffc37a', '#ff7a59', '#d9467a'],
		path: 'M70 14 L30 50 L70 86'
	},
	aurora: {
		name: 'The Aurora',
		line: 'Bright days, big swings.',
		colors: ['#7cf5c4', '#3ec7d6', '#9b7bff'],
		path: 'M22 14 V86 M78 14 V86 M22 14 L78 86 M78 14 L22 86'
	},
	fjord: {
		name: 'Still Fjord',
		line: 'Calm water, little drama.',
		colors: ['#9fc2ff', '#5c74d6', '#7fd6d0'],
		path: 'M40 10 V90 M40 10 L70 36'
	},
	wind: {
		name: 'Northern Wind',
		line: 'Always on the move.',
		colors: ['#c4f4ff', '#5ab0ff', '#7a63e6'],
		path: 'M34 10 V90 M34 10 L68 30 L34 50 L68 90'
	},
	winter: {
		name: 'Quiet Winter',
		line: 'A hard stretch, faced head-on.',
		colors: ['#e6eeff', '#9fb4dc', '#8a7fc4'],
		path: 'M50 8 V92'
	},
	storm: {
		name: 'Storm Sailor',
		line: 'Rough seas, still sailing.',
		colors: ['#c79bff', '#5b6cff', '#f2637c'],
		path: 'M28 10 V90 M72 10 V90 M28 36 L72 64'
	},
	sun: {
		name: 'Rising Sun',
		line: 'Your year got brighter as it went.',
		colors: ['#ffe07a', '#ff9159', '#ff5f9e'],
		path: 'M64 10 L36 42 L64 58 L36 90',
		rare: true
	},
	chron: {
		name: 'Chronicler',
		line: 'You wrote down nearly every day.',
		colors: ['#f4d79c', '#c9a15a', '#34dec2'],
		path: 'M36 10 V90 M36 10 L68 32 M36 36 L68 58',
		rare: true
	},
	keel: {
		name: 'Even Keel',
		line: 'Most days, just right.',
		colors: ['#bdf0d2', '#77d99e', '#9fb4dc'],
		path: 'M46 20 L26 40 L46 60 M54 40 L74 60 L54 80',
		rare: true
	}
}

const monthShort = new Intl.DateTimeFormat('en-US', {
	month: 'short',
	timeZone: 'UTC'
})
const mean = values => (values.length ? sum(values) / values.length : null)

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

function ringSvg(parts, rune) {
	const r = 90
	const tracks = QUADRANTS.map(q => {
		const d = arcPath(r, q.start, q.end)
		const pct = Math.max(2, parts[q.key])
		return `<path class="q-track" d="${d}"/>
			<path class="q-fill" d="${d}" pathLength="100" style="--val:${pct};--qc:${q.color}"/>`
	}).join('')
	const strokes = rune.path
		.split(/(?=M)/)
		.map(d => `<path pathLength="1" d="${d}"/>`)
		.join('')
	return `<svg class="rune-ring" viewBox="-116 -116 232 232" role="img" aria-label="Mood ${parts.mood}, Kept ${parts.kept}, Steady ${parts.steady}, Bounce ${parts.bounce}">
		<defs>
			<radialGradient id="rune-aura" cx="50%" cy="50%" r="55%">
				<stop offset="0%" class="s1" stop-opacity=".34"/>
				<stop offset="65%" class="s2" stop-opacity=".10"/>
				<stop offset="100%" class="s3" stop-opacity="0"/>
			</radialGradient>
			<filter id="rune-glow" filterUnits="userSpaceOnUse" x="-40" y="-40" width="180" height="180">
				<feGaussianBlur stdDeviation="4.5" result="b"/>
				<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
			</filter>
		</defs>
		<circle cx="0" cy="0" r="78" fill="url(#rune-aura)" class="rune-aura"/>
		${tracks}
		<g class="rune" transform="translate(-40 -40) scale(.8)">${strokes}</g>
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
				${rune.rare ? '<div class="eyebrow"><i></i>Rare type</div>' : ''}
				<h1 class="name">${rune.name}</h1>
				<p class="line">${rune.line}</p>
			</div>
			<div class="rune-score-big" aria-label="Score ${score} of 100"><b data-score="${score}">${score}</b><small>/100</small></div>
		</div>
		<div class="rune-center">
			<div class="q-row top">
				${qItem(QUADRANTS[0], 'left')}
				${qItem(QUADRANTS[1], 'right')}
			</div>
			${ringSvg(parts, rune)}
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
		carved = finale.querySelector('.rune'),
		paths = [...carved.querySelectorAll('path')],
		mini = finale.querySelector('.mini-aurora')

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
	fx.innerHTML = '<div class="veil"></div>'
	root.before(fx)

	let alive = true
	const cancel = () => {
		alive = false
		window.removeEventListener('resize', onResize)
	}

	const number = finale.querySelector('[data-score]'),
		target = Number(number.dataset.score)

	if (instant) {
		finale.classList.add('open', 'fast')
		fx.classList.add('open')
		carved.classList.add('carved')
		number.textContent = String(target)
		opened?.()
		return cancel
	}

	// Calm, unified entrance: rune carves stroke-by-stroke while the 4 quadrant arcs fill.
	const carveDur = 0.85,
		each = carveDur / Math.max(1, paths.length)
	carved.style.setProperty('--d', `${Math.max(0.4, each)}s`)
	paths.forEach((p, i) => {
		p.style.transitionDelay = `${(0.12 + i * each * 0.7).toFixed(2)}s`
	})
	number.textContent = '0'

	requestAnimationFrame(() => {
		if (!alive || !finale.isConnected) return
		finale.classList.add('open')
		fx.classList.add('open')
		carved.classList.add('carved')
		sound.play('bloom')
		opened?.()
		snow.fall(6, 12)
		const start = performance.now()
		let ticked = 0
		const step = now => {
			if (!alive || !finale.isConnected) return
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
	})

	return cancel
}
