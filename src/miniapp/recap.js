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
const empty = '#1c1c1e',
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
	const gutter = 14,
		top = 8,
		bottom = 26,
		inner = width - 2 * gutter - 12,
		step = (height - top - bottom) / Math.max(1, points.length - 1),
		x = v => gutter + 6 + ((2 - v) * inner) / 4,
		y = j => top + j * step,
		r = Math.max(1.8, Math.min(4, step / 2.6)),
		pace = dotPace(points.length)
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
			`<circle cx="${x(v)}" cy="${y(j)}" r="${r}" fill="${labelColor(v)}" style="--t:${120 + j * pace}ms"><title>${formatDay(left + j)} · ${signed(v)}</title></circle>`
		)
	})
	finish()
	const grid = [2, 1, 0, -1, -2]
		.map(
			v =>
				`<line x1="${x(v)}" x2="${x(v)}" y1="${top}" y2="${height - bottom}" stroke="${v === 0 ? '#3e3e3f' : '#1b1b1c'}"/><text class="value" x="${x(v)}" y="${height - 6}">${signed(v)}</text>`
		)
		.join('')
	// The dates are in the subtitle above; each dot still names its day on hover.
	box.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${grid}<g class="trace">${lines.join('')}</g>${dots.join('')}</svg>`
}
const drawStrips = () => document.querySelectorAll('.vstrip').forEach(drawStrip)
/** Milliseconds between dots as a streak draws in: slower for short runs. */
const dotPace = n => Math.min(70, 1500 / n)

/** The streak as a melody, one note per dot (thinned so notes stay 45 ms apart). */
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
const mixBar = counts =>
	`<div class="mix-bar">${counts
		.map((n, i) => (n ? `<i style="flex:${n};--c:${palette[i]}"></i>` : ''))
		.join('')}</div>`

/** Two monthly-average lines, yours and your mate's, around the zero line. */
function mateMonths(mine, theirs) {
	const w = 340,
		h = 124,
		bottom = 24,
		lo = Math.min(-0.6, ...[...mine, ...theirs].filter(v => v !== null)) - 0.1,
		hi = Math.max(0.6, ...[...mine, ...theirs].filter(v => v !== null)) + 0.1,
		x = i => 8 + (i / 11) * (w - 16),
		y = v => 6 + (1 - (v - lo) / (hi - lo)) * (h - bottom - 6)
	const line = (values, color) => {
		let d = '',
			pen = false
		values.forEach((v, i) => {
			if (v === null) {
				pen = false
				return
			}
			d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`
			pen = true
		})
		return `<path d="${d}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${values
			.map((v, i) =>
				v === null
					? ''
					: `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${color}" stroke="#000" stroke-width="2"/>`
			)
			.join('')}`
	}
	return `<svg class="mate-months" viewBox="0 0 ${w} ${h}" role="img" aria-label="Average rating by month">
		<line x1="0" x2="${w}" y1="${y(0)}" y2="${y(0)}" stroke="#3e3e3f"/>
		${months.map((m, i) => `<text x="${x(i)}" y="${h - 4}" text-anchor="middle">${m[0]}</text>`).join('')}
		${line(theirs, '#9b8cff')}${line(mine, '#50c6b0')}
	</svg>`
}

/** Mood Mate: the regular whose year looked most like yours. */
function mateScreen() {
	const mate = recap.mate,
		name = escapeHtml(mate.name),
		mine = recap.monthly.map(v => (v.length ? sum(v) / v.length : null)),
		myAverage = sum(recap.values) / recap.values.length
	return `${heading('Mood Mate', 'Who felt like you, when you did')}
		${mate.mutual ? '<p class="mutual-badge">Each other’s mate</p>' : ''}
		<div class="mates${mate.mutual ? ' mutual' : ''}">
			<span class="avatar me" data-me>${initial(window.Telegram?.WebApp?.initDataUnsafe?.user?.first_name ?? 'You')}</span>
			<span class="avatar mate" data-mate>${initial(mate.name)}</span>
		</div>
		<p class="mate-names">You <span>&amp;</span> ${name}</p>
		${stats([
			['Days together', mate.shared],
			['Same rating', mate.same],
			['Rough together', mate.bothBad]
		])}
		<div class="mate-mix">
			<span>You</span>${mixBar(recap.counts)}<b>${signed(Number(myAverage.toFixed(2)))}</b>
			<span>${name}</span>${mixBar(mate.mix)}<b>${signed(mate.average)}</b>
		</div>
		${mateMonths(mine, mate.monthly)}`
}

let matePhoto = null
/** Real photos where Telegram allows it; initials stay otherwise. */
async function paintMate(root) {
	const app = window.Telegram?.WebApp
	const own = app?.initDataUnsafe?.user?.photo_url
	const me = root.querySelector('[data-me]')
	if (
		me &&
		typeof own === 'string' &&
		own.startsWith('https://t.me/i/userpic/')
	) {
		const image = new Image()
		image.onload = () => {
			me.style.backgroundImage = `url("${own}")`
			me.textContent = ''
		}
		image.src = own
	}
	if (matePhoto === null && app?.initData)
		matePhoto = fetch('/api/mate-photo', { method: 'POST', body: app.initData })
			.then(response => (response.ok ? response.blob() : null))
			.then(blob => (blob ? URL.createObjectURL(blob) : ''))
			.catch(() => '')
	const url = await matePhoto
	const avatar = root.querySelector('[data-mate]')
	if (url && avatar) {
		avatar.style.backgroundImage = `url("${url}")`
		avatar.textContent = ''
	}
}

function screen(key) {
	if (key.startsWith('stretch') || key === 'bright') return stretchScreen(key)
	if (key.startsWith('after')) return afterScreen(Number(key.at(-1)))
	if (key.startsWith('week')) return weekdayScreen(key.slice(4))
	return {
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
			el.animate(
				[
					{ filter: 'drop-shadow(0 0 0 #7fe3c000)' },
					{ filter: 'drop-shadow(0 0 18px #7fe3c0aa)' },
					{ filter: 'drop-shadow(0 0 0 #7fe3c000)' }
				],
				{ duration: 900, easing: 'ease-out' }
			)
		}
		requestAnimationFrame(step)
	}
}

/** Telegram haptics: selection, impact (light/medium) or notification (success). */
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
/** How bright a screen feels, from −1 (tough) to +1 (bright). */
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

/**
 * The aurora's colour follows the mood: green when bright, through blue to
 * violet when neutral, and a dim crimson when tough.
 */
const aurora = { hue: 0, glow: 1 }
const auroraFilter = (glow = aurora.glow) =>
	`hue-rotate(${aurora.hue}deg) brightness(${glow})`
function setMood(m) {
	aurora.hue = m >= 0 ? 110 * (1 - m) ** 2 : 110 + 80 * -m
	aurora.glow = m < 0 ? 1 + 0.25 * m : 1
	$('.aurora').style.filter = auroraFilter()
	sound.mood(m)
}
/** The aurora flares up and settles; bright moments add a sparkle and a success buzz. */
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

/** Each month's note follows its average, so the calendar plays the year. */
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

/** Ripple, note and a small label for a tapped calendar day. */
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
/**
 * Lays the calendar out with the biggest months that fit the screen. For each
 * row length that divides twelve, it narrows the block until nothing scrolls
 * (cells are square, so height follows width; labels and gaps don't, hence a
 * few passes), then keeps the row length that left the widest months. Ties go
 * to the longer rows.
 */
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
	`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`
$('#back').innerHTML = icon('M20 12H4m7-7-7 7 7 7')

function refresh(direction = 0) {
	$('.control').hidden = recap.keys.length === 1
	const el = $('.slide')
	transition?.cancel()
	cancelFinale?.()
	cancelFinale = null
	$('.finale-fx')?.remove()
	el.innerHTML = screen(recap.keys[pageIndex])
	el.dataset.screen = recap.keys[pageIndex].replace(/\d$/, '')
	el.scrollTop = 0
	fitMonths()
	underline()
	countUp(el)
	drawStrips()
	const key = recap.keys[pageIndex],
		mood = moodOf(key)
	setMood(mood)
	snow.clear()
	if (direction) {
		sound.play('turn', 0, direction)
		haptic('selection')
		stars.shift(direction)
	}
	let settle = 0
	if (key === 'cal' && recap.values.length > 1) {
		playYear()
		snow.fall(5, 10)
	}
	if (key === 'weekBest') snow.fall(5, 12)
	for (const box of el.querySelectorAll('.vstrip')) settle = playStrip(box)
	const brightest =
		key === 'bright' ||
		(key === 'year' &&
			el.querySelector('.sub')?.textContent.includes('brightest year'))
	if (key === 'mate') paintMate(el)
	if (key === 'rune') {
		// The full reveal plays once; later visits open straight onto the result.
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
/**
 * When a cubic-bezier(x1, y1, x2, y2) easing first reaches `value`, as a
 * fraction of the animation's duration.
 */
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
// Matches the grow animation's easing in recap.css: the bar is all but full
// a little before halfway, long before the animation formally ends.
const BAR_TOP = easingReaches(0.2, 0.75, 0.2, 1, 0.95)

// Columns knock a little snow off their tops, with a tine, the moment they reach full height.
$('.slide').addEventListener('animationstart', e => {
	const bar = e.target
	if (e.animationName !== 'grow' || !bar.matches('.well > i')) return
	const height = Number(bar.style.getPropertyValue('--h'))
	if (!(height > 0)) return
	const duration =
		Number.parseFloat(getComputedStyle(bar).animationDuration) * 1000
	setTimeout(() => {
		if (!bar.isConnected) return
		const rect = bar.getBoundingClientRect(),
			// The bar may still be a hair short of full; aim at its final top.
			top = {
				left: rect.left,
				width: rect.width,
				top: rect.bottom - bar.offsetHeight
			}
		snow.shake(top, Math.max(2, Math.min(9, Math.round(rect.width / 6))))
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
		document.fonts?.ready.then(() => {
			fitMonths()
			underline()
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
				? 'M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11'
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
startAurora($('.aurora'), motion)
const stars = startStars($('.stars'), motion)
const snow = startSnow($('.snow'), motion)
loadRecap()
