/**
 * "Winter night": a quiet, festive music-box loop and the recap's bell-like
 * effects. Nothing is downloaded; every sound is built from sine partials.
 *
 * `engine(ctx)` works on any AudioContext (an OfflineAudioContext renders a
 * preview); `sound` wraps a live one behind the on/off switch.
 */

// D major pentatonic (A B D E F#) from A3 upwards.
const SCALE = [0, 2, 5, 7, 9]
const pitch = k =>
	220 * 2 ** ((Math.floor(k / 5) * 12 + SCALE[((k % 5) + 5) % 5]) / 12)
const midi = n => 440 * 2 ** ((n - 69) / 12)
/** −2 → A3, −1 → D4, 0 → F#4, +1 → B4, +2 → E5. */
export const ratingPitch = value => pitch(2 * value + 4)
/** An average from −2 to +2 lands on one of eleven notes, A3 to A5. */
export const averagePitch = average =>
	pitch(Math.round((Math.max(-2, Math.min(2, average)) + 2) * 2.5))

// Eight bars that loop: D, Bm, Em, A, D, G, Em, A (as MIDI chord tones).
const CHORDS = [
	[62, 66, 69],
	[59, 62, 66],
	[64, 67, 71],
	[57, 61, 64],
	[62, 66, 69],
	[55, 59, 62],
	[64, 67, 71],
	[57, 61, 64]
]
export const BAR = (4 * 60) / 66

