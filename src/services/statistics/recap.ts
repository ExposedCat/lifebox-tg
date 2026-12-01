import { pollCalendar, yearStart } from '../../helpers/calendar.ts'
import { mean } from '../../helpers/math.ts'
import type { Database } from '../../types/index.ts'
import {
	getAverageRateInRange,
	getRatesInRange,
	groupRatesByMonth
} from '../database/statistics.ts'

export const WRAPPED_YEAR = 2025

export function getLongestRateStreak(dataPoints: { date: Date }[]) {
	if (dataPoints.length === 0) return 0

	let maxLength = 1
	let currentLength = 1
	let previousDay = pollCalendar(dataPoints[0].date).startOf('day')
	for (const point of dataPoints.slice(1)) {
		const day = pollCalendar(point.date).startOf('day')
		if (day.equals(previousDay)) continue
		currentLength = day.equals(previousDay.plus({ days: 1 }))
			? currentLength + 1
			: 1
		maxLength = Math.max(maxLength, currentLength)
		previousDay = day
	}
	return maxLength
}

export function getLongestValueStreaks(dataPoints: { value: number }[]) {
	const longest = { positiveStreak: 0, neutralStreak: 0, negativeStreak: 0 }
	let current = 0
	let previousSign = 0
	for (const { value } of dataPoints) {
		const sign = Math.sign(value)
		current = current > 0 && sign === previousSign ? current + 1 : 1
		previousSign = sign
		const key =
			sign > 0
				? 'positiveStreak'
				: sign < 0
					? 'negativeStreak'
					: 'neutralStreak'
		longest[key] = Math.max(longest[key], current)
	}
	return longest
}

function getMonth(
	parameter: 'worst' | 'happiest',
	months: { date: Date; average: number }[]
) {
	const best = months.reduce((best, month) =>
		(
			parameter === 'worst'
				? month.average <= best.average
				: month.average >= best.average
		)
			? month
			: best
	)
	return { index: pollCalendar(best.date).month - 1, value: best.average }
}

export async function hasWrappedVotes(database: Database, userId: number) {
	const row = await database
		.selectFrom('day_rates')
		.select('user_id')
		.where('user_id', '=', userId)
		.where('value', 'is not', null)
		.where('date', '>=', yearStart(WRAPPED_YEAR).getTime())
		.where('date', '<', yearStart(WRAPPED_YEAR + 1).getTime())
		.limit(1)
		.executeTakeFirst()
	return Boolean(row)
}

export async function getUserRecap(
	database: Database,
	userId: number,
	year: number
) {
	const since = yearStart(year)
	const to = yearStart(year + 1)
	const rates = await getRatesInRange(database, userId, since, to)
	if (rates.length === 0) return null
	const [commonAverage, userAveragePrev] = await Promise.all([
		getAverageRateInRange(database, null, since, to),
		getAverageRateInRange(database, userId, yearStart(year - 1), since)
	])
	const rawMonths = groupRatesByMonth(rates)
	const rawDays = rates.map(({ date, value }) => ({ date, value }))
	const userAverage = mean(rates.map(rate => rate.value))

	return {
		days: rates.length,
		average: userAverage,
		commonAverage,
		happierBy: (userAverage - commonAverage) * 100,
		averagePrev: userAveragePrev,
		happierPrevBy: (userAverage - userAveragePrev) * 100,
		rawMonths,
		rawDays,
		rateStreak: getLongestRateStreak(rawDays),
		...getLongestValueStreaks(rawDays),
		worstMonth: getMonth('worst', rawMonths),
		happiestMonth: getMonth('happiest', rawMonths)
	}
}
