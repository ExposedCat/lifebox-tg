export function startAurora(canvas, motion) {
	const ctx = canvas.getContext('2d'),
		W = 720,
		T = 206
	if (!ctx) return
	canvas.width = W
	canvas.height = T
	const field = document.createElement('canvas'),
		pad = 40
	field.width = W + pad * 2
	field.height = T
	const pen = field.getContext('2d'),
		im = pen.createImageData(field.width, T)
	for (let x = 0; x < field.width; x++) {
		const u = (x - pad) / W,
			strength = Math.exp(-Math.pow((u - 0.61) / 0.36, 2)),
			veil =
				0.58 +
				0.42 * Math.pow(Math.sin(x * 0.085 + 2 * Math.sin(x * 0.029)), 2),
			fine = 0.84 + 0.16 * Math.sin(x * 0.46)
		const edge =
			81 +
			20 * Math.sin(7 * u - 0.4) +
			18 * Math.sin(12 * u + 1.1) +
			12 * Math.sin(19 * u + 0.6)
		const second =
			84 + 27 * Math.sin(5.4 * u + 0.35) + 19 * Math.sin(12 * u + 1.4)
		for (let y = 0; y < T; y++) {
			const h = edge - y,
				h2 = second - y,
				ray = (h < 0 ? Math.exp(h / 3.5) : Math.exp(-h / 22)) * veil * fine,
				far =
					(h2 < 0 ? Math.exp(h2 / 4) : Math.exp(-h2 / 14)) *
					(0.82 + 0.18 * Math.sin(x * 0.065)),
				fog = 0.17 * Math.exp(-Math.pow((h - 18) / 29, 2))
			const vertical = Math.min(1, Math.max(0, (y - 2) / 18)),
				rim = Math.max(0, Math.min(1, u / 0.13, (1 - u) / 0.13))
			const weight = strength * vertical * rim * rim
			const i = (y * field.width + x) * 4
			const fadeBottom = Math.min(1, Math.max(0, (T - y) / 52))
			const r = (ray * 48 + far * 77 + fog * 33) * weight
			const g = (ray * 200 + far * 49 + fog * 136) * weight
			const b = (ray * 148 + far * 112 + fog * 145) * weight
			const lum = Math.max(r, g, b) / 255
			im.data[i] = Math.min(255, r * 1.15)
			im.data[i + 1] = Math.min(255, g * 1.15)
			im.data[i + 2] = Math.min(255, b * 1.15)
			im.data[i + 3] = Math.min(255, Math.round(lum * 255 * fadeBottom * 0.9))
		}
	}
	pen.putImageData(im, 0, 0)
	function paint(t) {
		ctx.clearRect(0, 0, W, T)
		for (let x = 0; x < W; x += 3) {
			const u = x / W,
				warp = 7 * Math.sin(t * 0.41 + u * 7) + 3 * Math.sin(t * 0.68 - u * 14),
				sway = 8 * Math.sin(t * 0.21 + u * 5)
			ctx.drawImage(field, x + pad + sway, 0, 3, T, x, warp, 3, T)
		}
	}
	let frame = 0,
		visible = true,
		last = -100
	function tick(now) {
		if (now - last >= 72) {
			paint(now / 1000)
			last = now
		}
		frame = requestAnimationFrame(tick)
	}
	function sync() {
		cancelAnimationFrame(frame)
		if (motion.matches) {
			paint(1)
			return
		}
		if (visible && !document.hidden) frame = requestAnimationFrame(tick)
	}
	paint(1)
	sync()
	document.addEventListener('visibilitychange', sync)
	motion.addEventListener('change', sync)
	if ('IntersectionObserver' in window)
		new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting
			sync()
		}).observe(canvas)
}
