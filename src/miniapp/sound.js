/**
 * "Cabin Night": physical-modeling acoustic soundscape — Karplus-Strong
 * plucked nylon/harp strings with wooden body resonance, reversed-string
 * suction for the Type gather spiral, and dry Teenage-Engineering / Apple
 * style tactile micro-clicks. Zero raw synth pads, zero sleigh bells, zero brass.
 *
 * `engine(ctx)` works on any AudioContext (an OfflineAudioContext renders a
 * preview); `sound` wraps a live one behind the on/off switch.
 */

// Open Nordic D-add9 / Lydian pentatonic (A, B, D, E, F#) — always consonant, never cliché.
const SCALE = [0, 2, 5, 7, 9]
const pitch = k =>
	220 * 2 ** ((Math.floor(k / 5) * 12 + SCALE[((k % 5) + 5) % 5]) / 12)
const midi = n => 440 * 2 ** ((n - 69) / 12)

/** −2 → A3, −1 → D4, 0 → F#4, +1 → B4, +2 → E5. */
export const ratingPitch = value => pitch(2 * value + 4)

/** An average from −2 to +2 lands on one of eleven notes, A3 to A5. */
export const averagePitch = average =>
	pitch(Math.round((Math.max(-2, Math.min(2, average)) + 2) * 2.5))

// Sparse, drifting C418 / Nordic open-tuning acoustic phrases (no pop chord loop).
// Each bar is 4.8s (unhurried, lots of breathing room & silence).
export const BAR = 4.8
const PHRASES = [
	// Open D5 / A — calm dusk
	[
		[0.0, 50, 0.72, -0.18],
		[0.95, 57, 0.54, 0.14],
		[2.35, 64, 0.62, 0.28],
		[3.5, 66, 0.46, -0.1]
	],
	// Suspended B minor 9 — reflective space
	[
		[0.0, 47, 0.68, -0.22],
		[1.4, 57, 0.5, 0.12],
		[2.85, 62, 0.58, 0.24]
	],
	// Open Gmaj9 — gentle warmth
	[
		[0.0, 43, 0.7, -0.2],
		[0.85, 50, 0.5, 0.08],
		[2.1, 59, 0.56, 0.25],
		[3.35, 66, 0.52, -0.14]
	],
	// Floating E minor 11 — unresolved breath
	[
		[0.0, 52, 0.64, -0.16],
		[1.55, 59, 0.5, 0.18],
		[3.1, 64, 0.48, 0.05]
	],
	// High harmonic answer over D
	[
		[0.0, 50, 0.7, -0.2],
		[1.1, 62, 0.56, 0.22],
		[2.4, 69, 0.5, 0.3],
		[3.6, 66, 0.42, -0.12]
	],
	// F#m7 — nocturnal stillness (mostly silence)
	[
		[0.0, 42, 0.66, -0.18],
		[1.75, 57, 0.48, 0.15],
		[3.2, 64, 0.44, -0.06]
	]
]

/** Seeded PRNG for deterministic, artifact-free physical models. */
function rng(seed) {
	let s = seed >>> 0 || 1
	return () => {
		s = (s * 16807) % 2147483647
		return (s / 2147483647) * 2 - 1
	}
}

/**
 * Extended Karplus-Strong plucked acoustic string (nylon harp / felt guitar):
 * - Band-shaped thumb pluck excitation + pick-position comb filter (removes harsh buzz)
 * - Fractional-delay linear interpolation for exact concert pitch
 * - Warm frequency-dependent string damping (higher harmonics die naturally)
 * - Subtle wooden instrument body resonance (115 Hz air + 255 Hz top-plate peak)
 */
