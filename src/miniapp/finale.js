/**
 * The Type / Rune screen: gathers the year's days into a glowing orb, reads
 * the months around it, flashes other runes until they dissolve, carves the
 * real rune, and blooms into a 4-point Nordic star compass of the four score
 * pillars with a mirrored aurora horizon footer.
 */
import { palette, sum } from './metrics.js'
import { averagePitch, sound } from './sound.js'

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

const MOONLIGHT = ['#e3e6ee', '#8d96ad', '#4f5a74']
const monthShort = new Intl.DateTimeFormat('en-US', {
	month: 'short',
	timeZone: 'UTC'
})
const mean = values => (values.length ? sum(values) / values.length : null)
const wait = ms => new Promise(done => setTimeout(done, ms))

function moodColor(v) {
	const x = Math.max(0, Math.min(3.999, v + 2)),
		i = Math.floor(x),
		t = x - i
	const rgb = hex =>
		[1, 3, 5].map(k => Number.parseInt(hex.slice(k, k + 2), 16))
	const a = rgb(palette[i]),
		b = rgb(palette[i + 1])
	return `rgb(${a.map((n, k) => Math.round(n + (b[k] - n) * t)).join(',')})`
}

function summaryFacts(recap) {
	const items = [[recap.counts[3] + recap.counts[4], 'good days']]
	const comebacks = recap.next[0].filter(v => v >= 0).length
	if (comebacks) {
		items.push([comebacks, comebacks === 1 ? 'comeback' : 'comebacks'])
	} else if (recap.stretches[0]) {
		const [a, b] = recap.stretches[0]
		items.push([`${b - a + 1}d`, 'streak'])
	}
	const averages = recap.monthly.map(v => (v.length >= 5 ? mean(v) : null))
	const top = Math.max(...averages.filter(v => v !== null))
	if (Number.isFinite(top)) {
		items.push([
			monthShort.format(
				new Date(Date.UTC(recap.year, averages.indexOf(top), 1))
			),
			'peak'
		])
	} else {
		items.push([recap.values.length, 'days rated'])
	}
	return items.slice(0, 3)
}

function compassSvg(parts) {
	const maxR = 96
	const rOf = val => 32 + (val / 100) * (maxR - 32)
	const rn = rOf(parts.mood),
		re = rOf(parts.kept),
		rs = rOf(parts.steady),
		rw = rOf(parts.bounce)
	const inner = 24
	const starPoints = [
		[0, -rn],
		[inner, -inner],
		[re, 0],
		[inner, inner],
		[0, rs],
		[-inner, inner],
		[-rw, 0],
		[-inner, -inner]
	]
		.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
		.join(' ')
	const diamond = `0,${(-rn).toFixed(1)} ${re.toFixed(1)},0 0,${rs.toFixed(1)} ${(-rw).toFixed(1)},0`

	const ticks = Array.from({ length: 52 }, (_, i) => {
		const a = (i / 52) * Math.PI * 2,
			major = i % 13 === 0,
			r1 = maxR + 6,
			r2 = maxR + (major ? 14 : 10)
		return `<line x1="${(r1 * Math.sin(a)).toFixed(1)}" y1="${(-r1 * Math.cos(a)).toFixed(1)}" x2="${(r2 * Math.sin(a)).toFixed(1)}" y2="${(-r2 * Math.cos(a)).toFixed(1)}" class="${major ? 'major' : ''}"/>`
	}).join('')

	return `<svg class="sigil" viewBox="-176 -156 352 312" role="img" aria-label="Score compass: Mood ${parts.mood}, Kept ${parts.kept}, Steady ${parts.steady}, Bounce ${parts.bounce}">
		<defs>
			<radialGradient id="orb-fill" cx="50%" cy="44%" r="60%">
				<stop offset="0" stop-color="#fff" stop-opacity=".85"/>
				<stop offset=".32" class="s1"/>
				<stop offset=".72" class="s2" stop-opacity=".75"/>
				<stop offset="1" class="s3" stop-opacity="0"/>
			</radialGradient>
			<radialGradient id="star-wash" cx="50%" cy="46%" r="62%">
				<stop offset="0%" class="s1" stop-opacity=".52"/>
				<stop offset="56%" class="s2" stop-opacity=".22"/>
				<stop offset="100%" class="s3" stop-opacity=".08"/>
			</radialGradient>
			<linearGradient id="star-edge" x1="0" y1="0" x2="1" y2="1">
				<stop offset="0%" class="s1" stop-opacity=".9"/>
				<stop offset="100%" class="s3" stop-opacity=".75"/>
			</linearGradient>
			<filter id="rune-glow" filterUnits="userSpaceOnUse" x="-40" y="-40" width="180" height="180">
				<feGaussianBlur stdDeviation="4" result="b"/>
				<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
			</filter>
		</defs>

		<g class="dial">
			<circle r="${maxR}" class="ring-outer"/>
			<circle r="${rOf(50).toFixed(1)}" class="ring-mid"/>
			<line x1="0" y1="${-maxR}" x2="0" y2="${maxR}" class="axis-line"/>
			<line x1="${-maxR}" y1="0" x2="${maxR}" y2="0" class="axis-line"/>
		</g>
		<g class="ticks">${ticks}</g>
		<g class="arcs"></g>
		<g class="orb"><circle cx="0" cy="0" r="68" fill="url(#orb-fill)"/></g>

		<g class="star-group">
			<polygon points="${diamond}" class="star-diamond"/>
			<polygon points="${starPoints}" class="star-shape"/>
			<circle cx="0" cy="${(-rn).toFixed(1)}" r="4" class="star-node"/>
			<circle cx="${re.toFixed(1)}" cy="0" r="4" class="star-node"/>
			<circle cx="0" cy="${rs.toFixed(1)}" r="4" class="star-node"/>
			<circle cx="${(-rw).toFixed(1)}" cy="0" r="4" class="star-node"/>
		</g>

		<g class="ghost" transform="translate(-28 -28) scale(.56)"></g>
		<g class="rune" transform="translate(-28 -28) scale(.56)"></g>

		<g class="compass-labels">
			<text class="axis-name" x="0" y="${-maxR - 34}" text-anchor="middle">Mood</text>
			<text class="axis-val" x="0" y="${-maxR - 17}" text-anchor="middle">${parts.mood}</text>
			<text class="axis-name" x="0" y="${maxR + 28}" text-anchor="middle">Steady</text>
			<text class="axis-val" x="0" y="${maxR + 46}" text-anchor="middle">${parts.steady}</text>
			<text class="axis-name" x="${maxR + 18}" y="-4" text-anchor="start">Kept</text>
			<text class="axis-val" x="${maxR + 18}" y="14" text-anchor="start">${parts.kept}</text>
			<text class="axis-name" x="${-maxR - 18}" y="-4" text-anchor="end">Bounce</text>
			<text class="axis-val" x="${-maxR - 18}" y="14" text-anchor="end">${parts.bounce}</text>
		</g>
	</svg>`
}

