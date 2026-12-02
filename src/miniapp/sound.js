/**
 * "Polar night": a synthesised ambience and the recap's sound effects. Nothing
 * is downloaded; every sound is built from oscillators and noise.
 *
 * `engine(ctx)` works on any AudioContext (an OfflineAudioContext renders a
 * preview); `sound` wraps a live one behind the on/off switch.
 */

// A minor pentatonic from A3 upwards.
const SCALE = [0, 3, 5, 7, 10]
const pitch = k =>
	220 * 2 ** ((Math.floor(k / 5) * 12 + SCALE[((k % 5) + 5) % 5]) / 12)
/** −2 → A3, −1 → D4, 0 → G4, +1 → C5, +2 → E5. */
export const ratingPitch = value => pitch(2 * value + 4)
/** An average from −2 to +2 lands on one of eleven notes, A3 to A5. */
export const averagePitch = average =>
	pitch(Math.round((Math.max(-2, Math.min(2, average)) + 2) * 2.5))

function noise(ctx, seconds) {
	const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate)
	const data = buffer.getChannelData(0)
	for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
	return buffer
}
function hall(ctx, seconds = 3.4) {
	const length = ctx.sampleRate * seconds,
		buffer = ctx.createBuffer(2, length, ctx.sampleRate)
	for (let c = 0; c < 2; c++) {
		const data = buffer.getChannelData(c)
		for (let i = 0; i < length; i++)
			data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3.4
	}
	return buffer
}