function synthesizeString(
	ctx,
	freq,
	{ duration = 3.2, brightness = 0.48, pickPos = 0.23, seed = 17 } = {}
) {
	const sr = ctx.sampleRate,
		n = Math.ceil(sr * duration),
		buffer = ctx.createBuffer(1, n, sr),
		out = buffer.getChannelData(0),
		rand = rng(seed + Math.round(freq * 10))

	const exactPeriod = sr / Math.max(40, freq)
	const period = Math.max(2, Math.floor(exactPeriod))
	const frac = exactPeriod - period
	const line = new Float32Array(period + 2)

	// 1. Soft thumb-pluck excitation: low-passed noise with pick-position comb notch.
	const exc = new Float32Array(period)
	let lp = 0
	const excAlpha = 0.14 + brightness * 0.34
	for (let i = 0; i < period; i++) {
		lp += excAlpha * (rand() - lp)
		exc[i] = lp
	}
	const combLag = Math.max(1, Math.round(period * pickPos))
	for (let i = 0; i < period; i++) {
		const sub = i >= combLag ? exc[i - combLag] : 0
		// Smooth Hanning-like onset so the pluck has soft flesh warmth, not a click.
		const win = Math.sin((Math.PI * i) / period) ** 0.35
		line[i] = (exc[i] - 0.65 * sub) * win
	}
	// Remove DC offset from excitation.
	let mean = 0
	for (let i = 0; i < period; i++) mean += line[i]
	mean /= period
	for (let i = 0; i < period; i++) line[i] -= mean

	// 2. Karplus-Strong waveguide loop with stretch damping & pitch-matched decay.
	// Lower strings ring longer; higher strings decay more intimately.
	const baseDecay =
		0.9945 + Math.min(0.0042, (140 / Math.max(80, freq)) * 0.0022)
	const damp = Math.min(0.9988, baseDecay)
	const blend = 0.34 + brightness * 0.32
	let ptr = 0,
		prev = 0

	// Simple biquad body-resonance filter (gentle warm woody chest around 210 Hz).
	const f0 = 210,
		w0 = (2 * Math.PI * f0) / sr,
		bw = Math.sin(w0) / (2 * 1.3),
		A = 1.28 // ~+2.1 dB gentle wood warmth
	const b0 = 1 + bw * A,
		b1 = -2 * Math.cos(w0),
		b2 = 1 - bw * A,
		a0 = 1 + bw / A,
		a1 = -2 * Math.cos(w0),
		a2 = 1 - bw / A
	let x1 = 0,
		x2 = 0,
		y1 = 0,
		y2 = 0

	for (let i = 0; i < n; i++) {
		const nextPtr = (ptr + 1) % period
		const sample = line[ptr] * (1 - frac) + line[nextPtr] * frac
		// Two-point weighted lowpass feedback filter models real string internal friction.
		const filtered = damp * (blend * sample + (1 - blend) * prev)
		prev = sample
		line[ptr] = filtered
		ptr = nextPtr

		// Apply gentle wooden body resonance + natural end fade.
		const y = (b0 * sample + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0
		x2 = x1
		x1 = sample
		y2 = y1
		y1 = y

		const fadeOut = i > n - 2400 ? (n - i) / 2400 : 1
		out[i] = y * fadeOut
	}

	// Normalize to consistent peak (~0.85) so velocity scaling is rock-solid.
	let peak = 0
	for (let i = 0; i < n; i++) {
		const a = Math.abs(out[i])
		if (a > peak) peak = a
	}
	const scale = peak > 1e-6 ? 0.85 / peak : 1
	for (let i = 0; i < n; i++) out[i] *= scale
	return buffer
}

/**
 * Reversed multi-string acoustic harp chord buffer for the black-hole gather:
 * plays real plucked acoustic strings backwards so harmonics bloom organically
 * into a crisp singularity cut — zero synth buzz!
 */
function synthesizeReversedChord(ctx, notes, duration = 2.2) {
	const sr = ctx.sampleRate,
		n = Math.ceil(sr * duration),
		buffer = ctx.createBuffer(2, n, sr),
		L = buffer.getChannelData(0),
		R = buffer.getChannelData(1)

	notes.forEach(([midiNote, pan, level], idx) => {
		const str = synthesizeString(ctx, midi(midiNote), {
			duration,
			brightness: 0.42,
			pickPos: 0.27,
			seed: 200 + idx * 13
		}).getChannelData(0)
		const gl = Math.cos(((pan + 1) * Math.PI) / 4) * level
		const gr = Math.sin(((pan + 1) * Math.PI) / 4) * level
		for (let i = 0; i < n; i++) {
			const rev = str[n - 1 - i]
			// Smooth swell curve + tiny 35ms exponential release right at the singularity cut.
			const t = i / n
			const swell = Math.min(1, t / 0.18) * (0.28 + 0.72 * t * t)
			const tailCut =
				i > n - 2600
					? 0.5 * (1 + Math.cos((Math.PI * (i - (n - 2600))) / 2600))
					: 1
			const s = rev * swell * tailCut
			L[i] += s * gl
			R[i] += s * gr
		}
	})
	return buffer
}

/**
 * Warm dark wooden-room / concert-hall impulse response with pre-delay,
 * distinct early reflections, and progressive high-frequency air damping.
 */
function makeImpulse(
	ctx,
	{ seconds, preDelay, decay, dampHz, highpassHz = 160, seed = 7 }
) {
	const sr = ctx.sampleRate,
		length = Math.ceil(sr * seconds),
		pre = Math.floor(sr * preDelay),
		buffer = ctx.createBuffer(2, length, sr),
		rand = rng(seed)
	const lpAlpha = 1 - Math.exp((-2 * Math.PI * dampHz) / sr)
	const hpAlpha = Math.exp((-2 * Math.PI * highpassHz) / sr)

	for (let ch = 0; ch < 2; ch++) {
		const data = buffer.getChannelData(ch)
		let lp = 0,
			hpIn = 0,
			hpOut = 0
		const taps =
			ch === 0
				? [
						[0.013, 0.36],
						[0.028, -0.25],
						[0.046, 0.18],
						[0.067, -0.12]
					]
				: [
						[0.016, -0.34],
						[0.032, 0.24],
						[0.051, -0.17],
						[0.072, 0.11]
					]
		for (const [time, amp] of taps) {
			const idx = pre + Math.floor(time * sr)
			if (idx < length) data[idx] += amp
		}
		for (let i = pre; i < length; i++) {
			const t = (i - pre) / sr
			const env = Math.exp(-t * decay) * Math.min(1, t / 0.015)
			const raw = rand() * env
			const dynAlpha = lpAlpha * (0.28 + 0.72 * Math.exp(-t * 1.1))
			lp += dynAlpha * (raw - lp)
			const hp = hpAlpha * (hpOut + lp - hpIn)
			hpIn = lp
			hpOut = hp
			data[i] += hp
		}
		let energy = 0
		for (let i = 0; i < length; i++) energy += data[i] * data[i]
		const norm = 1 / Math.max(1e-6, Math.sqrt(energy))
		for (let i = 0; i < length; i++) data[i] *= norm * 0.85
	}
	return buffer
}

/** Reusable warm brown/pink noise buffer for physical paper, felt & wood micro-SFX. */
function makeOrganicNoise(ctx, seconds = 1.6) {
	const len = Math.ceil(ctx.sampleRate * seconds),
		buf = ctx.createBuffer(1, len, ctx.sampleRate),
		data = buf.getChannelData(0),
		rand = rng(99)
	let b0 = 0,
		b1 = 0,
		b2 = 0,
		b3 = 0
	for (let i = 0; i < len; i++) {
		const w = rand()
		b0 = 0.997 * b0 + w * 0.029
		b1 = 0.985 * b1 + w * 0.062
		b2 = 0.95 * b2 + w * 0.12
		b3 = 0.82 * b3 + w * 0.21
		data[i] = (b0 + b1 + b2 + b3) * 0.42
	}
	return buf
}

export function engine(ctx) {
	const master = ctx.createGain(),
		tone = ctx.createBiquadFilter(),
		compressor = ctx.createDynamicsCompressor(),
		ceiling = ctx.createWaveShaper()

	master.gain.value = 0
	// Gentle analog tape warmth roll-off above 6.8 kHz (never harsh or digital).
	tone.type = 'lowpass'
	tone.frequency.value = 6800
	tone.Q.value = 0.5

	compressor.threshold.value = -14
	compressor.knee.value = 10
	compressor.ratio.value = 2.8
	compressor.attack.value = 0.015
	compressor.release.value = 0.24

	ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => {
		const x = (i - 1024) / 1024,
			excess = Math.abs(x) - 0.68
		return excess <= 0
			? x
			: Math.sign(x) * (0.68 + 0.16 * Math.tanh(excess / 0.16))
	})
	ceiling.oversample = '2x'

	master
		.connect(tone)
		.connect(compressor)
		.connect(ceiling)
		.connect(ctx.destination)

	// Intimate acoustic wood-hall reverb for plucked strings + dry/tiny room for UI clicks.
	const hallConv = ctx.createConvolver(),
		hallWet = ctx.createGain()
	hallConv.buffer = makeImpulse(ctx, {
		seconds: 2.3,
		preDelay: 0.02,
		decay: 3.0,
		dampHz: 2200,
		highpassHz: 160,
		seed: 31
	})
	hallWet.gain.value = 0.44
	hallConv.connect(hallWet).connect(master)

	const roomConv = ctx.createConvolver(),
		roomWet = ctx.createGain()
	roomConv.buffer = makeImpulse(ctx, {
		seconds: 0.55,
		preDelay: 0.005,
		decay: 7.5,
		dampHz: 3200,
		highpassHz: 200,
		seed: 53
	})
	roomWet.gain.value = 0.22
	roomConv.connect(roomWet).connect(master)

	const organicNoise = makeOrganicNoise(ctx, 1.6)

	// Quiet acoustic background bed bus (ducks cleanly under the Type gather spiral).
	const music = ctx.createGain(),
		musicTone = ctx.createBiquadFilter(),
		musicHall = ctx.createGain()
	musicTone.type = 'lowpass'
	musicTone.frequency.value = 3200
	musicTone.Q.value = 0.55
	musicHall.gain.value = 0.48
	music.connect(musicTone)
	musicTone.connect(master)
	musicTone.connect(musicHall).connect(hallConv)

	// On-demand cache of Karplus-Strong physical string buffers (quantized to nearest Hz).
	const stringCache = new Map()
	function getString(freq, bright = 0.48) {
		const key = `${Math.round(freq * 2)}:${Math.round(bright * 10)}`
		let buf = stringCache.get(key)
		if (!buf) {
			const dur = freq < 180 ? 3.8 : freq < 400 ? 3.0 : 2.2
			buf = synthesizeString(ctx, freq, {
				duration: dur,
				brightness: bright,
				pickPos: freq < 200 ? 0.28 : 0.21
			})
			stringCache.set(key, buf)
		}
		return buf
	}

	let reversedGather = null
	let mood = 0,
		lead = null

	function panner(pan = 0) {
		const node = ctx.createStereoPanner
			? ctx.createStereoPanner()
			: ctx.createGain()
		if (node.pan) node.pan.value = Math.max(-1, Math.min(1, pan))
		return node
	}

	function route(node, { hall = 0, room = 0, background = false } = {}) {
		if (background) {
			node.connect(music)
			return
		}
		node.connect(master)
		if (hall > 0) {
			const g = ctx.createGain()
			g.gain.value = hall
			node.connect(g).connect(hallConv)
		}
		if (room > 0) {
			const g = ctx.createGain()
			g.gain.value = room
			node.connect(g).connect(roomConv)
		}
	}

	/** Plays one physically modeled Karplus-Strong plucked acoustic string. */
	function pluck(
		at,
		freq,
		{
			gain = 0.14,
			pan = 0,
			bright = 0.46,
			hall = 0.42,
			room = 0.12,
			background = false
		} = {}
	) {
		const src = ctx.createBufferSource(),
			env = ctx.createGain(),
			p = panner(pan)
		src.buffer = getString(freq, bright)
		// Tiny organic detune (±2.5 cents) so repeated notes sound genuinely played by hand.
		src.detune.value = (Math.random() - 0.5) * 5
		env.gain.setValueAtTime(gain, at)
		src.connect(env).connect(p)
		route(p, { hall, room, background })
		src.start(at)
	}

	/**
	 * Dry, physical Teenage-Engineering / Apple style wood-stone micro-tap:
	 * two short damped modal resonances + crisp sub-15ms filtered noise transient.
	 */
	function woodTap(at, { freq = 340, gain = 0.09, dur = 0.028, pan = 0 } = {}) {
		const p = panner(pan)
		route(p, { room: 0.12 })

		// Damped wooden body impulse
		const osc = ctx.createOscillator(),
			og = ctx.createGain()
		osc.type = 'sine'
		osc.frequency.setValueAtTime(freq, at)
		osc.frequency.exponentialRampToValueAtTime(freq * 0.48, at + dur)
		og.gain.setValueAtTime(1e-5, at)
		og.gain.linearRampToValueAtTime(gain, at + 0.0018)
		og.gain.exponentialRampToValueAtTime(1e-5, at + dur)
		osc.connect(og).connect(p)
		osc.start(at)
		osc.stop(at + dur + 0.01)

		// Tiny dry tactile transient
		const src = ctx.createBufferSource(),
			flt = ctx.createBiquadFilter(),
			ng = ctx.createGain()
		src.buffer = organicNoise
		src.loop = true
		flt.type = 'bandpass'
		flt.frequency.value = Math.min(3200, freq * 4.5)
		flt.Q.value = 2.4
		ng.gain.setValueAtTime(1e-5, at)
		ng.gain.linearRampToValueAtTime(gain * 0.45, at + 0.0015)
		ng.gain.exponentialRampToValueAtTime(1e-5, at + Math.min(0.016, dur * 0.7))
		src.connect(flt).connect(ng).connect(p)
		src.start(at, Math.random() * 0.8)
		src.stop(at + 0.025)
	}

	/** Whisper-soft brushed matte paper / air movement (no harsh hiss). */
	function brush(at, { fromHz, toHz, dur = 0.11, gain = 0.032, pan = 0 }) {
		const src = ctx.createBufferSource(),
			flt = ctx.createBiquadFilter(),
			env = ctx.createGain(),
			p = panner(pan)
		src.buffer = organicNoise
		src.loop = true
		flt.type = 'bandpass'
		flt.Q.value = 1.6
		flt.frequency.setValueAtTime(fromHz, at)
		flt.frequency.exponentialRampToValueAtTime(toHz, at + dur)
		env.gain.setValueAtTime(1e-5, at)
		env.gain.linearRampToValueAtTime(gain, at + dur * 0.25)
		env.gain.exponentialRampToValueAtTime(1e-5, at + dur)
		src.connect(flt).connect(env).connect(p)
		route(p, { room: 0.14 })
		src.start(at, Math.random() * 0.8)
		src.stop(at + dur + 0.02)
	}

	function holdMusic(at) {
		const vol = music.gain.value
		music.gain.cancelScheduledValues(at)
		music.gain.setValueAtTime(vol, at)
	}

	function cancelRise(at) {
		if (!lead) return
		const { cue, nodes } = lead
		lead = null
		const v = cue.gain.value
		cue.gain.cancelScheduledValues(at)
		cue.gain.setValueAtTime(v, at)
		cue.gain.linearRampToValueAtTime(1e-5, at + 0.045)
		for (const n of nodes) {
			try {
				n.stop(at + 0.055)
			} catch {
				// Already stopped.
			}
		}
		holdMusic(at)
		music.gain.linearRampToValueAtTime(1, at + 0.4)
	}

	return {
		fade(at, to, seconds) {
			master.gain.cancelScheduledValues(at)
			master.gain.setValueAtTime(master.gain.value, at)
			master.gain.linearRampToValueAtTime(to, at + seconds)
		},

		/** −1 (nocturnal/intimate) … +1 (open/warm): subtly shapes acoustic warmth. */
		mood(at, m) {
			mood = Math.max(-1, Math.min(1, m))
			musicTone.frequency.cancelScheduledValues(at)
			musicTone.frequency.setTargetAtTime(2800 + mood * 1100, at, 0.5)
		},

		/**
		 * One spacious 4.8-second acoustic bar: just a few real plucked nylon/harp
		 * strings breathing in a dark wooden room (no MIDI synth organ wall!).
		 */
		bar(at, index) {
			const phrase = PHRASES[index % PHRASES.length]
			const bright = 0.32 + mood * 0.1
			for (const [offset, note, vel, panPos] of phrase) {
				// Human finger rubato (±18ms)
				const jitter = offset === 0 ? 0 : (Math.random() - 0.5) * 0.036
				pluck(at + offset + jitter, midi(note), {
					gain: 0.14 * vel,
					pan: panPos,
					bright,
					background: true
				})
			}
		},

		/** Screen transition: whisper-quiet matte card brush + one dry wooden tap. */
		turn(at, direction = 1) {
			brush(at, {
				fromHz: direction > 0 ? 520 : 1050,
				toHz: direction > 0 ? 1050 : 520,
				dur: 0.1,
				gain: 0.028,
				pan: direction * 0.18
			})
			woodTap(at + 0.015, {
				freq: direction > 0 ? 310 : 245,
				gain: 0.055,
				dur: 0.024,
				pan: direction * 0.12
			})
		},

		/** Counter tick: ultra-crisp, quiet mechanical wood tick (no chime spam). */
		tick(at, progress) {
			woodTap(at, {
				freq: 420 + progress * 240,
				gain: 0.032,
				dur: 0.014
			})
		},

		/** Counter lands: two gentle plucked acoustic strings (open fifth). */
		land(at) {
			pluck(at, midi(62), { gain: 0.11, pan: -0.18, bright: 0.45, hall: 0.45 })
			pluck(at + 0.055, midi(69), {
				gain: 0.095,
				pan: 0.18,
				bright: 0.42,
				hall: 0.45
			})
		},

		/** Toggle click: clean, crisp wooden pebble click. */
		click(at) {
			woodTap(at, { freq: 360, gain: 0.08, dur: 0.02 })
		},

		/** Calendar day tap / aurora scrub: intimate plucked string at rating pitch. */
		tap(at, value) {
			if (value === null) {
				woodTap(at, { freq: 210, gain: 0.06, dur: 0.022 })
			} else {
				pluck(at, ratingPitch(value), {
					gain: 0.14,
					bright: 0.48,
					hall: 0.32,
					room: 0.18
				})
			}
		},

		/** Melody note (calendar / streak trace): soft finger-plucked string. */
		note(at, frequency, pan = 0) {
			pluck(at, frequency, {
				gain: 0.1,
				pan,
				bright: 0.42,
				hall: 0.36,
				room: 0.12
			})
		},

		/** Column settles & shakes snow: damped wooden kalimba pluck + whisper powder puff. */
		settle(at, height, pan = 0) {
			pluck(at, pitch(5 + Math.round(height * 6)), {
				gain: 0.075,
				pan,
				bright: 0.36,
				hall: 0.2,
				room: 0.22
			})
			brush(at + 0.004, {
				fromHz: 2400 + height * 600,
				toHz: 1500,
				dur: 0.05,
				gain: 0.011,
				pan
			})
		},

		/** Brightest moments: delicate strummed acoustic harp harmonics across stereo. */
		shimmer(at) {
			;[62, 66, 69, 74, 76, 81].forEach((n, i) =>
				pluck(at + i * 0.065, midi(n), {
					gain: 0.095,
					pan: -0.45 + i * 0.18,
					bright: 0.56,
					hall: 0.58
				})
			)
		},

		/** Closing chord: unhurried strummed open Dmaj9 nylon harp chord. */
		resolve(at) {
			;[50, 57, 62, 66, 69, 76].forEach((n, i) =>
				pluck(at + i * 0.06, midi(n), {
					gain: i === 0 ? 0.13 : 0.095,
					pan: -0.35 + i * 0.14,
					bright: 0.46,
					hall: 0.62
				})
			)
		},

		/**
		 * Black-hole gather spiral: genuine REVERSED acoustic string chord suction
		 * + warm deep sub pull + subtle air draw, ending in a crisp 65ms silence cut.
		 */
		leadIn(at, spiralSeconds = 2.2) {
			cancelRise(at)
			const breakAt = at + Math.max(0.4, spiralSeconds - 0.065),
				cue = ctx.createGain(),
				nodes = []
			cue.gain.setValueAtTime(1, at)
			cue.gain.setValueAtTime(1, breakAt - 0.03)
			cue.gain.linearRampToValueAtTime(1e-5, breakAt)
			route(cue, { hall: 0.38 })

			holdMusic(at)
			music.gain.linearRampToValueAtTime(0.18, at + 0.5)
			music.gain.setValueAtTime(0.18, breakAt)
			music.gain.linearRampToValueAtTime(1, at + spiralSeconds + 2.6)

			// 1. Reversed acoustic harp chord pulling organically inward
			reversedGather ??= synthesizeReversedChord(
				ctx,
				[
					[50, -0.3, 0.42],
					[57, 0.25, 0.36],
					[64, -0.45, 0.32],
					[69, 0.4, 0.3],
					[74, 0.0, 0.24]
				],
				2.2
			)
			const revSrc = ctx.createBufferSource(),
				revGain = ctx.createGain()
			revSrc.buffer = reversedGather
			revSrc.playbackRate.value = reversedGather.duration / (breakAt - at)
			revGain.gain.value = 0.48
			revSrc.connect(revGain).connect(cue)
			revSrc.start(at)
			revSrc.stop(breakAt + 0.02)
			nodes.push(revSrc)

			// 2. Deep mono gravitational sub pulse (44 → 73.4 Hz D2)
			const sub = ctx.createOscillator(),
				subGain = ctx.createGain()
			sub.type = 'sine'
			sub.frequency.setValueAtTime(44, at)
			sub.frequency.exponentialRampToValueAtTime(73.42, breakAt)
			subGain.gain.setValueAtTime(1e-5, at)
			subGain.gain.linearRampToValueAtTime(0.12, breakAt - 0.04)
			sub.connect(subGain).connect(cue)
			sub.start(at)
			sub.stop(breakAt + 0.04)
			nodes.push(sub)

			// 3. Whispering inward wind draw
			const air = ctx.createBufferSource(),
				flt = ctx.createBiquadFilter(),
				airGain = ctx.createGain()
			air.buffer = organicNoise
			air.loop = true
			flt.type = 'bandpass'
			flt.Q.value = 1.5
			flt.frequency.setValueAtTime(240, at)
			flt.frequency.exponentialRampToValueAtTime(1850, breakAt)
			airGain.gain.setValueAtTime(1e-5, at)
			airGain.gain.linearRampToValueAtTime(0.055, breakAt - 0.04)
			air.connect(flt).connect(airGain).connect(cue)
			air.start(at)
			air.stop(breakAt + 0.04)
			nodes.push(air)

			lead = { cue, nodes }
		},

		rise(at, seconds) {
			this.leadIn(at, seconds)
		},

		cancelRise,

		/**
		 * Singularity collapse → organic acoustic bloom:
		 * deep cushioned sub thump + rich stereo multi-string harp strum ringing out cleanly.
		 */
		bloom(at) {
			lead = null
			// 1. Clean cushioned sub impact (dry low end, zero mud)
			const sub = ctx.createOscillator(),
				subEnv = ctx.createGain()
			sub.type = 'sine'
			sub.frequency.setValueAtTime(98, at)
			sub.frequency.exponentialRampToValueAtTime(36.71, at + 0.18)
			subEnv.gain.setValueAtTime(1e-5, at)
			subEnv.gain.linearRampToValueAtTime(0.24, at + 0.007)
			subEnv.gain.exponentialRampToValueAtTime(1e-4, at + 1.05)
			sub.connect(subEnv)
			route(subEnv, { hall: 0.06 })
			sub.start(at)
			sub.stop(at + 1.1)

			// Subtle wooden body resonance under the impact
			woodTap(at, { freq: 155, gain: 0.09, dur: 0.045 })

			// 2. Full, resonant acoustic harp/guitar strum (Dmaj9 open voicing)
			const chord = [
				[50, -0.32, 0.17, 0.44],
				[57, 0.24, 0.14, 0.46],
				[62, -0.14, 0.14, 0.5],
				[66, 0.36, 0.13, 0.52],
				[69, -0.44, 0.12, 0.56],
				[76, 0.18, 0.11, 0.58],
				[81, 0.48, 0.09, 0.6]
			]
			chord.forEach(([n, p, g, br], i) => {
				pluck(at + i * 0.026, midi(n), {
					gain: g,
					pan: p,
					bright: br,
					hall: 0.65,
					room: 0.15
				})
			})
		}
	}
}