function drawMiniAurora(canvas, days) {
	if (!canvas) return
	const ctx = canvas.getContext('2d')
	if (!ctx) return
	const dpr = Math.min(2, devicePixelRatio || 1)
	const w = canvas.clientWidth || 310,
		h = canvas.clientHeight || 44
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
			ctx.fillRect(x - 0.8, mid - 2, 1.6, 4)
			continue
		}
		const rayH = (Math.abs(v) / 2) * (mid - 2)
		const yEnd = v > 0 ? mid - rayH : mid + rayH
		const g = ctx.createLinearGradient(x, mid, x, yEnd)
		g.addColorStop(0, `${col}55`)
		g.addColorStop(0.7, `${col}cc`)
		g.addColorStop(1, `${col}00`)
		ctx.fillStyle = g
		ctx.fillRect(x - 1, Math.min(mid, yEnd), 2, rayH)
	}
}

export function finaleScreen(recap) {
	const rune = RUNES[recap.rune.key],
		{ score, parts } = recap.rune
	const facts = summaryFacts(recap)
	return `<div class="finale" data-rune="${recap.rune.key}">
		<div class="rune-head">
			<div>
				${rune.rare ? '<div class="eyebrow"><i></i>Rare type</div>' : ''}
				<h1 class="name">${rune.name}</h1>
				<p class="line">${rune.line}</p>
			</div>
			<div class="rune-score-big" aria-label="Score ${score} of 100"><b data-score="${score}">0</b><small>/100</small></div>
		</div>
		<div class="compass-stage">
			${compassSvg(parts)}
			<p class="status" aria-hidden="true"></p>
		</div>
		<div class="rune-foot">
			<canvas class="mini-aurora" aria-hidden="true"></canvas>
			<div class="rune-summary">${facts
				.map(
					([value, label]) => `<span><strong>${value}</strong> ${label}</span>`
				)
				.join('')}</div>
		</div>
	</div>`
}

function tint(elements, colors, ms) {
	for (const el of elements) {
		el.style.setProperty('--fade', `${ms}ms`)
		for (const [i, name] of ['--c1', '--c2', '--c3'].entries())
			el.style.setProperty(name, colors[i])
	}
}

