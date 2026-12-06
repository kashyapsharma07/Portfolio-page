import { useEffect, useRef } from 'react'

/**
 * ParticlePortrait
 * Renders the original profile photo inside a framed canvas that:
 * 1. Forms out of scattered particles when the page loads/reloads (after preloader readiness).
 * 2. Smoothly dissolves back into drifting particles that fade out as the user scrolls down.
 * 3. Re-assembles cleanly when scrolling back to the top, with subtle mouse repulsion on hover.
 */
export default function ParticlePortrait({ ready = true, src = '/profile_pic.jpeg' }) {
  const canvasRef = useRef(null)
  const readyRef = useRef(ready)
  const readyTimeRef = useRef(ready ? performance.now() : 0)

  useEffect(() => {
    readyRef.current = ready
    if (ready && !readyTimeRef.current) {
      readyTimeRef.current = performance.now()
    }
  }, [ready])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let disposed = false

    // 4:5 portrait frame matching SpotlightCard inner aspect-[4/5]
    const logicalW = 320
    const logicalH = 400
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = logicalW * dpr
    canvas.height = logicalH * dpr

    const mouse = { x: -9999, y: -9999, active: false }
    let particles = []
    let framedSource = null
    let imgLoadTime = 0
    let currentScrollT = 0

    const smoothstep = (edge0, edge1, x) => {
      const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
      return t * t * (3 - 2 * t)
    }

    const img = new Image()
    img.src = src
    img.onload = () => {
      if (disposed) return
      imgLoadTime = performance.now()

      // Cover-fit 4:5 with 65% vertical anchor (trims excess top wall while keeping full head & blazer)
      const off = document.createElement('canvas')
      off.width = logicalW
      off.height = logicalH
      const octx = off.getContext('2d')

      const scale = Math.max(logicalW / img.width, logicalH / img.height)
      const dw = img.width * scale
      const dh = img.height * scale
      const dx = (logicalW - dw) * 0.5
      const dy = (logicalH - dh) * 0.65
      octx.drawImage(img, dx, dy, dw, dh)

      framedSource = off

      // Sample image pixels into particles
      const data = octx.getImageData(0, 0, logicalW, logicalH).data
      const step = window.innerWidth < 768 ? 5 : 4
      const cx = logicalW / 2
      const cy = logicalH / 2
      const sampled = []

      for (let py = 0; py < logicalH; py += step) {
        for (let px = 0; px < logicalW; px += step) {
          const idx = (py * logicalW + px) * 4
          const r = data[idx]
          const g = data[idx + 1]
          const b = data[idx + 2]
          const a = data[idx + 3]
          if (a < 20) continue

          // Origin scatter position inside the frame
          const angle = Math.atan2(py - cy, px - cx) + (Math.random() - 0.5) * 1.6
          const spread = 35 + Math.random() * 110
          const ox = Math.max(4, Math.min(logicalW - 4, px + Math.cos(angle) * spread))
          const oy = Math.max(4, Math.min(logicalH - 4, py + Math.sin(angle) * spread))

          // Scroll dispersion vector: upward & outward drift
          const scrollAngle = Math.atan2(py - cy, px - cx) + (Math.random() - 0.5) * 0.9
          const scrollDist = 30 + Math.random() * 95
          const sx = Math.cos(scrollAngle) * scrollDist
          const sy = Math.sin(scrollAngle) * scrollDist - (25 + Math.random() * 60)

          sampled.push({
            tx: px,
            ty: py,
            ox,
            oy,
            sx,
            sy,
            x: ox,
            y: oy,
            r,
            g,
            b,
            a: a / 255,
            size: step === 4 ? (Math.random() < 0.25 ? 2.9 : 2.3) : 3.0,
            delay: Math.random() * 0.32,
            emberMix: Math.random() < 0.14 ? 1 : 0,
            phase: Math.random() * Math.PI * 2,
          })
        }
      }
      particles = sampled
    }

    const onPointerMove = (e) => {
      const rect = canvas.getBoundingClientRect()
      mouse.x = ((e.clientX - rect.left) / rect.width) * logicalW
      mouse.y = ((e.clientY - rect.top) / rect.height) * logicalH
      mouse.active = true
    }

    const onPointerLeave = () => {
      mouse.active = false
    }

    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerleave', onPointerLeave)

    const render = (now) => {
      if (disposed) return

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, logicalW, logicalH)

      const heroH = Math.max(window.innerHeight * 0.65, 420)
      const targetScrollT = Math.max(0, Math.min(1, window.scrollY / heroH))
      currentScrollT += (targetScrollT - currentScrollT) * (reducedMotion ? 1 : 0.16)

      if (framedSource && particles.length > 0) {
        if (reducedMotion) {
          const alpha = Math.max(0, 1 - currentScrollT)
          if (alpha > 0.01) {
            ctx.globalAlpha = alpha
            ctx.drawImage(framedSource, 0, 0, logicalW, logicalH)
            ctx.globalAlpha = 1
          }
          raf = requestAnimationFrame(render)
          return
        }

        let globalT = 0
        if (readyRef.current && readyTimeRef.current) {
          const startTime = Math.max(readyTimeRef.current, imgLoadTime)
          const elapsed = Math.max(0, now - startTime - 180)
          globalT = Math.min(1, elapsed / 1700)
        }

        const scatterT = smoothstep(0.02, 0.95, currentScrollT)
        const globalFade = Math.max(0, 1 - smoothstep(0.18, 0.98, currentScrollT))

        // Crisp original image fades in once particles settle, and breaks back into particles on scroll
        const assembleImgAlpha = smoothstep(0.7, 0.98, globalT)
        const scrollImgFade = 1 - smoothstep(0.01, 0.22, currentScrollT)
        const imgAlpha = assembleImgAlpha * scrollImgFade * globalFade

        if (imgAlpha > 0.01) {
          ctx.globalAlpha = imgAlpha
          ctx.drawImage(framedSource, 0, 0, logicalW, logicalH)
          ctx.globalAlpha = 1
        }

        const particleIntensity = Math.max(
          1 - smoothstep(0.76, 1.0, globalT) * 0.78,
          smoothstep(0.01, 0.18, currentScrollT)
        ) * globalFade

        if (particleIntensity > 0.01) {
          const timeSec = now * 0.001
          for (let i = 0; i < particles.length; i++) {
            const p = particles[i]

            const localT = Math.max(0, Math.min(1, (globalT - p.delay) / (1 - p.delay)))
            const easeArrive = 1 - Math.pow(1 - localT, 3)

            let bx = p.ox + (p.tx - p.ox) * easeArrive
            let by = p.oy + (p.ty - p.oy) * easeArrive

            if (localT < 1) {
              const floatAmp = (1 - easeArrive) * 4
              bx += Math.sin(timeSec * 1.8 + p.phase) * floatAmp
              by += Math.cos(timeSec * 1.5 + p.phase) * floatAmp
            }

            if (scatterT > 0.001) {
              bx += p.sx * scatterT
              by += p.sy * scatterT
            }

            if (mouse.active && localT > 0.85 && scatterT < 0.3) {
              const dx = bx - mouse.x
              const dy = by - mouse.y
              const distSq = dx * dx + dy * dy
              const radius = 54
              if (distSq < radius * radius && distSq > 0.01) {
                const dist = Math.sqrt(distSq)
                const push = (1 - dist / radius) * 12
                bx += (dx / dist) * push
                by += (dy / dist) * push
              }
            }

            p.x += (bx - p.x) * 0.24
            p.y += (by - p.y) * 0.24

            const emberBlend = p.emberMix * (1 - easeArrive * 0.9)
            const r = Math.round(p.r + (255 - p.r) * emberBlend)
            const g = Math.round(p.g + (77 - p.g) * emberBlend)
            const b = Math.round(p.b + (46 - p.b) * emberBlend)

            const arrivalAlpha = 0.25 + 0.75 * easeArrive
            const alpha = p.a * arrivalAlpha * particleIntensity

            if (alpha > 0.02) {
              ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`
              const sz = p.size * (1 + scatterT * 0.35)
              ctx.fillRect(p.x - sz * 0.5, p.y - sz * 0.5, sz, sz)
            }
          }
        }
      }

      raf = requestAnimationFrame(render)
    }

    raf = requestAnimationFrame(render)

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerleave', onPointerLeave)
    }
  }, [src])

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label="Kashyap Sharma, Full-stack developer and AI engineer"
      className="w-full h-full block select-none touch-pan-y brightness-[0.94] contrast-[1.04] saturate-[0.9] group-hover:saturate-100 transition duration-500"
    />
  )
}
