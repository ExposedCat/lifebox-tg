export const sum = values => values.reduce((total, value) => total + value, 0)
export const rated = days => days.filter(value => value !== null)
export const distribution = values => {
	const counts = [0, 0, 0, 0, 0]
	for (const value of values) counts[value + 2]++
	return counts
}

const length = ([start, end]) => end - start + 1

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

export function buildRecap({ year, days, prior }) {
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
	const keys = ['cal']
	if (values.length > 1) {
		stretches.forEach((_, i) => keys.push('stretch' + i))
		if (bright) keys.push('bright')
		keys.push('mix')
		next.forEach((following, i) => {
			if (following.length) keys.push('after' + i)
		})
		if (weekly.every(v => v.length >= 8) && counts[3] + counts[4] > 0)
			keys.push('week')
		if (monthly.filter(v => v.length).length > 1) keys.push('month')
		if (prior) keys.push('year')
	}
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
		prior
	}
}
