import { startAurora } from './aurora.js'
import { buildRecap, distribution, sum, weekdays } from './metrics.js'

const $ = q => document.querySelector(q)
const palette = ['#da84aa', '#edaa8c', '#909bb6', '#d3eca0', '#50c6b0'],
	empty = '#1c1c1e',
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
// Days the bot posted no daily poll (outages and the 2026 server move), so
// nobody could rate them.
const NO_POLL_DAYS = new Set([
	'2026-03-25',
	'2026-06-26',
	'2026-07-06',
	'2026-07-07',
	'2026-07-08',
	'2026-07-09',
	'2026-07-10',
	'2026-07-11',
	'2026-07-12',
	'2026-07-13',
	'2026-07-14',
	'2026-07-15',
	'2026-10-17'
])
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
	year: 'Year over year'
}

let recap,
	pageIndex = 0,
	streakOn = false

const heading = (text, sub = '') =>
	`<h1>${text}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}`
const big = (num, unit) =>
	`<h1 class="hero"><span class="big" data-count="${num}">${num}</span> <span class="unit">${unit}</span></h1>`
const stats = items =>
	`<dl class="stats">${items.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`
const legend = (unrated = true, noPoll = false) =>
	`<div class="legend">${palette.map((c, i) => `<span><i class="sw" style="--c:${c}"></i>${signed(i - 2)}</span>`).join('')}${unrated ? `<span><i class="sw" style="--c:${empty}"></i>Unrated</span>` : ''}${noPoll ? '<span><i class="sw nopoll"></i>No poll</span>' : ''}</div>`

/**
 * Vertical columns that grow from the floor. Each item:
 * { h: 0..1, color | segments, top, label, sub, lead }
 */
function columns(items, className = '') {
	const cols = items.map((item, j) => {
		const fill = item.segments
			? `<i class="stack" style="--h:${item.h}">${item.segments
					.map(([n, c]) => (n ? `<b style="flex:${n};--c:${c}"></b>` : ''))
					.join('')}</i>`
			: `<i style="--h:${item.h};--c:${item.color}"></i>`
		return `<div class="col${item.lead ? ' lead' : ''}" style="--i:${j}">
			<span class="top">${item.top}</span>
			<div class="well">${fill}</div>
			<span class="label">${item.label}</span>${item.sub ? `<small>${item.sub}</small>` : ''}
		</div>`
	})
	return `<div class="plot grow"><div class="columns ${className}">${cols.join('')}</div></div>`
}

/**
 * Daily ratings of a run as an upright line read top to bottom: the first
 * day at the top, the last at the bottom, +2 on the left and −2 on the right. Drawn after layout
 * so it fills whatever height the screen leaves.
 */
const strip = (left, right) =>
	`<div class="plot grow vstrip" data-from="${left}" data-to="${right}" role="img" aria-label="Daily ratings ${range(left, right)}"></div>`

