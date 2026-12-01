import { APP_ENV } from '../../config.ts'
import { ValueState } from '../../types/index.ts'

export function getValueState(value: number, average: number) {
	if (value === average) return ValueState.Normal
	const lower = average * (APP_ENV.VALUE_SMALL_PERCENT / 100)
	const upper = average * (APP_ENV.VALUE_HIGH_PERCENT / 100)
	if (value <= Math.min(lower, upper)) {
		return ValueState.Low
	}
	if (value >= Math.max(lower, upper)) {
		return ValueState.High
	}
	return ValueState.Normal
}
