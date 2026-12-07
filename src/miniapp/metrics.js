// Days the bot posted no daily poll (outages and the 2026 server move), so
// nobody could rate them.
export const NO_POLL_DAYS = new Set([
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
/** Rating colours from −2 to +2. */
export const palette = ['#f2637c', '#f59b62', '#7f93b0', '#77d99e', '#34dec2']
export const sum = values => values.reduce((total, value) => total + value, 0)
export const rated = days => days.filter(value => value !== null)
export const distribution = values => {
	const counts = [0, 0, 0, 0, 0]
	for (const value of values) counts[value + 2]++
	return counts
}

const length = ([start, end]) => end - start + 1
const round = x => Math.round(x * 100) / 100
const leaders = (scores, pick) => {
	const target = pick(...scores)
	return scores.flatMap((score, i) => (score === target ? [i] : []))
}

/**
 * Weekday standings by score: best and toughest by average rating (rounded to
 * two decimals so near-ties read as ties), most usual by share of 0 ratings.
 */
export function weekdays(weekly) {
	const averages = weekly.map(v => round(sum(v) / v.length))
	const usual = weekly.map(v => round(v.filter(x => x === 0).length / v.length))
	return {
		averages,
		usual,
		best: leaders(averages, Math.max),
		usualest: leaders(usual, Math.max),
		worst: leaders(averages, Math.min)
	}
}

/** Consecutive calendar days whose value passes `keep`, as [start, end] index pairs. */
export function runs(days, keep) {
	const found = []
	for (const [i, value] of days.entries()) {
		if (value === null || !keep(value)) continue
		const last = found.at(-1)
		if (last && last[1] === i - 1) last[1] = i
		else found.push([i, i])
	}
	return found
}

/** Longest first; equal lengths keep calendar order. */
const byLength = (a, b) => length(b) - length(a) || a[0] - b[0]

export function buildRecap({ year, days, history = [], mate = null }) {
	const monthly = Array.from({ length: 12 }, () => [])
	const weekly = Array.from({ length: 7 }, () => [])
	const next = [[], [], []]
	const dates = []
	for (const [i, value] of days.entries()) {
		if (value === null) continue
		dates.push(i)
		const date = new Date(Date.UTC(year, 0, i + 1))
		monthly[date.getUTCMonth()].push(value)
		weekly[(date.getUTCDay() + 6) % 7].push(value)
		if (i > 0 && days[i - 1] !== null)
			next[Math.sign(days[i - 1]) + 1].push(value)
	}
	const values = rated(days)
	const counts = distribution(values)
	// Stretches: unbroken runs of rated days. The biggest two get a screen each.
	const stretches = runs(days, () => true)
		.sort(byLength)
		.filter(run => length(run) > 1)
		.slice(0, 2)
	// Brightest streak: the longest unbroken run of +1/+2 days; ties go to the
	// happier run, then to the earlier one.
	const score = ([start, end]) => sum(days.slice(start, end + 1))
	const bright =
		runs(days, value => value > 0)
			.filter(run => length(run) > 1)
			.sort(
				(a, b) => length(b) - length(a) || score(b) - score(a) || a[0] - b[0]
			)[0] ?? null
	const keys = values.length > 1 ? ['lights', 'cal'] : ['cal']
	if (values.length > 1) {
		stretches.forEach((_, i) => keys.push('stretch' + i))
		if (bright) keys.push('bright')
		keys.push('mix')
		next.forEach((following, i) => {
			if (following.length) keys.push('after' + i)
		})
		if (weekly.every(v => v.length >= 8)) {
			const week = weekdays(weekly)
			keys.push('weekBest')
			// When every weekday averages the same, one "Perfect Consistency!" screen says it all.
			if (week.best.length < 7) {
				if (counts[2]) keys.push('weekUsual')
				keys.push('weekWorst')
			}
		}
		if (monthly.filter(v => v.length).length > 1) keys.push('month')
		if (history.length) keys.push('year')
	}
	const rune =
		values.length >= RUNE_MIN_DAYS ? readRune(year, days, next[0]) : null
	if (rune) keys.push('rune')
	if (mate && values.length) keys.push('mate')
	if (values.length > 1) keys.push('outro')
	return {
		year,
		days,
		values,
		dates,
		counts,
		monthly,
		weekly,
		next,
		stretches,
		bright,
		keys,
		history,
		rune,
		mate
	}
}

/** A month needs this many rated days before it can be crowned brightest/best. */
export const BEST_MONTH_MIN_DAYS = 15

export function brightestMonth(monthly) {
	let month = -1
	let average = Number.NEGATIVE_INFINITY
	for (const [i, values] of monthly.entries()) {
		if (values.length < BEST_MONTH_MIN_DAYS) continue
		const avg = sum(values) / values.length
		if (avg > average) {
			average = avg
			month = i
		}
	}
	return month === -1 ? null : { month, average }
}

/** A year needs this many rated days before it gets a rune. */
export const RUNE_MIN_DAYS = 14

/**
 * The year's score and rune. The score blends four parts, each 0–100:
 * mood (the average, −2 → 0 and +2 → 100), kept up (rated days out of the
 * polls since the first rating), steady (how little the rating moves from one
 * day to the next) and bounce-back (days after a tough one that were 0 or
 * better). Three rare runes go first; otherwise mood and swings pick one of six.
 */
export function readRune(year, days, afterTough) {
	const values = rated(days)
	const n = values.length
	const first = days.findIndex(v => v !== null)
	let polls = 0
	for (let i = first; i < days.length; i++)
		if (
			!NO_POLL_DAYS.has(
				new Date(Date.UTC(year, 0, i + 1)).toISOString().slice(0, 10)
			)
		)
			polls++
	const changes = []
	for (let i = 1; i < days.length; i++)
		if (days[i] !== null && days[i - 1] !== null)
			changes.push(Math.abs(days[i] - days[i - 1]))
	const mean = xs => (xs.length ? sum(xs) / xs.length : 0)
	const average = mean(values),
		swing = mean(changes),
		kept = Math.min(1, n / Math.max(1, polls)),
		bounce = afterTough.length
			? afterTough.filter(v => v >= 0).length / afterTough.length
			: 1,
		zeros = values.filter(v => v === 0).length / n,
		half = Math.floor(n / 2),
		rise = mean(values.slice(half)) - mean(values.slice(0, half))
	const parts = {
		mood: Math.round(((average + 2) / 4) * 100),
		kept: Math.round(kept * 100),
		steady: Math.round(Math.max(0, 1 - swing / 2) * 100),
		bounce: Math.round(bounce * 100)
	}
	const score = Math.round(
		0.45 * parts.mood +
			0.25 * parts.kept +
			0.15 * parts.steady +
			0.15 * parts.bounce
	)
	let key
	if (n >= 40 && rise >= 0.6) key = 'sun'
	else if (n >= 30 && zeros >= 0.6) key = 'keel'
	else if (n >= 150 && kept >= 0.88) key = 'chron'
	else {
		const swings = swing >= 0.75
		if (average >= 0.6) key = swings ? 'aurora' : 'hearth'
		else if (average >= 0) key = swings ? 'wind' : 'fjord'
		else key = swings ? 'storm' : 'winter'
	}
	return { key, score, parts }
}
