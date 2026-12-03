/**
 * The last Wrapped screen: the year's score and its rune. The reveal gathers
 * the year's days into an orb, reads the months around it, flashes other runes
 * until they dissolve, then carves the real one and lets the result fade in.
 */
import { palette, sum, weekdays } from './metrics.js'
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
		colors: ['#c79bff', '#5b6cff', '#ff6fa8'],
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
		colors: ['#f4d79c', '#c9a15a', '#55c2b2'],
		path: 'M36 10 V90 M36 10 L68 32 M36 36 L68 58',
		rare: true
	},
	keel: {
		name: 'Even Keel',
		line: 'Most days, just right.',
		colors: ['#bdf0d2', '#8fbfae', '#b7c4ea'],
		path: 'M46 20 L26 40 L46 60 M54 40 L74 60 L54 80',
		rare: true
	}
}
const MOONLIGHT = ['#e3e6ee', '#8d96ad', '#4f5a74']
const PARTS = [
	['mood', 'Mood'],
	['kept', 'Kept up'],
	['steady', 'Steady'],
	['bounce', 'Bounce-back']
]
const monthName = new Intl.DateTimeFormat('en-US', {
	month: 'long',
	timeZone: 'UTC'
})
const weekNames = [
	'Monday',
	'Tuesday',
	'Wednesday',
	'Thursday',
	'Friday',
	'Saturday',
	'Sunday'
]
const mean = values => (values.length ? sum(values) / values.length : null)
const wait = ms => new Promise(done => setTimeout(done, ms))

/** A rating colour for an average from −2 to +2, blended between palette steps. */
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

function highlights(recap) {
	const items = [[recap.values.length, 'days rated']]
	const run = recap.stretches[0]
	if (run) items.push([`${run[1] - run[0] + 1}-day`, 'best streak'])
	items.push([recap.counts[3] + recap.counts[4], 'good days'])
	const comebacks = recap.next[0].filter(v => v >= 0).length
	if (comebacks)
		items.push([comebacks, comebacks === 1 ? 'comeback' : 'comebacks'])
	const averages = recap.monthly.map(v => (v.length >= 5 ? mean(v) : null))
	const top = Math.max(...averages.filter(v => v !== null))
	if (Number.isFinite(top))
		items.push([
			monthName.format(
				new Date(Date.UTC(recap.year, averages.indexOf(top), 1))
			),
			'best month'
		])
	if (recap.weekly.every(v => v.length >= 4)) {
		const best = weekdays(recap.weekly).best
		if (best.length === 1) items.push([weekNames[best[0]], 'best day'])
	}
	return items
}

function sigil() {
	const ticks = Array.from({ length: 52 }, (_, i) => {
		const a = (i / 52) * Math.PI * 2,
			r2 = i % 13 === 0 ? 96 : 100
		return `<line x1="${110 + 104 * Math.sin(a)}" y1="${110 - 104 * Math.cos(a)}" x2="${110 + r2 * Math.sin(a)}" y2="${110 - r2 * Math.cos(a)}"/>`
	}).join('')
	return `<svg class="sigil" viewBox="0 0 220 220" aria-hidden="true">
		<defs>
			<radialGradient id="orb-fill" cx="50%" cy="42%" r="60%">
				<stop offset="0" stop-color="#fff" stop-opacity=".9"/>
				<stop offset=".3" class="s1"/>
				<stop offset=".72" class="s2" stop-opacity=".8"/>
				<stop offset="1" class="s3" stop-opacity="0"/>
			</radialGradient>
			<linearGradient id="score-fill" x1="0" y1="0" x2="1" y2="1">
				<stop offset="0" class="s1"/><stop offset="1" class="s3"/>
			</linearGradient>
			<filter id="rune-glow" filterUnits="userSpaceOnUse" x="-30" y="-30" width="160" height="160">
				<feGaussianBlur stdDeviation="5" result="b"/>
				<feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
			</filter>
		</defs>
		<g class="ticks">${ticks}</g>
		<g class="arcs"></g>
		<g class="orb"><circle cx="110" cy="110" r="76" fill="url(#orb-fill)"/></g>
		<g class="ghost" transform="translate(70 70) scale(.8)"></g>
		<g class="rune" transform="translate(70 70) scale(.8)"></g>
	</svg>`
}