export function engine(ctx) {
	const master = ctx.createGain(),
		limiter = ctx.createDynamicsCompressor()
	master.gain.value = 0
	limiter.threshold.value = -12
	limiter.knee.value = 8
	limiter.ratio.value = 4
	master.connect(limiter).connect(ctx.destination)
	const reverb = ctx.createConvolver(),
		wet = ctx.createGain()
	reverb.buffer = hall(ctx)
	wet.gain.value = 0.75
	reverb.connect(wet).connect(master)
	const air = noise(ctx, 3)

	/** Sends a voice to the mix, part of it through the hall. */
	function out(node, send) {
		node.connect(master)
		if (!send) return
		const g = ctx.createGain()
		g.gain.value = send
		node.connect(g).connect(reverb)
	}
	function lfo(rate, depth, param, at) {
		const o = ctx.createOscillator(),
			g = ctx.createGain()
		o.frequency.value = rate
		g.gain.value = depth
		o.connect(g).connect(param)
		o.start(at)
		return o
	}
	function envelope(param, at, peak, attack, decay) {
		param.setValueAtTime(0, at)
		param.linearRampToValueAtTime(peak, at + attack)
		param.exponentialRampToValueAtTime(1e-4, at + attack + decay)
	}

	let pad = null
	/** The constant bed: a soft A-minor drone that breathes, and faint wind. */
	function startDrone(at) {
		const filter = ctx.createBiquadFilter(),
			body = ctx.createGain(),
			nodes = []
		filter.type = 'lowpass'
		filter.frequency.value = 560
		filter.Q.value = 0.6
		body.gain.value = 0.055
		filter.connect(body)
		out(body, 0.6)
		const voice = (type, frequency, detune, level) => {
			const o = ctx.createOscillator(),
				g = ctx.createGain()
			o.type = type
			o.frequency.value = frequency
			o.detune.value = detune
			g.gain.value = level
			o.connect(g).connect(filter)
			o.start(at)
			nodes.push(o)
			return [o, g]
		}
		// Pitched high enough for phone speakers, which drop everything under ~200 Hz.
		voice('sawtooth', 110, -7, 0.32)
		voice('sawtooth', 110, 7, 0.32)
		voice('triangle', 164.81, 0, 0.5)
		voice('sine', 220, 3, 0.4)
		const [third, thirdLevel] = voice('sine', 261.63, 0, 0.12)
		nodes.push(
			lfo(0.071, 0.016, body.gain, at),
			lfo(0.043, 170, filter.frequency, at)
		)
		const wind = ctx.createBufferSource(),
			band = ctx.createBiquadFilter(),
			gust = ctx.createGain()
		wind.buffer = air
		wind.loop = true
		band.type = 'bandpass'
		band.frequency.value = 700
		band.Q.value = 0.8
		gust.gain.value = 0.022
		wind.connect(band).connect(gust)
		out(gust, 0.5)
		wind.start(at)
		nodes.push(
			wind,
			lfo(0.031, 320, band.frequency, at),
			lfo(0.053, 0.012, gust.gain, at)
		)
		pad = { filter, third, thirdLevel, nodes }
	}

	function bell(
		at,
		frequency,
		{ gain = 0.05, decay = 1.6, pan = 0, send = 0.45 } = {}
	) {
		const panner = ctx.createStereoPanner()
		panner.pan.value = pan
		out(panner, send)
		for (const [ratio, level, length] of [
			[1, 1, 1],
			[2, 0.28, 0.45],
			[2.76, 0.12, 0.22]
		]) {
			const o = ctx.createOscillator(),
				g = ctx.createGain()
			o.frequency.value = frequency * ratio
			envelope(g.gain, at, gain * level, 0.006, decay * length)
			o.connect(g).connect(panner)
			o.start(at)
			o.stop(at + 0.006 + decay * length + 0.05)
		}
	}
	function blip(at, frequency, gain, length, type = 'triangle', send = 0.1) {
		const o = ctx.createOscillator(),
			g = ctx.createGain()
		o.type = type
		o.frequency.setValueAtTime(frequency, at)
		o.frequency.exponentialRampToValueAtTime(frequency * 0.6, at + length)
		envelope(g.gain, at, gain, 0.003, length)
		o.connect(g)
		out(g, send)
		o.start(at)
		o.stop(at + length + 0.05)
	}

	return {
		fade(at, to, seconds) {
			master.gain.cancelScheduledValues(at)
			master.gain.setValueAtTime(master.gain.value, at)
			master.gain.linearRampToValueAtTime(to, at + seconds)
		},
		startDrone,
		/** −1 (tough) … +1 (bright): a darker, minor bed or an open, major one. */
		mood(at, m) {
			if (!pad) return
			pad.filter.frequency.setTargetAtTime(560 + 280 * m, at, 1.2)
			pad.third.frequency.setTargetAtTime(m >= 0 ? 277.18 : 261.63, at, 0.5)
			pad.thirdLevel.gain.setTargetAtTime(Math.abs(m) > 0.15 ? 0.3 : 0.1, at, 1)
		},
		/** A distant glass chime or two, high in the hall. */
		chime(at) {
			const count = 1 + Math.floor(Math.random() * 3)
			let t = at
			for (let i = 0; i < count; i++) {
				bell(t, pitch(8 + Math.floor(Math.random() * 7)), {
					gain: 0.02,
					decay: 4,
					pan: Math.random() * 1.2 - 0.6,
					send: 0.9
				})
				t += 0.3 + Math.random() * 0.6
			}
		},
		/** Air moving in the direction of the swipe. */
		whoosh(at, direction = 1) {
			const src = ctx.createBufferSource(),
				band = ctx.createBiquadFilter(),
				g = ctx.createGain(),
				panner = ctx.createStereoPanner()
			src.buffer = air
			band.type = 'bandpass'
			band.Q.value = 1.3
			band.frequency.setValueAtTime(320, at)
			band.frequency.exponentialRampToValueAtTime(2200, at + 0.32)
			envelope(g.gain, at, 0.11, 0.12, 0.34)
			panner.pan.setValueAtTime(-0.7 * direction, at)
			panner.pan.linearRampToValueAtTime(0.7 * direction, at + 0.45)
			src.connect(band).connect(g).connect(panner)
			out(panner, 0.3)
			src.start(at, Math.random() * 2)
			src.stop(at + 0.55)
		},
		/** A counting click, rising with progress from 0 to 1. */
		tick(at, progress) {
			blip(at, 900 + 900 * progress, 0.022, 0.03)
		},
		/** The count lands. */
		land(at) {
			bell(at, pitch(10), { gain: 0.05, decay: 2.4 })
			bell(at + 0.04, pitch(15), { gain: 0.018, decay: 1.6 })
		},
		click(at) {
			blip(at, 1250, 0.035, 0.025, 'sine', 0)
		},
		/** One rated day; an unrated or upcoming day gives a dull knock. */
		tap(at, value) {
			if (value === null) blip(at, 300, 0.05, 0.06, 'sine', 0.2)
			else bell(at, ratingPitch(value), { gain: 0.055, decay: 1.3 })
		},
		note(at, frequency, pan = 0) {
			bell(at, frequency, { gain: 0.04, decay: 1.1, pan, send: 0.35 })
		},
		/** A rising sparkle for the brightest moments. */
		shimmer(at) {
			;[5, 7, 9, 10, 12, 14, 15].forEach((k, i) =>
				bell(at + i * 0.055, pitch(k), {
					gain: 0.03,
					decay: 2.2,
					pan: -0.6 + i * 0.2,
					send: 0.7
				})
			)
		},
		/** The closing chord: major after a bright year, minor otherwise. */
		resolve(at, m) {
			;[0, m >= 0 ? 4 : 3, 7, 12].forEach((s, i) =>
				bell(at + i * 0.045, 220 * 2 ** (s / 12), {
					gain: 0.035,
					decay: 3.6,
					pan: -0.3 + i * 0.2,
					send: 0.7
				})
			)
			bell(at, 110, { gain: 0.03, decay: 3.6 })
		}
	}
}

