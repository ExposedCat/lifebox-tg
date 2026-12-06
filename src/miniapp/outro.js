/**
 * The closing "+2027" screen: a full-bleed procedural northern-lights canvas
 * woven with soft bokeh embers from the user's rated days, behind sculpted
 * display typography.
 */
import { palette } from './metrics.js'

export function outroScreen(recap) {
	const nextYear = String(recap.year + 1)
	const hasTwo = nextYear.startsWith('2')
	const plus = '<span class="outro-plus">+</span>'
	const lead = hasTwo
		? `<span class="outro-plus2">${plus}2</span>`
		: `<span class="outro-plus2">${plus}</span>`
	const rest = hasTwo ? nextYear.slice(1) : nextYear
	return `<div class="outro">
		<div class="outro-center">
			<p class="outro-kicker">See you in</p>
			<h1 class="outro-year" aria-label="+${nextYear}">${lead}<span class="outro-rest">${rest}</span></h1>
		</div>
	</div>`
}

const RIBBONS = [
	{
		yBase: 0.56,
		tilt: -0.14,
		amp1: 0.048,
		amp2: 0.022,
		f1: 3.1,
		f2: 6.7,
		s1: 0.28,
		s2: -0.44,
		height: 0.34,
		rim: [176, 255, 240],
		mid: [52, 222, 194],
		top: [44, 152, 178],
		alpha: 0.44,
		phase: 0.4
	},
	{
		yBase: 0.52,
		tilt: -0.11,
		amp1: 0.056,
		amp2: 0.026,
		f1: 2.4,
		f2: 5.5,
		s1: -0.22,
		s2: 0.36,
		height: 0.38,
		rim: [132, 238, 192],
		mid: [72, 196, 168],
		top: [122, 108, 248],
		alpha: 0.3,
		phase: 2.3
	},
	{
		yBase: 0.46,
		tilt: -0.18,
		amp1: 0.042,
		amp2: 0.018,
		f1: 3.9,
		f2: 8.2,
		s1: 0.19,
		s2: 0.31,
		height: 0.28,
		rim: [158, 146, 255],
		mid: [110, 122, 240],
		top: [52, 222, 194],
		alpha: 0.22,
		phase: 4.5
	}
]

function buildMotes(values) {
	const count = Math.min(72, Math.max(24, values.length))
	const motes = []
	for (let i = 0; i < count; i++) {
		const v = values[Math.floor((i * values.length) / count)] ?? 2
		const seed = (i + 1) * 2654435761
		const rand = n => (((seed ^ (n * 374761393)) >>> 0) % 10000) / 10000
		const bright = v === 2
		motes.push({
			x: 0.05 + rand(1) * 0.9,
			y: 0.12 + rand(2) * 0.78,
			r: bright ? 1.1 + rand(3) * 1.9 : 0.7 + rand(3) * 1.2,
			vy: 0.008 + rand(4) * 0.016,
			drift: (rand(5) - 0.5) * 0.014,
			phase: rand(6) * Math.PI * 2,
			speed: 0.6 + rand(7) * 1.1,
			color: palette[v + 2],
			alpha: bright ? 0.55 + rand(8) * 0.35 : 0.18 + rand(8) * 0.22,
			bright
		})
	}
	return motes
}