function drawStrip(box) {
	const left = Number(box.dataset.from),
		points = recap.days.slice(left, Number(box.dataset.to) + 1),
		width = box.clientWidth,
		height = box.clientHeight
	if (!width || !height) return
	const gutter = 48,
		top = 8,
		bottom = 26,
		inner = width - 2 * gutter - 12,
		step = (height - top - bottom) / Math.max(1, points.length - 1),
		x = v => gutter + 6 + ((2 - v) * inner) / 4,
		y = j => top + j * step,
		r = Math.max(1.8, Math.min(4, step / 2.6))
	const lines = [],
		dots = []
	let segment = []
	const finish = () => {
		if (segment.length > 1)
			lines.push(
				`<polyline points="${segment.join(' ')}" fill="none" stroke="#525651" stroke-width="1.25" stroke-linejoin="round"/>`
			)
		segment = []
	}
	points.forEach((v, j) => {
		if (v === null) return finish()
		segment.push(`${x(v)},${y(j)}`)
		dots.push(
			`<circle cx="${x(v)}" cy="${y(j)}" r="${r}" fill="${labelColor(v)}" style="--i:${Math.min(j, 60)}"><title>${formatDay(left + j)} · ${signed(v)}</title></circle>`
		)
	})
	finish()
	const grid = [2, 1, 0, -1, -2]
		.map(
			v =>
				`<line x1="${x(v)}" x2="${x(v)}" y1="${top}" y2="${height - bottom}" stroke="${v === 0 ? '#3e3e3f' : '#1b1b1c'}"/><text class="value" x="${x(v)}" y="${height - 6}">${signed(v)}</text>`
		)
		.join('')
	// First date on the left, last date on the right, so the gutters balance.
	const dates = `<text class="date" x="0" y="${y(0) + 4}">${formatDay(left)}</text><text class="date end" x="${width}" y="${y(points.length - 1) + 4}">${formatDay(left + points.length - 1)}</text>`
	box.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${grid}${dates}<g class="trace">${lines.join('')}</g>${dots.join('')}</svg>`
}
const drawStrips = () => document.querySelectorAll('.vstrip').forEach(drawStrip)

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
				cells += `<i class="${kind}${marked.has(i) ? ' run' : ''}" style="--c:${labelColor(v)}" title="${formatDay(i)} · ${status}"></i>`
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
	const sub = bright
		? `<strong>${length} good days in a row</strong>.<br>${range(start, end)}`
		: `You rated <strong>${length} days in a row</strong> without missing one.<br>${range(start, end)}`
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
	return heading(titles[key], sub) + strip(start, end) + stats(facts)
}

function ratingScreen() {
	const { counts, values } = recap
	const max = Math.max(...counts)
	const leaders = names.filter((_, i) => counts[i] === max)
	const frequency = `${max} of ${values.length} days (${percent(max, values.length)}%)`
	let title = 'An even split',
		description = `Each rating appeared on <strong>${frequency}</strong>.`
	if (leaders.length === 1) {
		title = leaders[0]
		description = `Your most frequent rating, on <strong>${frequency}</strong>.`
	} else if (leaders.length < 5) {
		title = 'A shared lead'
		description = `${leaders.join(' and ')} each appeared on <strong>${frequency}</strong>.`
	}
	return (
		heading(title, description) +
		columns(
			counts.map((n, i) => ({
				h: n / max,
				color: palette[i],
				top: n,
				label: signed(i - 2),
				sub: short[i],
				lead: n === max
			}))
		) +
		stats([
			['Average', average(values)],
			['Positive', `${percent(counts[3] + counts[4], values.length)}%`]
		])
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
			? `The next day was negative, neutral and positive equally often, ${max} times each.`
			: `The next day was most often <strong>${common.join(' or ')}</strong>: ${max} of ${plural(values.length, 'occasion')}${common.length > 1 ? ' each' : ''}.`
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
			'focus'
		) +
		legend(false)
	)
}

function monthScreen() {
	const counts = recap.monthly.map(values => values.length)
	const best = recap.monthly.map(values =>
		values.length ? sum(values) / values.length : Number.NEGATIVE_INFINITY
	)
	const top = Math.max(...best)
	const leader = best.indexOf(top)
	return (
		heading(
			'Month by month',
			`Brightest month: <strong>${new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(recap.year, leader, 1)))}</strong>, averaging ${signed(Number(top.toFixed(2)))}.`
		) +
		columns(
			recap.monthly.map((values, i) => ({
				h: counts[i] / 31,
				segments: distribution(values).map((n, j) => [n, palette[j]]),
				top: counts[i] || '',
				label: months[i].slice(0, 1),
				lead: i === leader
			})),
			'thin'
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
				color: i === years.length - 1 ? palette[4] : '#55666d',
				top: `${entry.share}%`,
				label: entry.year,
				sub: `${entry.positive}/${entry.total} days`,
				lead: i === years.length - 1
			})),
			years.length > 2 ? 'scale' : 'wide scale'
		)
	)
}

function screen(key) {
	if (key.startsWith('stretch') || key === 'bright') return stretchScreen(key)
	if (key.startsWith('after')) return afterScreen(Number(key.at(-1)))
	if (key.startsWith('week')) return weekdayScreen(key.slice(4))
	return {
		cal: calendarScreen,
		mix: ratingScreen,
		month: monthScreen,
		year: yearScreen
	}[key]()
}

const motion = matchMedia('(prefers-reduced-motion: reduce)')
let transition = null

function countUp(root) {
	if (motion.matches) return
	for (const el of root.querySelectorAll('[data-count]')) {
		const target = Number(el.dataset.count),
			start = performance.now()
		if (!(target > 1)) continue
		const step = now => {
			const t = Math.min(1, (now - start) / 900)
			el.textContent = String(Math.round(target * (1 - (1 - t) ** 3)))
			if (t < 1 && el.isConnected) requestAnimationFrame(step)
		}
		requestAnimationFrame(step)
	}
}
function underline() {
	const s = $('.seg')
	if (!s) return
	const b = s.querySelector('[aria-pressed=true]')
	s.style.setProperty('--left', `${b.offsetLeft}px`)
	s.style.setProperty('--width', `${b.offsetWidth}px`)
}
window.addEventListener('resize', () => {
	underline()
	drawStrips()
})
const icon = path =>
	`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`
$('#back').innerHTML = icon('M20 12H4m7-7-7 7 7 7')

function refresh(direction = 0) {
	$('.control').hidden = recap.keys.length === 1
	const el = $('.slide')
	transition?.cancel()
	el.innerHTML = screen(recap.keys[pageIndex])
	el.dataset.screen = recap.keys[pageIndex].replace(/\d$/, '')
	el.scrollTop = 0
	underline()
	countUp(el)
	drawStrips()
	if (direction && !motion.matches) {
		transition = el.animate(
			[
				{
					opacity: 0,
					transform: `translateX(${24 * direction}px)`,
					filter: 'blur(6px)'
				},
				{ opacity: 1, transform: 'none', filter: 'none' }
			],
			{ duration: 380, easing: 'cubic-bezier(.2,.72,.24,1)' }
		)
	}
	el.querySelectorAll('[data-mode]').forEach(b =>
		b.addEventListener('click', () => {
			streakOn = b.dataset.mode === 'run'
			el.querySelector('.months').outerHTML =
				`<div class="plot months settled ${streakOn ? 'dim' : ''}">${monthGrid()}</div>`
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
		...recap.keys.map((key, j) => {
			const b = document.createElement('button')
			b.setAttribute('aria-label', titles[key])
			b.setAttribute('aria-current', j === pageIndex)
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
let touch = null
$('.slide').addEventListener(
	'touchstart',
	e => {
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
		app.setHeaderColor('#000000')
		app.setBackgroundColor('#000000')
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
		refresh()
		document.fonts?.ready.then(underline)
	} catch {
		$('.slide').inert = false
		const retry = document.createElement('button')
		retry.className = 'action'
		retry.textContent = 'Try again'
		retry.onclick = loadRecap
		showMessage('Couldn’t load your recap', '', retry)
	}
}
startAurora($('.aurora'), motion)
loadRecap()