function gather(canvas, recap, ms, alive, x, y) {
	const ctx = canvas.getContext('2d')
	const begin = () => sound.play('leadIn', 0, ms / 1000)
	if (!ctx) {
		begin()
		return wait(ms)
	}
	const ratio = Math.min(2, devicePixelRatio || 1),
		w = canvas.clientWidth,
		h = canvas.clientHeight
	canvas.width = w * ratio
	canvas.height = h * ratio
	ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
	const n = recap.values.length,
		reach = Math.min(w, h) * 0.46
	const dots = recap.values.map((v, i) => ({
		a: i * 2.39996,
		r: 34 + Math.sqrt(i / n) * reach,
		color: palette[v + 2],
		size: 1.3 + Math.random() * 1.5,
		lag: Math.random()
	}))
	let start = null
	return new Promise(done => {
		const frame = now => {
			if (!alive()) return done()
			if (start === null) {
				start = now
				begin()
			}
			const t = Math.min(1, (now - start) / ms)
			ctx.clearRect(0, 0, w, h)
			ctx.globalCompositeOperation = 'lighter'
			for (const d of dots) {
				const pull = Math.max(0, Math.min(1, (t - d.lag * 0.25) / 0.75)),
					e = pull * pull * (3 - 2 * pull),
					r = d.r * (1 - e) + 8 * e,
					a = d.a + t * 3.2 + e * 2.4
				ctx.globalAlpha =
					Math.max(0, Math.min(1, t * 6 - d.lag * 2)) *
					(1 - Math.max(0, (t - 0.82) / 0.18))
				ctx.fillStyle = d.color
				ctx.shadowColor = d.color
				ctx.shadowBlur = 8
				ctx.beginPath()
				ctx.arc(
					x + r * Math.cos(a),
					y + r * Math.sin(a),
					d.size * (1 - e * 0.5),
					0,
					7
				)
				ctx.fill()
			}
			if (t < 1) requestAnimationFrame(frame)
			else {
				ctx.clearRect(0, 0, w, h)
				done()
			}
		}
		requestAnimationFrame(frame)
	})
}

