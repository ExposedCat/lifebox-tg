/**
 * A sparse field of faint stars, mostly near the top, that twinkle and drift
 * slowly sideways. `shift(direction)` nudges them when the screen changes,
 * nearer stars further than distant ones.
 */
export function startStars(canvas, motion) {
	const ctx = canvas.getContext('2d')
	if (!ctx) return { shift: () => undefined }
	const tints = ['#dfe9ff', '#e8fff6', '#fff1df']
	const stars = Array.from({ length: 56 }, () => ({
		x: Math.random(),
		y: Math.random() ** 1.8,
		r: 0.35 + Math.random() ** 2 * 0.95,
		depth: 0.25 + Math.random() * 0.75,
		phase: Math.random() * 7,
		speed: 0.25 + Math.random() * 1.1,
		base: 0.14 + Math.random() * 0.42,
		tint: tints[Math.floor(Math.random() * tints.length)]
	}))
	let width = 0,
		height = 0,
		offset = 0,
		target = 0,
		frame = 0,
		last = 0

	function paint(t) {
		ctx.clearRect(0, 0, width, height)
		for (const s of stars) {
			const x = (((s.x * width + offset * s.depth) % width) + width) % width,
				twinkle = 0.55 + 0.45 * Math.sin(t * s.speed + s.phase)
			ctx.globalAlpha = s.base * twinkle * (1 - s.y * 0.6)
			ctx.fillStyle = s.tint
			ctx.beginPath()
			ctx.arc(x, s.y * height, s.r, 0, Math.PI * 2)
			ctx.fill()
		}
	}
	function tick(now) {
		const dt = Math.min(0.1, (now - last) / 1000)
		if (dt >= 1 / 32) {
			last = now
			target += dt * 1.6
			offset += (target - offset) * Math.min(1, dt * 3)
			paint(now / 1000)
		}
		frame = requestAnimationFrame(tick)
	}
	function resize() {
		const ratio = Math.min(2, devicePixelRatio || 1)
		width = canvas.clientWidth
		height = canvas.clientHeight
		canvas.width = width * ratio
		canvas.height = height * ratio
		ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
		paint(1)
	}
	function sync() {
		cancelAnimationFrame(frame)
		if (!motion.matches && !document.hidden) {
			last = performance.now()
			frame = requestAnimationFrame(tick)
		}
	}
	resize()
	sync()
	addEventListener('resize', resize)
	document.addEventListener('visibilitychange', sync)
	motion.addEventListener('change', sync)
	return {
		shift(direction) {
			if (!motion.matches) target -= 26 * direction
		}
	}
}