export function playOutro(root, recap, { motion }) {
	const device = root.closest('.device') ?? document.body
	device.querySelector('.outro-fx')?.remove()
	const canvas = document.createElement('canvas')
	canvas.className = 'outro-fx'
	canvas.setAttribute('aria-hidden', 'true')
	root.before(canvas)

	const ctx = canvas.getContext('2d')
	if (!ctx) return () => canvas.remove()

	const motes = buildMotes(recap.values)
	const silk = document.createElement('canvas')
	const sctx = silk.getContext('2d')
	let w = 0,
		h = 0,
		sw = 0,
		sh = 0,
		frame = 0,
		stopped = false
	const start = performance.now()

	function resize() {
		const dpr = Math.min(2, devicePixelRatio || 1)
		w = canvas.clientWidth || device.clientWidth || 390
		h = canvas.clientHeight || device.clientHeight || 844
		canvas.width = Math.round(w * dpr)
		canvas.height = Math.round(h * dpr)
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
		sw = Math.max(120, Math.round(w / 2))
		sh = Math.max(200, Math.round(h / 2))
		silk.width = sw
		silk.height = sh
	}

	function draw(t) {
		ctx.clearRect(0, 0, w, h)
		const cy = h * 0.48
		const cx = w * 0.5

		// Deep atmospheric core halo behind the monumental +2027
		const halo = ctx.createRadialGradient(
			cx - w * 0.12,
			cy,
			0,
			cx,
			cy,
			Math.max(w * 0.78, h * 0.36)
		)
		halo.addColorStop(0, 'rgba(52, 222, 194, 0.24)')
		halo.addColorStop(0.38, 'rgba(42, 178, 168, 0.10)')
		halo.addColorStop(0.72, 'rgba(98, 92, 220, 0.05)')
		halo.addColorStop(1, 'rgba(8, 11, 17, 0)')
		ctx.fillStyle = halo
		ctx.fillRect(0, 0, w, h)

		// Render silky non-overlapping aurora curtains onto offscreen buffer, then glow-composite
		if (sctx) {
			sctx.clearRect(0, 0, sw, sh)
			sctx.globalCompositeOperation = 'lighter'
			for (const rb of RIBBONS) {
				const bandH = sh * rb.height
				for (let x = 0; x < sw; x++) {
					const u = x / sw
					const edgeFade = Math.sin(Math.PI * u) ** 1.15
					const fold =
						0.42 +
						0.58 *
							Math.sin(
								u * 9.8 +
									rb.phase +
									t * 0.34 +
									1.55 * Math.sin(u * 4.1 - t * 0.21 + rb.phase)
							) **
								2
					const ray =
						0.8 +
						0.2 *
							Math.sin(
								u * 26 - t * 0.65 + rb.phase * 2 + Math.sin(u * 11 + t * 0.3)
							)
					const a = rb.alpha * edgeFade * fold * ray
					if (a < 0.008) continue

					const curve =
						rb.yBase +
						(u - 0.5) * rb.tilt +
						rb.amp1 * Math.sin(u * rb.f1 + t * rb.s1 + rb.phase) +
						rb.amp2 * Math.sin(u * rb.f2 + t * rb.s2 + rb.phase * 1.7)
					const y0 = curve * sh
					const colH = bandH * (0.64 + 0.56 * fold)
					const yTop = y0 - colH
					const yBot = y0 + 14

					const g = sctx.createLinearGradient(x, yBot, x, yTop)
					g.addColorStop(0, `rgba(${rb.mid[0]},${rb.mid[1]},${rb.mid[2]},0)`)
					g.addColorStop(
						0.11,
						`rgba(${rb.rim[0]},${rb.rim[1]},${rb.rim[2]},${(a * 0.96).toFixed(3)})`
					)
					g.addColorStop(
						0.28,
						`rgba(${rb.mid[0]},${rb.mid[1]},${rb.mid[2]},${(a * 0.64).toFixed(3)})`
					)
					g.addColorStop(
						0.66,
						`rgba(${rb.top[0]},${rb.top[1]},${rb.top[2]},${(a * 0.26).toFixed(3)})`
					)
					g.addColorStop(1, `rgba(${rb.top[0]},${rb.top[1]},${rb.top[2]},0)`)
					sctx.fillStyle = g
					sctx.fillRect(x, yTop, 1, yBot - yTop)
				}
			}
			sctx.globalCompositeOperation = 'source-over'

			ctx.save()
			ctx.globalCompositeOperation = 'lighter'
			ctx.imageSmoothingEnabled = true
			ctx.filter = 'blur(12px)'
			ctx.globalAlpha = 0.72
			ctx.drawImage(silk, 0, 0, w, h)
			ctx.filter = 'blur(2.5px)'
			ctx.globalAlpha = 0.85
			ctx.drawImage(silk, 0, 0, w, h)
			ctx.restore()
		}

		ctx.save()
		ctx.globalCompositeOperation = 'lighter'

		// Soft luminous sheen reflection floating softly below the hero
		const floorGlow = ctx.createRadialGradient(
			cx,
			cy + h * 0.12,
			0,
			cx,
			cy + h * 0.12,
			Math.min(w * 0.56, h * 0.42)
		)
		floorGlow.addColorStop(0, 'rgba(52, 222, 194, 0.11)')
		floorGlow.addColorStop(0.55, 'rgba(119, 217, 158, 0.03)')
		floorGlow.addColorStop(1, 'rgba(8, 11, 17, 0)')
		ctx.fillStyle = floorGlow
		ctx.fillRect(0, 0, w, h)

		// Delicate rising bokeh embers drawn from the user's real year ratings
		for (const m of motes) {
			const yy = (((m.y - t * m.vy) % 1) + 1) % 1
			const xx = m.x + Math.sin(t * 0.45 + m.phase) * m.drift
			const fadeY = Math.sin(Math.PI * yy) ** 0.7
			const twinkle = 0.65 + 0.35 * Math.sin(t * m.speed + m.phase)
			const px = xx * w
			const py = yy * h
			ctx.globalAlpha = m.alpha * fadeY * twinkle
			if (m.bright) {
				const glow = ctx.createRadialGradient(px, py, 0, px, py, m.r * 5.5)
				glow.addColorStop(0, m.color)
				glow.addColorStop(0.35, `${m.color}66`)
				glow.addColorStop(1, `${m.color}00`)
				ctx.fillStyle = glow
				ctx.beginPath()
				ctx.arc(px, py, m.r * 5.5, 0, Math.PI * 2)
				ctx.fill()
			}
			ctx.fillStyle = m.bright ? '#e8fffb' : m.color
			ctx.beginPath()
			ctx.arc(px, py, m.r, 0, Math.PI * 2)
			ctx.fill()
		}
		ctx.restore()
	}

	function tick(now) {
		if (stopped || !canvas.isConnected) return
		draw((now - start) / 1000)
		frame = requestAnimationFrame(tick)
	}

	resize()
	draw(1.8)
	if (!motion.matches) frame = requestAnimationFrame(tick)

	const onResize = () => {
		if (!canvas.isConnected) return
		resize()
		if (motion.matches) draw(1.8)
	}
	window.addEventListener('resize', onResize)

	return () => {
		stopped = true
		cancelAnimationFrame(frame)
		window.removeEventListener('resize', onResize)
		canvas.remove()
	}
}
