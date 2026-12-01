import { expect, test } from 'bun:test'
import { buildRecap } from './metrics.js'

const recap = days => buildRecap({ year: 2024, days, prior: null })

test('stretches respect gaps, next-day screens require pairs and sparse years stay short', () => {
	expect(recap([null, 0]).keys).toEqual(['cal'])
	expect(recap([1, null, -1]).keys).toEqual(['cal', 'mix'])
	const result = recap([1, 2, null, -1, 0])
	expect(result.keys).toEqual([
		'cal',
		'stretch0',
		'stretch1',
		'bright',
		'mix',
		'after0',
		'after2'
	])
	expect(result.stretches).toEqual([
		[0, 1],
		[3, 4]
	])
	expect(result.next).toEqual([[0], [], [2]])
})

test('the second stretch is the next biggest run, not only a tie', () => {
	const result = recap([0, 0, 0, 0, null, 1, 1, null, 2, 2, 2])
	expect(result.stretches).toEqual([
		[0, 3],
		[8, 10]
	])
	expect(recap([0, 0, 0, null, 1]).keys.includes('stretch1')).toBe(false)
})

test('brightest streak counts only consecutive +1/+2 days', () => {
	// The 0 breaks the positive run even though every day is rated.
	const result = recap([1, 1, 0, 2, 1, 2, -1, 2, 2, 2])
	expect(result.stretches).toEqual([[0, 9]])
	// Equal lengths: the happier run wins.
	expect(result.bright).toEqual([7, 9])
	expect(recap([1, 0, 1, 0]).bright).toBe(null)
	expect(recap([1, 0, 1, 0]).keys.includes('bright')).toBe(false)
})

test('weekday screen needs eight ratings per weekday and some positives', () => {
	expect(recap(Array(365).fill(-1)).keys.includes('week')).toBe(false)
	expect(recap(Array(365).fill(1)).keys.includes('week')).toBe(true)
})
