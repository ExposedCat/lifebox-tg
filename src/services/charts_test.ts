import { expect, test } from 'bun:test'
import { createCanvas, loadImage } from '@napi-rs/canvas'

import { generateBoardsChart, generateChart } from './charts.ts'

test('renders history and a board with a centered heading over each column', async () => {
	const points = [0, 1, -2].map((value, i) => ({
		value,
		date: new Date(2025, 1, i + 1)
	}))
	const history = await loadImage(
		await generateChart([{ userId: 1, label: 'Анна', points }], points)
	)
	expect([history.width, history.height]).toEqual([2560, 1344])
	const hctx = createCanvas(history.width, history.height).getContext('2d')
	hctx.drawImage(history, 0, 0)
	const corner = hctx.getImageData(4, 4, 1, 1).data
	expect(corner[0]).toBeLessThan(40)
	expect(corner[1]).toBeLessThan(40)
	expect(corner[2]).toBeLessThan(45)

	const compared = await loadImage(
		await generateChart(
			Array.from({ length: 6 }, (_, idx) => ({
				userId: idx + 1,
				label: `LongUserName${idx + 1}`,
				points: points.slice(0, idx === 5 ? 1 : points.length)
			})),
			points
		)
	)
	expect([compared.width, compared.height]).toEqual([2560, 1344])

	const titles = ['Happiest', 'Saddest', 'Idiots']
	const board3 = await loadImage(
		await generateBoardsChart(
			titles.map(title => ({
				title,
				entries: [{ name: 'Анна', average: 1 }]
			}))
		)
	)
	expect(board3.width).toBe(2560)
	const ctx3 = createCanvas(board3.width, board3.height).getContext('2d')
	ctx3.drawImage(board3, 0, 0)
	const bCorner = ctx3.getImageData(4, 4, 1, 1).data
	expect(bCorner[0]).toBeLessThan(40)
	expect(bCorner[1]).toBeLessThan(40)
	expect(bCorner[2]).toBeLessThan(45)

	const board2 = await loadImage(
		await generateBoardsChart([
			{ title: 'Happiest', entries: [{ name: 'Анна', average: 1.18 }] },
			{ title: 'Saddest', entries: [{ name: 'Dies', average: -0.84 }] },
			{ title: 'Idiots', entries: [] }
		])
	)
	expect(board2.width).toBe(1824)
})
