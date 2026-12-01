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
	expect([history.width, history.height]).toEqual([720, 360])

	const titles = ['Happiest', 'Saddest', 'Idiots']
	const board = await loadImage(
		await generateBoardsChart(
			titles.map(title => ({
				title,
				entries: [{ name: 'Анна', average: 1 }]
			}))
		)
	)
	expect([board.width, board.height]).toEqual([1200, 240])
	const ctx = createCanvas(board.width, board.height).getContext('2d')
	ctx.drawImage(board, 0, 0)
	// Mismatched Chart.js/plugin element classes shift each label half a column.
	for (const center of [218, 600, 982]) {
		const pixels = ctx.getImageData(center - 36, 0, 72, 110).data
		let textPixels = 0
		for (let i = 0; i < pixels.length; i += 4) {
			if (pixels[i] < 160 && pixels[i + 3] === 255) textPixels++
		}
		expect(textPixels).toBeGreaterThan(50)
	}
})
