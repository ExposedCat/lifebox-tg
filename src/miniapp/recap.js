import { startAurora } from './aurora.js'
import { buildRecap, distribution, rated, sum } from './metrics.js'
const $ = q => document.querySelector(q)
const palette = ['#da84aa', '#edaa8c', '#909bb6', '#d3eca0', '#50c6b0'],
	empty = '#242426',
	names = ['Horrible news', 'Bad day', 'Usual day', 'Great day', 'Amazing news']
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
	],
	week = [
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
const d = i => new Date(Date.UTC(recap.year, 0, i + 1)),
	formatDay = i => dateFormat.format(d(i)),
	range = (a, b) =>
		a === b
			? formatDay(a)
			: `${formatDay(a)}–${d(a).getUTCMonth() === d(b).getUTCMonth() ? d(b).getUTCDate() : formatDay(b)}`,
	signed = x => (x > 0 ? `+${x}` : String(x).replace('-', '−')),
	percent = (a, b) => Math.round((100 * a) / b)
const titles = {
	cal: 'Calendar',
	bright: 'Brightest stretch',
	mix: 'Ratings',
	after: 'Next day',
	week: 'Weekdays',
	month: 'Months',
	year: 'Year over year'
}
const labelColor = n => (n === null ? empty : palette[n + 2]),
	plural = (n, s) => `${n} ${s}${n === 1 ? '' : 's'}`
let recap,
	pageIndex = 0,
	streakOn = false
const big = (num, unit, desc = '') =>
	`<h1><span class="big">${num}</span> <span class="unit">${unit}</span></h1>${desc ? '<p class="sub">' + desc + '</p>' : ''}`
const legend = (includeEmpty = false) =>
	`<div class="legend">${[...palette, ...(includeEmpty ? [empty] : [])].map((c, i) => '<span><i class="sw" style="--c:' + c + '"></i>' + (i < 5 ? signed(i - 2) : 'Unrated') + '</span>').join('')}</div>`
const band = ns =>
	ns
		.map((n, j) =>
			n
				? `<i style="flex:${n};--c:${palette[j]}" title="${names[j]}: ${n}"></i>`
				: ''
		)
		.join('')
const monthCells = () => {
	let offset = 0
	return recap.monthly
		.map((_, j) => {
			const len = new Date(Date.UTC(recap.year, j + 1, 0)).getUTCDate(),
				marked = i =>
					recap.longest > 1 && recap.streaks.some(([l, r]) => i >= l && i <= r)
			let cells = ''
			for (let k = 0; k < 31; k++) {
				const i = offset + k
				cells += `<i class="dot ${k >= len ? 'hidden-day' : marked(i) ? 'selected' : ''}" style="--c:${labelColor(recap.days[i] ?? null)}" title="${k < len ? formatDay(i) + ' · ' + (i >= recap.days.length ? 'Upcoming' : recap.days[i] === null ? 'Unrated' : signed(recap.days[i])) : ''}"></i>`
			}
			const active = recap.streaks.some(
				([l, r]) => offset <= r && offset + len > l
			)
			offset += len
			return `<span class="${active ? 'inmonth' : ''}">${months[j]}</span><div class="row">${cells}</div>`
		})
		.join('')
}
const afterTitles = [
	'After a tough day',
	'After a normal day',
	'After a great day'
]
const sectionName = k =>
	k.startsWith('streak')
		? `Longest streak${k.endsWith('List') ? ' · other dates' : k.endsWith('1') ? ' · 2' : ''}`
		: k.startsWith('bright')
			? `Brightest stretch${k.endsWith('List') ? ' · other dates' : k.endsWith('1') ? ' · 2' : ''}`
			: k.startsWith('after')
				? afterTitles[Number(k.at(-1))]
				: titles[k]
function heading(text, sub = '') {
	return `<h1>${text}</h1>${sub ? '<p class="sub">' + sub + '</p>' : ''}`
}
function strip(left, right) {
	const points = recap.days.slice(left, right + 1),
		height = 120,
		width = 432,
		inner = width - 35,
		step = inner / Math.max(1, points.length - 1),
		y = v => 57 - v * 23
	let seg = [],
		lines = [],
		dots = []
	function finish() {
		if (seg.length > 1)
			lines.push(
				`<polyline points="${seg.join(' ')}" fill="none" stroke="#525651" stroke-width="1.25"/>`
			)
		seg = []
	}
	points.forEach((v, j) => {
		if (v === null) {
			finish()
			return
		}
		const x = 25 + j * step
		seg.push(`${x},${y(v)}`)
		dots.push(
			`<circle cx="${x}" cy="${y(v)}" r="${points.length > 60 ? 2 : 3.6}" fill="${labelColor(v)}"><title>${formatDay(left + j)} · ${signed(v)}</title></circle>`
		)
	})
	finish()
	return `<svg class="lineplot" viewBox="0 0 ${width} ${height}" role="img" aria-label="Daily ratings ${range(left, right)}">${[2, 1, 0, -1, -2].map(v => '<text x="0" y="' + (y(v) + 4) + '">' + signed(v) + '</text><line x1="25" x2="' + (width - 10) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + (v === 0 ? '#3e3e3f' : '#1b1b1c') + '"/>').join('')}${lines.join('')}${dots.join('')}</svg>`
}
function calendarScreen() {
	const { values, dates, longest, streaks } = recap
	if (values.length === 1) {
		const value = values[0]
		return (
			big(1, 'day rated') +
			`<div class="plot singleday">
			<b style="--c:${labelColor(value)}">${signed(value)}</b>
			<div>${formatDay(dates[0])}<div class="micro">${names[value + 2]}</div></div></div>`
		)
	}
	const toggle =
		longest <= 1
			? '<p class="average">Longest streak 1 day</p>'
			: `<div class="tools"><div class="seg" role="group" aria-label="Calendar highlight">
			<button data-mode="all" aria-pressed="${!streakOn}">All days</button>
			<button data-mode="run" aria-pressed="${streakOn}">${longest}-day ${streaks.length > 1 ? 'streaks' : 'streak'}</button>
		</div></div>`
	return (
		big(values.length, 'days rated') +
		`<div class="plot cal ${streakOn ? 'dim' : ''}">${monthCells()}</div>` +
		legend(true) +
		toggle
	)
}

function stretchScreen(key) {
	const isStreak = key.startsWith('streak')
	const ranges = isStreak ? recap.streaks : recap.best
	if (key.endsWith('List')) {
		const remaining = ranges.slice(recap.longest >= 5 ? 2 : 1)
		const rows = remaining
			.slice(0, 10)
			.map(([start, end]) => `<li>${range(start, end)}</li>`)
		if (remaining.length > 10)
			rows.push('<li aria-label="Additional dates omitted">…</li>')
		return heading('Also same on…') + `<ul class="dates">${rows.join('')}</ul>`
	}
	const [start, end] = ranges[Number(key.at(-1))]
	const values = rated(recap.days.slice(start, end + 1))
	const summary = isStreak
		? averageText(values)
		: `<b>${values.filter(v => v > 0).length}/${values.length}</b> rated days were positive.`
	return (
		heading(
			isStreak ? `${recap.longest} days in a row` : 'Brightest stretch',
			range(start, end)
		) +
		`<div class="plot">${strip(start, end)}</div><p class="average">${summary}</p>`
	)
}

const averageText = values =>
	`Average ${signed(Number((sum(values) / values.length).toFixed(2)))}`
function ratingScreen() {
	const { counts, values } = recap
	const max = Math.max(...counts)
	const leaders = names.filter((_, index) => counts[index] === max)
	const frequency = `${max} of ${values.length} days (${percent(max, values.length)}%)`
	let title = 'An even split',
		description = `Each rating appeared on <strong>${frequency}</strong>.`
	if (leaders.length === 1) {
		title = leaders[0]
		description = `Your most frequent rating, on <strong>${frequency}</strong>.`
	} else if (leaders.length < 5) {
		title = 'A shared lead'
		description = `${leaders.join(' and ')} each appeared on ${frequency}.`
	}
	const rows = [4, 3, 2, 1, 0].map(
		index => `<div class="val">
		<span><b style="--c:${palette[index]}">${signed(index - 2)}</b>${names[index]}</span>
		<span>${plural(counts[index], 'day')}</span></div>`
	)
	return (
		heading(title, description) +
		`<div class="plot"><div class="band">${band(counts)}</div>
		${rows.join('')}<p class="average">${averageText(values)}</p></div>`
	)
}

function afterScreen(index) {
	const values = recap.next[index]
	const [low, down, neutral, up, high] = distribution(values)
	const negative = low + down,
		positive = up + high
	const outcomes = [neutral + positive, neutral, positive]
	const labels = ['neutral or positive', 'neutral', 'positive']
	const description = `On ${outcomes[index]} of ${plural(values.length, 'occasion')}, the next day was <strong>${labels[index]}</strong>.`
	const rows = [
		[negative, 'Negative', 1],
		[neutral, 'Neutral', 2],
		[positive, 'Positive', 4]
	].map(
		([count, label, color]) =>
			`<div class="val"><span><i class="sw" style="--c:${palette[color]}"></i> &nbsp;${label}</span>
			<span>${plural(count, 'day')}</span></div>`
	)
	return (
		heading(afterTitles[index], description) +
		`<div class="plot"><div class="band">${band([low, down, neutral, up, high])}</div>${rows.join('')}</div>`
	)
}

function weekdayScreen() {
	const positives = recap.weekly.map(
		days => days.filter(value => value > 0).length
	)
	const rates = positives.map((count, i) => count / recap.weekly[i].length)
	const high = Math.max(...rates),
		leaders = week.filter((_, i) => rates[i] === high)
	const percentage = Math.round(high * 100)
	let title = 'An even week',
		description = `Every weekday had <strong>${percentage}% positive ratings</strong>.`
	if (leaders.length === 1) {
		const index = rates.indexOf(high)
		title = leaders[0] + 's'
		description = `You rated <strong>${positives[index]}/${recap.weekly[index].length} ${title} positively</strong>.`
	} else if (leaders.length < 7) {
		title = 'A shared lead'
		description = `${leaders.join(', ')} tied at <strong>${percentage}% positive</strong>.`
	}
	const bars = rates.map(
		(rate, i) => `<div class="barrow"><span>${week[i].slice(0, 3)}</span>
		<div class="track"><i style="width:${rate * 100}%;background:${rate === high ? palette[4] : '#585b58'}"></i></div>
		<span>${Math.round(rate * 100)}%</span></div>`
	)
	return (
		heading(title, description) + `<div class="plot">${bars.join('')}</div>`
	)
}

function monthScreen() {
	const rows = recap.monthly.map((values, i) => {
		const counts = distribution(values)
		return `<div class="barrow"><span>${months[i]}</span><div class="stack" title="${counts.join(' / ')}">${band(counts)}</div>
			<span aria-label="${plural(values.length, 'rated day')}">${values.length}</span></div>`
	})
	return (
		heading('Month by month') +
		`<div class="plot">${rows.join('')}${legend()}</div>`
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
			? 'Same rounded share as last year.'
			: `${share > previous ? 'Up' : 'Down'} from <strong>${previous}%</strong> last year.`
	const years = [
		[recap.year, positive, total, share, palette[4]],
		[recap.year - 1, lastPositive, lastTotal, previous, '#73818a']
	]
	const bars = years.map(
		([year, count, days, percentage, color]) => `<div class="yearrow">
		<p><strong>${year}</strong><span>${percentage}%</span></p>
		<div class="track"><i style="background:${color};width:${percentage}%"></i></div>
		<small>${count}/${days}</small></div>`
	)
	return (
		big(
			share + '%',
			'positive',
			positive * lastTotal === lastPositive * total
				? 'Same as last year.'
				: description
		) + `<div class="plot">${bars.join('')}</div>`
	)
}

function screen(key) {
	if (key.startsWith('streak') || key.startsWith('bright'))
		return stretchScreen(key)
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
	const single = recap.keys.length === 1
	$('.control').hidden = single
	const el = $('.slide')
	transition?.cancel()
	el.innerHTML = screen(recap.keys[pageIndex])
	el.scrollTop = 0
	underline()
	if (direction && !motion.matches) {
		transition = el.animate(
			[
				{ opacity: 0.25, transform: `translateX(${20 * direction}px)` },
				{ opacity: 1, transform: 'translateX(0)' }
			],
			{ duration: 320, easing: 'cubic-bezier(.2,.72,.24,1)' }
		)
	}
	function toggle(on) {
		streakOn = on
		$('.cal').classList.toggle('dim', on)
		el.querySelectorAll('[data-mode]').forEach(b =>
			b.setAttribute('aria-pressed', String((b.dataset.mode === 'run') === on))
		)
		underline()
	}
	el.querySelectorAll('[data-mode]').forEach(b =>
		b.addEventListener('click', () => toggle(b.dataset.mode === 'run'))
	)
	const nav = $('.marks')
	nav.replaceChildren(
		...recap.keys.map((key, j) => {
			const b = document.createElement('button')
			b.setAttribute('aria-label', sectionName(key))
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
	if (!recap) return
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