export function playFinale(root, recap, { instant, haptic, snow, opened }) {
	const finale = root.querySelector('.finale')
	if (!finale) return
	const rune = RUNES[recap.rune.key],
		svg = finale.querySelector('.sigil'),
		status = finale.querySelector('.status'),
		ghost = finale.querySelector('.ghost'),
		carved = finale.querySelector('.rune'),
		mini = finale.querySelector('.mini-aurora')
	const monthly = recap.monthly.map(mean)
	svg.querySelector('.arcs').innerHTML = monthly
		.map((v, m) => {
			const a0 = ((m * 30 + 2.5) * Math.PI) / 180,
				a1 = (((m + 1) * 30 - 2.5) * Math.PI) / 180,
				r = 82,
				p = a =>
					`${(r * Math.sin(a)).toFixed(1)} ${(-r * Math.cos(a)).toFixed(1)}`
			return `<path class="arc" pathLength="1" d="M${p(a0)} A${r} ${r} 0 0 1 ${p(a1)}" stroke="${v === null ? '#2b2c30' : moodColor(v)}"/>`
		})
		.join('')
	const strokes = rune.path.split(/(?=M)/)
	carved.innerHTML = strokes
		.map(d => `<path pathLength="1" d="${d}"/>`)
		.join('')
	const arcs = [...svg.querySelectorAll('.arc')],
		paths = [...carved.querySelectorAll('path')]

	drawMiniAurora(mini, recap.days)
	const onResize = () => {
		if (mini.isConnected) drawMiniAurora(mini, recap.days)
	}
	window.addEventListener('resize', onResize)

	const device = root.closest('.device') ?? document.body
	device.querySelector('.finale-fx')?.remove()
	const fx = document.createElement('div')
	fx.className = 'finale-fx'
	fx.innerHTML =
		'<div class="veil"></div><div class="halo"></div><div class="bloom"></div><canvas class="gather"></canvas>'
	root.before(fx)
	const both = [finale, fx]
	const mark = (...names) => {
		for (const el of both) el.classList.add(...names)
	}
	const place = () => {
		const screen = device.getBoundingClientRect(),
			rest = svg.getBoundingClientRect()
		fx.style.setProperty('--ry', `${rest.top + rest.height / 2 - screen.top}px`)
		return {
			x: rest.left + rest.width / 2 - screen.left,
			y: rest.top + rest.height / 2 - screen.top
		}
	}
	let skipped = false
	const alive = () => finale.isConnected && !skipped
	const cancel = () => {
		skipped = true
		window.removeEventListener('resize', onResize)
		sound.cancelRise()
	}

	function open(fast) {
		finale.classList.remove('reveal')
		mark('open')
		if (fast) mark('fast')
		tint(both, rune.colors, fast ? 0 : 900)
		svg.classList.add('orbed', 'ticked', 'compass-open')
		for (const a of arcs) a.classList.add('on')
		for (const p of paths) p.style.transitionDelay = '0s'
		carved.classList.add('carved')
		ghost.style.opacity = 0
		status.style.opacity = 0
		opened?.()
		drawMiniAurora(mini, recap.days)
		const number = finale.querySelector('[data-score]'),
			target = Number(number.dataset.score)
		const settle = fast ? 0 : 900
		setTimeout(() => {
			if (!finale.isConnected) return
			const star = svg.querySelector('.star-shape').getBoundingClientRect()
			snow.shake(
				{
					left: star.left + star.width * 0.2,
					top: star.top + 6,
					width: star.width * 0.6
				},
				14
			)
			snow.fall(7, 14)
		}, settle)
		setTimeout(() => {
			if (!finale.isConnected) return
			if (fast && matchMedia('(prefers-reduced-motion: reduce)').matches) {
				number.textContent = String(target)
				return
			}
			const start = performance.now()
			let ticked = 0
			const step = now => {
				if (!finale.isConnected) return
				const t = Math.max(0, Math.min(1, (now - start) / (fast ? 700 : 1400))),
					shown = String(Math.round(target * (1 - (1 - t) ** 3)))
				if (shown !== number.textContent && now - ticked > 70) {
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
		}, settle + 180)
	}

	if (instant) {
		place()
		open(true)
		return cancel
	}

	const centre = place()
	fx.style.setProperty('--x', `${centre.x}px`)
	fx.style.setProperty('--y', `${centre.y}px`)
	tint(both, MOONLIGHT, 0)
	finale.classList.add('still', 'reveal')
	void finale.offsetWidth
	requestAnimationFrame(() => finale.classList.remove('still'))
	finale.addEventListener(
		'click',
		() => {
			if (!finale.classList.contains('reveal')) return
			cancel()
			open(true)
		},
		{ once: true }
	)
	async function say(text) {
		status.style.opacity = 0
		await wait(240)
		status.textContent = text
		status.style.opacity = text ? 1 : 0
	}
	;(async () => {
		say(`Gathering ${recap.values.length} days`)
		await gather(
			fx.querySelector('.gather'),
			recap,
			2400,
			alive,
			centre.x,
			centre.y
		)
		if (!alive()) return
		mark('glow')
		svg.classList.add('orbed')
		say('Reading your months')
		await wait(450)
		for (const [m, a] of arcs.entries()) {
			if (!alive()) return
			a.classList.add('on')
			if (monthly[m] !== null)
				sound.play('note', 0, averagePitch(monthly[m]), -0.6 + m * 0.11)
			await wait(110)
		}
		svg.classList.add('ticked')
		say('Finding your type')
		const others = Object.values(RUNES).filter(o => o !== rune),
			total = 2400,
			dissolveFrom = 1100,
			step = 65
		let last,
			calmed = false,
			flash = 0
		for (let t = 0; t < total; t += step) {
			let o
			do o = others[Math.floor(Math.random() * others.length)]
			while (o === last)
			last = o
			const fade = Math.max(0, (t - dissolveFrom) / (total - dissolveFrom))
			if (!fade) {
				tint(both, o.colors, 120)
				if (flash++ % 3 === 0) {
					sound.play('tick', 0, Math.random())
					haptic('selection')
				}
			} else if (!calmed) {
				tint(both, MOONLIGHT, 1100)
				calmed = true
			}
			ghost.innerHTML = o.path
				.split(/(?=M)/)
				.map(d => `<path d="${d}"/>`)
				.join('')
			ghost.style.opacity = (0.55 * (1 - fade) ** 1.6).toFixed(3)
			ghost.style.filter = `blur(${(1.5 + fade * 9).toFixed(1)}px)`
			await wait(step)
			if (!alive()) return
		}
		ghost.style.opacity = 0
		say('')
		await wait(550)
		if (!alive()) return
		tint(both, rune.colors, 1300)
		await wait(380)
		if (!alive()) return
		const carve = 1.8,
			each = carve / paths.length
		carved.style.setProperty('--d', `${Math.max(0.55, each)}s`)
		paths.forEach((p, i) => {
			p.style.transitionDelay = `${i * each}s`
			setTimeout(
				() => {
					if (!alive()) return
					haptic('impact', 'light')
				},
				i * each * 1000
			)
		})
		carved.classList.add('carved')
		const revealAfter = carve + 0.3
		sound.play('rise', 0, revealAfter)
		await wait(revealAfter * 1000)
		if (!alive()) return
		sound.play('bloom')
		haptic('notify', 'success')
		open(false)
	})()
	return cancel
}
