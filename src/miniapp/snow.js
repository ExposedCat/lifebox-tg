/**
 * Snow drawn above the slides: a short, light snowfall on some screens, and
 * flakes shaken off the tops of columns as they finish growing. The loop only
 * runs while flakes are in the air.
 */
export function startSnow(canvas, motion) {
	const ctx = canvas.getContext('2d')
	const idle = {
		fall: () => undefined,
		shake: () => undefined,
		clear: () => undefined
	}
	if (!ctx) return idle
	let flakes = [],
		width = 0,
		height = 0,
		frame = 0,
		last = 0,
		until = 0,
		rate = 0,
		owed = 0

	function flake(x, y, vx, vy, gravity, life) {
		flakes.push({
			x,
			y,
			vx,
			vy,
			gravity,
			life,
			age: 0,
			r: 0.8 + Math.random() ** 2 * 1.8,
			alpha: 0.5 + Math.random() * 0.4,
			phase: Math.random() * 7,
			sway: 5 + Math.random() * 12
		})
	}
	// One soft-edged flake, drawn once and stamped at each flake's size.
	const sprite = document.createElement('canvas')
	sprite.width = sprite.height = 32
	const pen = sprite.getContext('2d'),
		glow = pen.createRadialGradient(16, 16, 0, 16, 16, 16)
	glow.addColorStop(0, 'rgba(246,250,255,1)')
	glow.addColorStop(0.35, 'rgba(240,246,255,.85)')
	glow.addColorStop(1, 'rgba(230,240,255,0)')
	pen.fillStyle = glow
	pen.fillRect(0, 0, 32, 32)
	function paint() {
		ctx.clearRect(0, 0, width, height)
		for (const f of flakes) {
			const fade = Math.min(1, f.age / 0.25, (f.life - f.age) / 0.9),
				x = f.x + Math.sin(f.age * 1.4 + f.phase) * f.sway * Math.min(1, f.age),
				size = f.r * 3.2
			ctx.globalAlpha = f.alpha * Math.max(0, fade)
			ctx.drawImage(sprite, x - size / 2, f.y - size / 2, size, size)
		}
	}
	function tick(now) {
		const dt = Math.min(0.05, (now - last) / 1000)
		last = now
		if (now < until) {
			owed += dt * rate
			for (; owed >= 1; owed--)
				flake(
					Math.random() * width,
					-6,
					Math.random() * 10 - 5,
					14 + Math.random() * 22,
					0,
					4 + Math.random() * 4
				)
		}
		for (const f of flakes) {
			f.age += dt
			// Shaken flakes pop up, then drift down at a snowflake's pace.
			if (f.gravity) f.vy = Math.min(f.vy + f.gravity * dt, 30)
			f.vx *= 1 - dt * 1.5
			f.x += f.vx * dt
			f.y += f.vy * dt
		}
		flakes = flakes.filter(f => f.age < f.life && f.y < height + 10)
		paint()
		frame = flakes.length || now < until ? requestAnimationFrame(tick) : 0
	}
	function run() {
		if (frame || document.hidden) return
		last = performance.now()
		frame = requestAnimationFrame(tick)
	}
	function resize() {
		const ratio = Math.min(2, devicePixelRatio || 1)
		width = canvas.clientWidth
		height = canvas.clientHeight
		canvas.width = width * ratio
		canvas.height = height * ratio
		ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
	}
	resize()
	addEventListener('resize', resize)
	document.addEventListener('visibilitychange', () => {
		if (document.hidden) {
			cancelAnimationFrame(frame)
			frame = 0
			flakes = []
			ctx.clearRect(0, 0, width, height)
		}
	})
	return {
		/** Light snow for `seconds`, about `perSecond` new flakes each second. */
		fall(seconds = 5, perSecond = 12) {
			if (motion.matches) return
			until = performance.now() + seconds * 1000
			rate = perSecond
			run()
		},
		/** Flakes thrown up off the top edge of an element (a viewport rect). */
		shake(rect, count) {
			if (motion.matches || !rect.width) return
			const box = canvas.getBoundingClientRect()
			for (let i = 0; i < count; i++) {
				// Flakes near an edge are thrown outwards, so some spill off the sides.
				const u = Math.random(),
					out = (u - 0.5) * 2
				flake(
					rect.left - box.left + u * rect.width,
					rect.top - box.top - 1,
					out * (20 + Math.random() * 30),
					-(30 + Math.random() * 45),
					160,
					1.8 + Math.random() * 1.8
				)
			}
			run()
		},
		/** Clears the air when the screen changes. */
		clear() {
			until = 0
			flakes = flakes.filter(f => f.gravity === 0)
		}
	}
}