const KEY = 'wrapped-sound'
let ctx = null,
	voices = null,
	on = false,
	chimeTimer = 0,
	lastMood = 0
try {
	on = localStorage.getItem(KEY) === 'on'
} catch {
	// Storage or haptics unavailable: carry on without.
}

function scheduleChime() {
	clearTimeout(chimeTimer)
	chimeTimer = setTimeout(
		() => {
			sound.play('chime')
			scheduleChime()
		},
		9000 + Math.random() * 13000
	)
}
function start() {
	if (!ctx) {
		const Context = window.AudioContext || window.webkitAudioContext
		if (!Context) return
		ctx = new Context()
		voices = engine(ctx)
		voices.startDrone(ctx.currentTime)
		voices.mood(ctx.currentTime, lastMood)
	}
	ctx.resume?.()
	voices.fade(ctx.currentTime, 1, 2.5)
	scheduleChime()
}
function stop() {
	clearTimeout(chimeTimer)
	if (!ctx) return
	voices.fade(ctx.currentTime, 0, 0.6)
	setTimeout(() => on || ctx.suspend(), 700)
}

export const sound = {
	get on() {
		return on
	},
	set(value) {
		on = value
		try {
			localStorage.setItem(KEY, on ? 'on' : 'off')
		} catch {
			// Storage or haptics unavailable: carry on without.
		}
		if (on) start()
		else stop()
	},
	/** Browsers only start audio from a gesture, so a remembered "on" waits for the first tap. */
	resumeOnGesture() {
		if (!on) return
		const wake = () => {
			removeEventListener('pointerdown', wake, true)
			removeEventListener('keydown', wake, true)
			if (on) start()
		}
		addEventListener('pointerdown', wake, true)
		addEventListener('keydown', wake, true)
	},
	mood(m) {
		lastMood = m
		if (ctx) voices.mood(ctx.currentTime, m)
	},
	/** Plays a named effect `delay` seconds from now, if sound is on and running. */
	play(name, delay = 0, ...args) {
		if (on && ctx?.state === 'running')
			voices[name](ctx.currentTime + delay, ...args)
	}
}

document.addEventListener('visibilitychange', () => {
	if (!ctx || !on) return
	if (document.hidden) {
		clearTimeout(chimeTimer)
		ctx.suspend()
	} else start()
})
