export const sum = values => values.reduce((total, value) => total + value, 0)
export const rated = days => days.filter(value => value !== null)
export const distribution = values => {
	const counts = [0, 0, 0, 0, 0]
	for (const value of values) counts[value + 2]++
	return counts
}

export function buildRecap({ year, days, prior }) {
	const monthly = Array.from({ length: 12 }, () => [])
	const weekly = Array.from({ length: 7 }, () => [])
	const next = [[], [], []]
	const runs = []
	const dates = []
	const windows = []
	let windowCount = 0,
		windowSum = 0,
		bestScore = -Infinity
	for (const [i, value] of days.entries()) {
		if (value !== null) {
			dates.push(i)
			const date = new Date(Date.UTC(year, 0, i + 1))
			monthly[date.getUTCMonth()].push(value)
			weekly[(date.getUTCDay() + 6) % 7].push(value)
			if (i > 0 && days[i - 1] !== null)
				next[Math.sign(days[i - 1]) + 1].push(value)
			const last = runs.at(-1)
			if (last && last[1] === i - 1) last[1] = i
			else runs.push([i, i])
			windowCount++
			windowSum += value
		}
		if (i >= 14 && days[i - 14] !== null) {
			windowCount--
			windowSum -= days[i - 14]
		}
		if (i < 13 || windowCount < 10) continue
		const score = windowSum / windowCount
		if (score < bestScore) continue
		if (score > bestScore) {
			windows.length = 0
			bestScore = score
		}
		windows.push([i - 13, i])
	}
	const values = rated(days)
	const counts = distribution(values)
	const longest = Math.max(0, ...runs.map(([start, end]) => end - start + 1))
	const streaks = runs.filter(([start, end]) => end - start + 1 === longest)
	const keys = ['cal']
	if (values.length > 1) {
		for (const [prefix, ranges] of [
			['streak', streaks],
			['bright', windows]
		]) {
			if (longest < 2 || !ranges.length) continue
			keys.push(prefix + '0')
			const detailCount = longest >= 5 ? 2 : 1
			if (detailCount === 2 && ranges.length >= 2) keys.push(prefix + '1')
			if (ranges.length > detailCount) keys.push(prefix + 'List')
		}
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
		longest,
		streaks,
		best: windows,
		keys,
		prior
	}
}
