const duration = 3450

function emojiSprite() {
	const sprite = document.createElement('canvas')
	sprite.width = sprite.height = 144
	const brush = sprite.getContext('2d')
	if (!brush) return null
	brush.textAlign = 'center'
	brush.textBaseline = 'middle'
	brush.font =
		'100px "Apple Color Emoji", "Noto Color Emoji", "Segoe UI Emoji", sans-serif'
	brush.fillText('💩', 72, 74)
	return sprite
}

function createPile(width, height) {
	// Scale up on large screens so the number of moving sprites stays bounded.
	const gap = Math.max(43, Math.sqrt((width * height) / 300))
	const rows = Math.ceil(height / gap) + 2
	const columns = Math.ceil(width / gap) + 2
	const pile = []
	for (let row = 0; row < rows; row++) {
		for (let column = 0; column < columns; column++) {
			const x =
				(column - 0.5 + (row % 2) * 0.46) * gap + (Math.random() - 0.5) * 8
			const y = height - (row - 0.25) * gap + (Math.random() - 0.5) * 7
			pile.push({
				x,
				y,
				fromX: Math.random() < 0.5 ? -2 * gap : width + 2 * gap,
				fromY: Math.max(-100, y - 15 - Math.random() * height * 0.6),
				arc: 50 + Math.random() * 130,
				delay: (row / (rows - 1)) ** 0.85 * 2100 + Math.random() * 290,
				flight: 420 + Math.random() * 280,
				size: gap * (1.55 + Math.random() * 0.35),
				tilt: (Math.random() - 0.5) * 0.68,
				spin: (Math.random() - 0.5) * 4
			})
		}
	}
	return pile.sort((a, b) => a.delay - b.delay)
}

export function playBoardEntrance(stage, motion) {
	const canvas = document.createElement('canvas')
	canvas.className = 'board-pile'
	canvas.setAttribute('aria-hidden', 'true')
	const message = document.createElement('section')
	message.className = 'board-message'
	message.hidden = true
	message.setAttribute('role', 'status')
	message.innerHTML =
		"<p>You voted same button every day. Can't you read what buttons mean? <strong>Vote real next year</strong></p>"
	stage.append(canvas, message)
	const context = canvas.getContext('2d')
	const sprite = emojiSprite()
	if (!context || !sprite) {
		message.hidden = false
		return
	}
	const start = performance.now()
	let pile = [],
		elapsed = 0,
		frame = 0

	function draw() {
		context.clearRect(0, 0, stage.clientWidth, stage.clientHeight)
		for (const particle of pile) {
			const age = elapsed - particle.delay
			if (age < 0) continue
			const t = Math.min(1, age / particle.flight)
			const remaining = 1 - t
			const bounceAge = Math.max(0, (age - particle.flight) / 1000)
			const bounce =
				Math.abs(Math.sin(bounceAge * 19)) * Math.exp(-bounceAge * 15) * 10
			const x = particle.x + (particle.fromX - particle.x) * remaining ** 2
			const y =
				particle.y +
				(particle.fromY - particle.y) * remaining -
				4 * particle.arc * t * remaining -
				bounce
			context.save()
			context.translate(x, y)
			context.rotate(particle.tilt + particle.spin * remaining)
			context.drawImage(
				sprite,
				-particle.size / 2,
				-particle.size / 2,
				particle.size,
				particle.size
			)
			context.restore()
		}
	}

	function resize() {
		const width = stage.clientWidth,
			height = stage.clientHeight
		const scale = Math.min(window.devicePixelRatio || 1, 2)
		canvas.width = Math.round(width * scale)
		canvas.height = Math.round(height * scale)
		context.setTransform(scale, 0, 0, scale, 0, 0)
		pile = createPile(width, height)
		draw()
	}
	function tick(now) {
		elapsed = motion.matches ? duration : Math.min(duration, now - start)
		draw()
		if (elapsed < duration) frame = requestAnimationFrame(tick)
		else {
			message.hidden = false
			// Stop the background aurora once the pile covers it.
			stage.querySelector('.aurora').hidden = true
			motion.removeEventListener('change', onMotionChange)
		}
	}
	function onMotionChange() {
		if (motion.matches) {
			cancelAnimationFrame(frame)
			tick(performance.now())
		}
	}
	resize()
	new ResizeObserver(resize).observe(stage)
	motion.addEventListener('change', onMotionChange)
	tick(start)
}
