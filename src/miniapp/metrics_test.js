import { expect, test } from 'bun:test'
import { buildRecap } from './metrics.js'

const recap = days => buildRecap({ year: 2024, days, prior: null })
test('runs respect gaps, next-day screens require pairs and sparse years stay short', () => {
	expect(recap([null, 0]).keys).toEqual(['cal'])
	expect(recap([1, null, -1]).keys).toEqual(['cal', 'mix'])
	expect(recap([1, 2, null, -1, 0]).keys).toEqual([
		'cal',
		'streak0',
		'streakList',
		'mix',
		'after0',
		'after2'
	])
	expect(recap([1, 2, null, -1, 0]).next).toEqual([[0], [], [2]])
})
test('long ties show two details and only then a list', () => {
	for (const length of [2, 3]) {
		const result = recap(
			Array.from({ length }, () => [1, 2, 1, 1, 2, null]).flat()
		)
		expect(result.keys.includes('streak1')).toBe(true)
		expect(result.keys.includes('streakList')).toBe(length > 2)
	}
})
test('last fortnight in leap year qualifies with 10 check-ins', () => {
	const days = Array(366).fill(null)
	days.fill(1, -14)
	expect(recap(days).best).toEqual(
		[
			[352, 365],
			[351, 364],
			[350, 363],
			[349, 362],
			[348, 361]
		].reverse()
	)
	expect(recap(Array(365).fill(-1)).keys.includes('week')).toBe(false)
})