export function finaleScreen(recap) {
	const rune = RUNES[recap.rune.key],
		{ score, parts } = recap.rune
	const monthly = recap.monthly.map(mean)
	const reach = Math.max(1, ...monthly.filter(v => v !== null).map(Math.abs))
	const strip = monthly
		.map((v, k) =>
			v === null
				? `<i class="none" style="--k:${k}"></i>`
				: `<i class="${v < 0 ? 'low' : ''}" style="--k:${k};--h:${Math.max(2, (Math.abs(v) / reach) * 25).toFixed(1)}px;--c:${moodColor(v)}"></i>`
		)
		.join('')
	return `<div class="finale" data-rune="${recap.rune.key}">
		${sigil()}
		<p class="status" aria-hidden="true"></p>
		<div class="result">
			${rune.rare ? '<span class="rare">Rare type</span>' : ''}
			<h1 class="name">${rune.name}</h1>
			<p class="line">${rune.line}</p>
			<div class="score">
				<div class="ring" role="img" aria-label="Score ${score} of 100">
					<svg viewBox="0 0 100 100"><circle class="track" cx="50" cy="50" r="44"/><circle class="fill" cx="50" cy="50" r="44" pathLength="100"/></svg>
					<b data-score="${score}">0</b>
				</div>
				<div class="parts">${PARTS.map(
					([key, label], k) =>
						`<div style="--v:${parts[key]};--k:${k}"><span>${label}</span><span>${parts[key]}</span><i></i></div>`
				).join('')}</div>
			</div>
			<div class="facts">${highlights(recap)
				.map(([value, label]) => `<span><b>${value}</b>${label}</span>`)
				.join('')}</div>
			<div class="strip" role="img" aria-label="Average rating by month">${strip}</div>
		</div>
	</div>`
}

/** Glides the three rune colours of each element to `colors` over `ms`. */
function tint(elements, colors, ms) {
	for (const el of elements) {
		el.style.setProperty('--fade', `${ms}ms`)
		for (const [i, name] of ['--c1', '--c2', '--c3'].entries())
			el.style.setProperty(name, colors[i])
	}
}

/** The year's rated days, each a dot in its colour, spiral into (x, y). */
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
	// Timed from the first frame, so a slow first paint doesn't eat the spiral.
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

/**
 * Plays the reveal into a rendered finale, or shows the result at once when
 * `instant`. Tapping the screen during the reveal skips to the result.
 * `opened` runs once the result starts to show. The returned function cancels
 * the reveal when the slide is replaced.
 */
