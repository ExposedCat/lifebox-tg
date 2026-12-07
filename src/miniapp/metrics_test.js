import { expect, test } from 'bun:test'
import { brightestMonth, buildRecap, weekdays } from './metrics.js'

const recap = days => buildRecap({ year: 2024, days })

test('stretches respect gaps, next-day screens require pairs and sparse years stay short', () => {
	expect(recap([null, 0]).keys).toEqual(['cal'])
	expect(recap([1, null, -1]).keys).toEqual(['lights', 'cal', 'mix', 'outro'])
	const result = recap([1, 2, null, -1, 0])
	expect(result.keys).toEqual([
		'lights',
		'cal',
		'stretch0',
		'stretch1',
		'bright',
		'mix',
		'after0',
		'after2',
		'outro'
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

test('weekday screens need eight ratings per weekday and collapse when even', () => {
	const weekKeys = days => recap(days).keys.filter(k => k.startsWith('week'))
	expect(weekKeys(Array(50).fill(1))).toEqual([])
	expect(weekKeys(Array(365).fill(-1))).toEqual(['weekBest'])
	// 2024-01-01 is a Monday: Mondays +2, Sundays −1, everything else 0.
	const days = Array.from({ length: 366 }, (_, i) =>
		i % 7 === 0 ? 2 : i % 7 === 6 ? -1 : 0
	)
	expect(weekKeys(days)).toEqual(['weekBest', 'weekUsual', 'weekWorst'])
	const week = weekdays(recap(days).weekly)
	expect(week.best).toEqual([0])
	expect(week.worst).toEqual([6])
	expect(week.usualest).toEqual([1, 2, 3, 4, 5])
})

test('short years get no rune; the outro closes multi-day recaps after rune', () => {
	expect(recap(Array(13).fill(1)).rune).toBeNull()
	const result = recap(Array(20).fill(1))
	expect(result.keys.slice(-2)).toEqual(['rune', 'outro'])
})

test('the score blends mood, kept up, steady and bounce-back', () => {
	const { score, parts } = recap(Array(20).fill(2)).rune
	expect(parts).toEqual({ mood: 100, kept: 100, steady: 100, bounce: 100 })
	expect(score).toBe(100)
	// Every other day rated: half the polls kept, and no neighbours to compare.
	const sparse = recap(Array.from({ length: 40 }, (_, i) => (i % 2 ? null : 0)))
	expect(sparse.rune.parts.kept).toBe(50)
	expect(sparse.rune.parts.mood).toBe(50)
})

test('rare runes win over the mood and swings grid', () => {
	const rune = days => recap(days).rune.key
	expect(rune(Array(20).fill(1))).toBe('hearth')
	expect(rune(Array.from({ length: 20 }, (_, i) => (i % 2 ? 2 : 0)))).toBe(
		'aurora'
	)
	expect(
		rune(
			Array(20)
				.fill(0)
				.map((_, i) => (i % 4 ? 0 : 1))
		)
	).toBe('fjord')
	expect(rune(Array.from({ length: 20 }, (_, i) => (i % 2 ? -1 : 1)))).toBe(
		'wind'
	)
	expect(rune(Array(20).fill(-1))).toBe('winter')
	expect(rune(Array.from({ length: 20 }, (_, i) => (i % 2 ? -2 : 0)))).toBe(
		'storm'
	)
	expect(rune([...Array(20).fill(-1), ...Array(20).fill(1)])).toBe('sun')
	expect(rune(Array(30).fill(0))).toBe('keel')
	expect(rune(Array(150).fill(1))).toBe('chron')
})

test('a Mood Mate follows the type and precedes the outro', () => {
	const mate = { name: 'Mate', shared: 3 }
	expect(
		buildRecap({ year: 2024, days: Array(20).fill(1), mate }).keys.slice(-3)
	).toEqual(['rune', 'mate', 'outro'])
	expect(buildRecap({ year: 2024, days: [1, 0], mate }).keys.slice(-2)).toEqual(
		['mate', 'outro']
	)
	expect(
		buildRecap({ year: 2024, days: Array(20).fill(1) }).keys.slice(-2)
	).toEqual(['rune', 'outro'])
})

test('brightest month only considers months with at least 15 rated days', () => {
	const monthly = Array.from({ length: 12 }, () => [])
	monthly[0] = Array(15).fill(0)
	monthly[9] = Array(20).fill(1)
	monthly[11] = Array(14).fill(2)
	expect(brightestMonth(monthly)).toEqual({ month: 9, average: 1 })
	monthly[11].push(2)
	expect(brightestMonth(monthly)).toEqual({ month: 11, average: 2 })
	expect(
		brightestMonth(Array.from({ length: 12 }, () => Array(14).fill(2)))
	).toBeNull()
})
