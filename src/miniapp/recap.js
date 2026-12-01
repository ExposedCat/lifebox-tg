import { startAurora } from './aurora.js'
import { buildRecap, distribution, sum } from './metrics.js'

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
	stretch0: 'Biggest stretch',
	stretch1: 'Another biggest stretch',
	bright: 'Brightest streak',
	mix: 'Ratings',
	after0: afterTitles[0],
	after1: afterTitles[1],
	after2: afterTitles[2],
	week: 'Weekdays',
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
const legend = (unrated = true) =>
	`<div class="legend">${palette.map((c, i) => `<span><i class="sw" style="--c:${c}"></i>${signed(i - 2)}</span>`).join('')}${unrated ? `<span><i class="sw" style="--c:${empty}"></i>Unrated</span>` : ''}</div>`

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

/** Daily ratings of a run, drawn as bars diverging from the 0 line. */
function dayBars(start, end) {
	const values = recap.days.slice(start, end + 1)
	const bars = values.map((v, j) => {
		const kind = v > 0 ? 'up' : v < 0 ? 'down' : 'zero'
		return `<i class="${kind}" style="--h:${Math.abs(v) / 2};--c:${labelColor(v)};--i:${j}" title="${formatDay(start + j)} · ${signed(v)}"></i>`
	})
	const levels = [2, 1, 0, -1, -2]
		.map(
			(v, j) =>
				`<span style="top:${j * 25}%" class="${v === 0 ? 'zero' : ''}">${signed(v)}</span>`
		)
		.join('')
	return `<div class="plot grow"><div class="days ${values.length > 40 ? 'dense' : ''}" role="img" aria-label="Daily ratings ${range(start, end)}">
		<div class="levels">${levels}</div><div class="bars" style="--n:${values.length}">${bars.join('')}</div></div>
		<div class="ends"><span>${formatDay(start)}</span><span>${formatDay(end)}</span></div></div>`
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
					v = future ? null : recap.days[i]
				cells += `<i class="${future ? 'future' : ''}${marked.has(i) ? ' run' : ''}" style="--c:${labelColor(v)}" title="${formatDay(i)} · ${future ? 'Upcoming' : v === null ? 'Unrated' : signed(v)}"></i>`
			}
			const on = biggest && offset <= biggest[1] && offset + len > biggest[0]
			return `<div class="month${on ? ' on' : ''}" style="--m:${m}"><span>${name}</span><div class="grid">${cells}</div></div>`
		})
		.join('')
}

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
			<button data-mode="run" aria-pressed="${streakOn}">Biggest stretch · ${run[1] - run[0] + 1}d</button>
		</div>`
		: ''
	return `${big(values.length, 'days rated')}
		<div class="plot months ${streakOn ? 'dim' : ''}">${monthGrid()}</div>
		<div class="tools">${legend()}${toggle}</div>`
}

function stretchScreen(key) {
	const bright = key === 'bright'
	const [start, end] = bright ? recap.bright : recap.stretches[key.at(-1)]
	const length = end - start + 1
	const values = recap.days.slice(start, end + 1)
	const counts = distribution(values)
	const sub = bright
		? `<strong>${length} good days in a row</strong>, every one rated +1 or +2.<br>${range(start, end)}`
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
	return heading(titles[key], sub) + dayBars(start, end) + stats(facts)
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
	const outcomes = [neutral + up + high, neutral, up + high]
	const labels = ['neutral or positive', 'neutral', 'positive']
	const max = Math.max(...groups.map(([n]) => n))
	return (
		heading(
			afterTitles[index],
			`On ${outcomes[index]} of ${plural(values.length, 'occasion')}, the next day was <strong>${labels[index]}</strong>.`
		) +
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

function weekdayScreen() {
	const positives = recap.weekly.map(days => days.filter(v => v > 0).length)
	const rates = positives.map((n, i) => n / recap.weekly[i].length)
	const high = Math.max(...rates),
		leaders = week.filter((_, i) => rates[i] === high)
	const percentage = Math.round(high * 100)
	let title = 'An even week',
		description = `Every weekday had <strong>${percentage}% positive ratings</strong>.`
	if (leaders.length === 1) {
		const index = rates.indexOf(high)
		title = `${leaders[0]}s`
		description = `You rated <strong>${positives[index]}/${recap.weekly[index].length} ${title} positively</strong>.`
	} else if (leaders.length < 7) {
		title = 'A shared lead'
		description = `${leaders.join(', ')} tied at <strong>${percentage}% positive</strong>.`
	}
	return (
		heading(title, description) +
		columns(
			rates.map((rate, i) => ({
				h: rate,
				color: rate === high ? palette[4] : '#3d4a47',
				top: `${Math.round(rate * 100)}%`,
				label: week[i].slice(0, 2),
				lead: rate === high
			})),
			'scale'
		)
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
	const positive = recap.counts[3] + recap.counts[4],
		total = recap.values.length
	const [lastPositive, lastTotal] = recap.prior
	const share = percent(positive, total),
		previous = percent(lastPositive, lastTotal)
	const description =
		share === previous
			? 'Same share of positive days as last year.'
			: `${share > previous ? 'Up' : 'Down'} from <strong>${previous}%</strong> last year.`
	return (
		heading(`${share}% positive`, description) +
		columns(
			[
				[recap.year - 1, lastPositive, lastTotal, previous, '#55666d'],
				[recap.year, positive, total, share, palette[4]]
			].map(([year, count, days, value, color], i) => ({
				h: value / 100,
				color,
				top: `${value}%`,
				label: year,
				sub: `${count}/${days} days`,
				lead: i === 1
			})),
			'wide scale'
		)
	)
}

function screen(key) {
	if (key.startsWith('stretch') || key === 'bright') return stretchScreen(key)
	if (key.startsWith('after')) return afterScreen(Number(key.at(-1)))
	return {
		cal: calendarScreen,
		mix: ratingScreen,
		week: weekdayScreen,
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
window.addEventListener('resize', underline)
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