function hall(ctx, seconds = 2.6) {
	const length = ctx.sampleRate * seconds,
		buffer = ctx.createBuffer(2, length, ctx.sampleRate)
	for (let c = 0; c < 2; c++) {
		const data = buffer.getChannelData(c)
		for (let i = 0; i < length; i++)
			data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 4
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
	wet.gain.value = 0.55
	reverb.connect(wet).connect(master)
	let mood = 0,
		previous = 81,
		chord = CHORDS[0]

	/** Sends a voice to the mix, part of it through the hall. */
	function out(node, send) {
		node.connect(master)
		if (!send) return
		const g = ctx.createGain()
		g.gain.value = send
		node.connect(g).connect(reverb)
	}
	function partials(at, frequency, list, { gain, pan = 0, send = 0.45 }) {
		// Older WebKit has no stereo panner; play those voices centred.
		const panner = ctx.createStereoPanner
			? ctx.createStereoPanner()
			: ctx.createGain()
		if (panner.pan) panner.pan.value = pan
		out(panner, send)
		for (const [ratio, level, decay] of list) {
			const o = ctx.createOscillator(),
				g = ctx.createGain()
			o.frequency.value = frequency * ratio
			g.gain.setValueAtTime(0, at)
			g.gain.linearRampToValueAtTime(gain * level, at + 0.004)
			g.gain.exponentialRampToValueAtTime(1e-4, at + 0.004 + decay)
			o.connect(g).connect(panner)
			o.start(at)
			o.stop(at + decay + 0.05)
		}
	}
	/** A church-bell-like strike with a long ring. */
	const bell = (
		at,
		f,
		{ gain = 0.05, decay = 1.6, pan = 0, send = 0.45 } = {}
	) =>
		partials(
			at,
			f,
			[
				[1, 1, decay],
				[2, 0.28, decay * 0.45],
				[2.76, 0.12, decay * 0.22]
			],
			{ gain, pan, send }
		)
	/** A music-box tine: bright, harmonic and short. */
	const tine = (
		at,
		f,
		{ gain = 0.03, decay = 1.4, pan = 0, send = 0.5 } = {}
	) =>
		partials(
			at,
			f,
			[
				[1, 1, decay],
				[3, 0.16, decay * 0.3],
				[5.4, 0.05, decay * 0.12]
			],
			{ gain, pan, send }
		)
	/** Sleigh bells: a quick shake of tiny high pings. */
	function jingle(at, { count = 9, spread = 0.16, gain = 0.012 } = {}) {
		for (let i = 0; i < count; i++)
			partials(
				at + Math.random() * spread,
				2600 + Math.random() * 2600,
				[
					[1, 1, 0.09 + Math.random() * 0.08],
					[1.47, 0.6, 0.06]
				],
				{ gain, pan: Math.random() * 1.2 - 0.6, send: 0.3 }
			)
	}
	/** A soft sine pad under each bar: the root low, the chord above. */
	function pad(at, tones) {
		const notes = [tones[0] - 24, tones[0] - 12, ...tones]
		for (const [i, n] of notes.entries()) {
			const o = ctx.createOscillator(),
				g = ctx.createGain(),
				level = i < 2 ? 0.016 : 0.008
			o.frequency.value = midi(n)
			g.gain.setValueAtTime(0, at)
			g.gain.linearRampToValueAtTime(level, at + 0.9)
			g.gain.setValueAtTime(level, at + BAR - 0.4)
			g.gain.linearRampToValueAtTime(0, at + BAR + 0.5)
			o.connect(g)
			out(g, 0.4)
			o.start(at)
			o.stop(at + BAR + 0.6)
		}
	}
	/** Chord tones in the music box's register, D5 to E6. */
	const boxTones = tones =>
		[0, 12, 24]
			.flatMap(o => tones.map(n => n + o))
			.filter(n => n >= 74 && n <= 88)

	return {
		fade(at, to, seconds) {
			master.gain.cancelScheduledValues(at)
			master.gain.setValueAtTime(master.gain.value, at)
			master.gain.linearRampToValueAtTime(to, at + seconds)
		},
		/** −1 (tough) … +1 (bright): the music box plays sparser or busier. */
		mood(_at, m) {
			mood = m
		},
		/** One bar of the loop: pad plus a wandering music-box line on eighths. */
		bar(at, index) {
			chord = CHORDS[index % CHORDS.length]
			pad(at, chord)
			const tones = boxTones(chord),
				density = Math.max(0.25, Math.min(0.7, 0.45 + 0.25 * mood)),
				eighth = BAR / 8
			for (let step = 0; step < 8; step++) {
				if (step && Math.random() > density) continue
				// Prefer a tone near the last one so the line moves stepwise.
				const near = tones
					.map(n => [Math.abs(n - previous) + Math.random() * 6, n])
					.sort((a, b) => a[0] - b[0])
				previous = step ? near[Math.random() < 0.7 ? 0 : 1][1] : tones.at(-1)
				tine(at + step * eighth + (step % 2) * 0.012, midi(previous), {
					gain: step ? 0.026 : 0.034,
					pan: Math.random() * 0.8 - 0.4
				})
			}
			// Now and then, a little sleigh-bell shimmer on a downbeat.
			if (index % 4 === 3 && Math.random() < 0.6)
				jingle(at + BAR * 0.5, { count: 6, gain: 0.006 })
		},
		/** A screen change: a sleigh-bell shake and two tines heading the swipe's way. */
		turn(at, direction = 1) {
			jingle(at, { count: 10, gain: 0.011 })
			const tones = boxTones(chord),
				pair = direction > 0 ? tones.slice(-2) : tones.slice(-2).reverse()
			pair.forEach((n, i) =>
				tine(at + 0.05 + i * 0.09, midi(n), { gain: 0.024, decay: 1 })
			)
		},
		/** A counting tink, rising with progress from 0 to 1. */
		tick(at, progress) {
			tine(at, pitch(10 + Math.round(progress * 5)), {
				gain: 0.014,
				decay: 0.3,
				send: 0.2
			})
		},
		/** The count lands: a strummed bell chord and a jingle. */
		land(at) {
			;[74, 78, 81].forEach((n, i) =>
				bell(at + i * 0.03, midi(n), {
					gain: 0.032,
					decay: 2.2,
					pan: -0.3 + i * 0.3
				})
			)
			jingle(at, { count: 8, gain: 0.009 })
		},
		click(at) {
			tine(at, pitch(13), { gain: 0.02, decay: 0.25, send: 0.1 })
		},
		/** One rated day; an unrated or upcoming day gives a muted tink. */
		tap(at, value) {
			if (value === null)
				tine(at, pitch(3), { gain: 0.02, decay: 0.2, send: 0.1 })
			else bell(at, ratingPitch(value), { gain: 0.055, decay: 1.3 })
		},
		note(at, frequency, pan = 0) {
			bell(at, frequency, { gain: 0.04, decay: 1.1, pan, send: 0.35 })
		},
		/** A column settles: a soft tine pitched by its height (0..1). */
		settle(at, height, pan = 0) {
			tine(at, pitch(7 + Math.round(height * 6)), {
				gain: 0.016,
				decay: 0.8,
				pan
			})
		},
		/** A rising sparkle with sleigh bells for the brightest moments. */
		shimmer(at) {
			;[5, 7, 9, 10, 12, 14, 15].forEach((k, i) =>
				bell(at + i * 0.055, pitch(k), {
					gain: 0.03,
					decay: 2.2,
					pan: -0.6 + i * 0.2,
					send: 0.7
				})
			)
			jingle(at + 0.1, { count: 14, spread: 0.4, gain: 0.01 })
		},
		/** The closing chord: D major, bells and sleigh bells. */
		resolve(at) {
			;[62, 66, 69, 74].forEach((n, i) =>
				bell(at + i * 0.045, midi(n), {
					gain: 0.035,
					decay: 3.6,
					pan: -0.3 + i * 0.2,
					send: 0.7
				})
			)
			bell(at, midi(50), { gain: 0.03, decay: 3.6 })
			jingle(at + 0.05, { count: 12, spread: 0.3, gain: 0.01 })
		}
	}
}

const KEY = 'wrapped-sound'
// The loop and effects peak around −9 dBFS: loud enough for a phone speaker.
const LEVEL = 1.8
let ctx = null,
	voices = null,
	on = true,
	loop = 0,
	nextBar = 0,
	barIndex = 0,
	lastMood = 0,
	keepAlive = null
try {
	on = localStorage.getItem(KEY) !== 'off'
} catch {
	// Storage unavailable: sound stays on by default.
}

/** Schedules bars a little ahead of time so timers can be late without gaps. */
function sequence() {
	while (nextBar < ctx.currentTime + 1.2) {
		voices.bar(nextBar, barIndex++)
		nextBar += BAR
	}
}
function start() {
	if (!ctx) {
		const Context = window.AudioContext || window.webkitAudioContext
		if (!Context) return
		ctx = new Context()
		voices = engine(ctx)
		voices.mood(ctx.currentTime, lastMood)
	}
	ctx.resume?.()
	voices.fade(ctx.currentTime, LEVEL, 2)
	nextBar = Math.max(nextBar, ctx.currentTime + 0.1)
	clearInterval(loop)
	loop = setInterval(sequence, 300)
	sequence()
}
function stop() {
	clearInterval(loop)
	keepAlive?.pause()
	if (!ctx) return
	voices.fade(ctx.currentTime, 0, 0.6)
	setTimeout(() => on || ctx.suspend(), 700)
}

/** A short silent WAV, looped on an <audio> element (see `unlock`). */
function silence() {
	const rate = 8000,
		length = rate / 4,
		view = new DataView(new ArrayBuffer(44 + length))
	const text = (at, value) =>
		[...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
	text(0, 'RIFF')
	view.setUint32(4, 36 + length, true)
	text(8, 'WAVEfmt ')
	view.setUint32(16, 16, true)
	view.setUint16(20, 1, true)
	view.setUint16(22, 1, true)
	view.setUint32(24, rate, true)
	view.setUint32(28, rate, true)
	view.setUint16(32, 1, true)
	view.setUint16(34, 8, true)
	text(36, 'data')
	view.setUint32(40, length, true)
	for (let i = 0; i < length; i++) view.setUint8(44 + i, 128)
	const audio = new Audio(
		URL.createObjectURL(new Blob([view.buffer], { type: 'audio/wav' }))
	)
	audio.loop = true
	audio.setAttribute('playsinline', '')
	return audio
}

/**
 * Starts sound from inside a tap. Browsers only let audio start from a
 * gesture, and iOS only from the end of a touch or a click. iOS also mutes Web
 * Audio while the ringer switch is on silent unless the page plays as media:
 * newer versions accept `audioSession.type`, older ones switch once an <audio>
 * element is playing.
 */
function unlock() {
	if (!on) return
	if (navigator.audioSession) navigator.audioSession.type = 'playback'
	else {
		keepAlive ??= silence()
		keepAlive.play().catch(() => undefined)
	}
	start()
	if (!ctx) return
	// A one-sample sound started inside the gesture wakes WebKit's audio output.
	const blip = ctx.createBufferSource()
	blip.buffer = ctx.createBuffer(1, 1, 22050)
	blip.connect(ctx.destination)
	blip.start(0)
}

const GESTURES = ['touchend', 'pointerup', 'click', 'keydown']
function armUnlock() {
	const wake = () => {
		unlock()
		ctx?.resume?.().then(() => {
			if (ctx.state === 'running')
				for (const name of GESTURES) removeEventListener(name, wake, true)
		})
	}
	for (const name of GESTURES) addEventListener(name, wake, true)
}

export const sound = {
	get on() {
		return on
	},
	/** "running" once audio is actually playing. */
	get state() {
		return ctx?.state ?? 'none'
	},
	/** Called from the sound button's click, itself a gesture. */
	set(value) {
		on = value
		try {
			localStorage.setItem(KEY, on ? 'on' : 'off')
		} catch {
			// Storage unavailable: the choice lasts until the app closes.
		}
		if (on) unlock()
		else stop()
	},
	/**
	 * Sound is on unless the viewer turned it off. Try to start right away
	 * (some webviews allow it), and otherwise on the first tap anywhere.
	 */
	autostart() {
		if (!on) return
		start()
		armUnlock()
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
		clearInterval(loop)
		keepAlive?.pause()
		ctx.suspend()
	} else {
		keepAlive?.play().catch(() => undefined)
		start()
	}
})
