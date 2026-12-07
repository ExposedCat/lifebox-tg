import { Composer, GrammyError, InputFile } from 'grammy'
import type {
	InputRichBlock,
	InputRichMessage,
	RichMessageButton
} from 'grammy/types'

import { APP_ENV } from '../config.ts'
import {
	type BoardChartColumn,
	generateBoardsChart
} from '../services/charts.ts'
import type {
	BoardUser,
	LifeQualityBoards
} from '../services/database/user.graph.ts'
import { getLifeQualityBoards } from '../services/index.ts'
import type { CustomContext } from '../types/index.ts'

export type BoardScope = 'chat' | 'global'

const toChartEntries = (users: BoardUser[]) =>
	users.map(user => ({
		name: (user.name || APP_ENV.UNNAMED).replace(/\s+/g, ' ').trim(),
		average: user.average
	}))

function isEmptyBoards(boards: LifeQualityBoards) {
	return (
		boards.happiest.length === 0 &&
		boards.saddest.length === 0 &&
		boards.idiots.length === 0
	)
}

function scopeButton(
	label: string,
	scope: BoardScope,
	active: BoardScope
): RichMessageButton {
	if (scope === active) {
		return {
			text: label,
			style: 'primary',
			callback_data: 'board:active'
		}
	}
	return {
		text: label,
		callback_data: `board:${scope}`
	}
}

export async function buildBoardMessage(
	ctx: CustomContext,
	scope: BoardScope,
	groupId: number | null,
	renderChart = generateBoardsChart
): Promise<InputRichMessage> {
	const boards = await getLifeQualityBoards(
		ctx.db,
		scope === 'chat' ? groupId : null
	)
	const blocks: InputRichBlock[] = []

	if (isEmptyBoards(boards)) {
		blocks.push({
			type: 'paragraph',
			text: ctx.i18n.t(
				scope === 'chat' ? 'error.usersNotFound' : 'board.emptyGlobal'
			)
		})
	} else {
		const columns: BoardChartColumn[] = [
			{ title: 'Happiest', entries: toChartEntries(boards.happiest) },
			{ title: 'Saddest', entries: toChartEntries(boards.saddest) }
		]
		if (boards.idiots.length > 0) {
			columns.push({ title: 'Idiots', entries: toChartEntries(boards.idiots) })
		}
		const chart = await renderChart(columns)
		blocks.push({
			type: 'photo',
			photo: {
				type: 'photo',
				media: new InputFile(chart, 'boards.jpg')
			}
		})
	}

	if (groupId !== null) {
		blocks.push({
			type: 'buttons',
			buttons: [
				scopeButton(ctx.i18n.t('board.chat'), 'chat', scope),
				scopeButton(ctx.i18n.t('board.global'), 'global', scope)
			]
		})
	}

	return {
		blocks,
		skip_entity_detection: true
	}
}

export function createBoardsController(renderChart = generateBoardsChart) {
	const controller = new Composer<CustomContext>()

	controller.command('board', async ctx => {
		const isGroup = ctx.chat.type === 'group' || ctx.chat.type === 'supergroup'
		const scope: BoardScope = isGroup ? 'chat' : 'global'
		const message = await buildBoardMessage(
			ctx,
			scope,
			isGroup ? ctx.chat.id : null,
			renderChart
		)
		await ctx.replyWithRichMessage(message)
	})

	controller.callbackQuery(/^board:(chat|global|active)$/, async ctx => {
		const action = ctx.match[1]
		if (action === 'active') {
			await ctx.answerCallbackQuery()
			return
		}

		const chat = ctx.chat
		const message = ctx.callbackQuery.message
		if (
			!chat ||
			!message ||
			message.date === 0 ||
			(chat.type !== 'group' && chat.type !== 'supergroup')
		) {
			await ctx.answerCallbackQuery()
			return
		}

		const scope: BoardScope = action === 'chat' ? 'chat' : 'global'
		try {
			const richMessage = await buildBoardMessage(
				ctx,
				scope,
				chat.id,
				renderChart
			)
			await ctx.editMessageText(richMessage)
		} catch (error) {
			if (
				!(
					error instanceof GrammyError &&
					error.description.includes('message is not modified')
				)
			) {
				console.error('Bot | Failed to update board:', error)
			}
		}
		await ctx.answerCallbackQuery()
	})

	return controller
}

const controller = createBoardsController()

export { controller }