const KEY = 'wrapped-sound'
// Balanced for phone speakers (~ -16 LUFS integrated, true peak < -1.5 dBFS).
const LEVEL = 2.15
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
	while (nextBar < ctx.currentTime + 1.5) {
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
	voices.fade(ctx.currentTime, LEVEL, 2.0)
	nextBar = Math.max(nextBar, ctx.currentTime + 0.12)
	clearInterval(loop)
	loop = setInterval(sequence, 300)
	sequence()
}
function stop() {
	clearInterval(loop)
	keepAlive?.pause()
	if (!ctx) return
	voices.cancelRise(ctx.currentTime)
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

function unlock() {
	if (!on) return
	if (navigator.audioSession) navigator.audioSession.type = 'playback'
	else {
		keepAlive ??= silence()
		keepAlive.play().catch(() => undefined)
	}
	start()
	if (!ctx) return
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
	get state() {
		return ctx?.state ?? 'none'
	},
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
	autostart() {
		if (!on) return
		start()
		armUnlock()
	},
	mood(m) {
		lastMood = m
		if (ctx) voices.mood(ctx.currentTime, m)
	},
	play(name, delay = 0, ...args) {
		if (on && ctx?.state === 'running')
			voices[name](ctx.currentTime + delay, ...args)
	},
	cancelRise() {
		if (ctx) voices.cancelRise(ctx.currentTime)
	}
}

document.addEventListener('visibilitychange', () => {
	if (!ctx || !on) return
	if (document.hidden) {
		clearInterval(loop)
		keepAlive?.pause()
		voices.cancelRise(ctx.currentTime)
		ctx.suspend()
	} else {
		keepAlive?.play().catch(() => undefined)
		start()
	}
})