export function playFinale(root, recap, { instant, haptic, snow, opened }) {
	const finale = root.querySelector('.finale')
	if (!finale) return
	const rune = RUNES[recap.rune.key],
		svg = finale.querySelector('.sigil'),
		status = finale.querySelector('.status'),
		ghost = finale.querySelector('.ghost'),
		carved = finale.querySelector('.rune')
	const monthly = recap.monthly.map(mean)
	svg.querySelector('.arcs').innerHTML = monthly
		.map((v, m) => {
			const a0 = ((m * 30 + 2.5) * Math.PI) / 180,
				a1 = (((m + 1) * 30 - 2.5) * Math.PI) / 180,
				p = a => `${110 + 88 * Math.sin(a)} ${110 - 88 * Math.cos(a)}`
			return `<path class="arc" pathLength="1" d="M${p(a0)} A88 88 0 0 1 ${p(a1)}" stroke="${v === null ? '#2b2c30' : moodColor(v)}"/>`
		})
		.join('')
	const strokes = rune.path.split(/(?=M)/)
	carved.innerHTML = strokes
		.map(d => `<path pathLength="1" d="${d}"/>`)
		.join('')
	const arcs = [...svg.querySelectorAll('.arc')],
		paths = [...carved.querySelectorAll('path')]
	// Glows live behind the whole screen, so nothing clips them to the slide.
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
			box = finale.getBoundingClientRect(),
			rest = svg.getBoundingClientRect()
		fx.style.setProperty('--ry', `${rest.top + rest.height / 2 - screen.top}px`)
		return {
			x: box.left + box.width / 2 - screen.left,
			y: box.top + box.height / 2 - screen.top,
			drop: box.top + box.height / 2 - (rest.top + rest.height / 2)
		}
	}
	let skipped = false
	const alive = () => finale.isConnected && !skipped
	const cancel = () => {
		skipped = true
		sound.cancelRise()
	}

	function open(fast) {
		finale.classList.remove('reveal')
		mark('open')
		if (fast) mark('fast')
		tint(both, rune.colors, fast ? 0 : 900)
		svg.classList.add('orbed', 'ticked')
		for (const a of arcs) a.classList.add('on')
		for (const p of paths) p.style.transitionDelay = '0s'
		carved.classList.add('carved')
		ghost.style.opacity = 0
		status.style.opacity = 0
		opened?.()
		const number = finale.querySelector('[data-score]'),
			target = Number(number.dataset.score)
		const settle = fast ? 0 : 1500
		setTimeout(() => {
			if (!finale.isConnected) return
			// Snow shakes off the orb once it has come to rest, then falls for a while.
			const orb = svg.querySelector('.orb circle').getBoundingClientRect()
			snow.shake(
				{
					left: orb.left + orb.width * 0.2,
					top: orb.top + 4,
					width: orb.width * 0.6
				},
				14
			)
			snow.fall(7, 16)
		}, settle)
		setTimeout(() => {
			if (!finale.isConnected) return
			finale.querySelector('.fill').style.strokeDashoffset = 100 - target
			const start = performance.now()
			let ticked = 0
			const step = now => {
				if (!finale.isConnected) return
				const t = Math.max(0, Math.min(1, (now - start) / 1600)),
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
			if (fast && matchMedia('(prefers-reduced-motion: reduce)').matches)
				number.textContent = String(target)
			else requestAnimationFrame(step)
		}, settle + 300)
	}

	if (instant) {
		place()
		return open(true)
	}

	// The orb waits in the middle of the screen, then glides up to its place
	// above the result. Measured at rest, and moved there without a transition.
	const centre = place()
	finale.style.setProperty('--drop', `${centre.drop}px`)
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
		await wait(260)
		status.textContent = text
		status.style.opacity = text ? 1 : 0
	}
	;(async () => {
		// The year's days spiral into the centre.
		say(`Gathering ${recap.values.length} days`)
		await gather(
			fx.querySelector('.gather'),
			recap,
			2600,
			alive,
			centre.x,
			centre.y
		)
		if (!alive()) return
		// A moonlit orb forms and each month lights up around it.
		mark('glow')
		svg.classList.add('orbed')
		say('Reading your months')
		await wait(500)
		for (const [m, a] of arcs.entries()) {
			if (!alive()) return
			a.classList.add('on')
			if (monthly[m] !== null)
				sound.play('note', 0, averagePitch(monthly[m]), -0.6 + m * 0.11)
			await wait(120)
		}
		svg.classList.add('ticked')
		// Other runes flash through too fast to read, then dissolve to nothing.
		say('Finding your type')
		const others = Object.values(RUNES).filter(o => o !== rune),
			total = 2800,
			dissolveFrom = 1300,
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
				tint(both, MOONLIGHT, 1200)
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
		// An empty orb for a moment, then the real colours seep in and the rune is carved.
		say('')
		await wait(700)
		if (!alive()) return
		tint(both, rune.colors, 1400)
		await wait(450)
		if (!alive()) return
		const carve = 2,
			each = carve / paths.length
		carved.style.setProperty('--d', `${Math.max(0.6, each)}s`)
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
		const revealAfter = carve + 0.35
		sound.play('rise', 0, revealAfter)
		await wait(revealAfter * 1000)
		if (!alive()) return
		sound.play('bloom')
		haptic('notify', 'success')
		open(false)
	})()
	return cancel
}
