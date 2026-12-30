import { useEffect, useRef, useState } from 'react'
import { getInspectionOverlay } from '../api/client'
import type { InspectionDetail, LiveOverlayFrame } from '../types'
import { isInspectionActive } from '../utils/format'

interface SmoothLiveOverlayProps {
  inspection: InspectionDetail
  localVideoUrl: string
  onPlaybackError?: () => void
}

const BOX_COLORS_HEX: Record<string, string> = {
  D00: '#4CB5C3',
  D10: '#E5B84B',
  D20: '#E6834D',
  D40: '#E05252',
  D50: '#C6F135',
}

function getBoxColor(className: string): string {
  const upper = className.trim().toUpperCase()
  if (BOX_COLORS_HEX[upper]) return BOX_COLORS_HEX[upper]
  const lower = className.trim().toLowerCase()
  if (lower.includes('pothole')) return BOX_COLORS_HEX.D40
  if (lower.includes('alligator')) return BOX_COLORS_HEX.D20
  if (lower.includes('transverse')) return BOX_COLORS_HEX.D10
  if (lower.includes('longitudinal')) return BOX_COLORS_HEX.D00
  return '#6B85FF'
}

function findNearestFrame(
  frames: LiveOverlayFrame[],
  targetTime: number,
  maxDeltaSeconds = 0.45,
): LiveOverlayFrame | null {
  if (frames.length === 0) return null
  let lo = 0
  let hi = frames.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (frames[mid].timestamp_seconds < targetTime) {
      lo = mid + 1
    } else {
      hi = mid
    }
  }
  let best = frames[lo]
  let bestDiff = Math.abs(best.timestamp_seconds - targetTime)
  if (lo > 0) {
    const prev = frames[lo - 1]
    const prevDiff = Math.abs(prev.timestamp_seconds - targetTime)
    if (prevDiff < bestDiff) {
      best = prev
      bestDiff = prevDiff
    }
  }
  return bestDiff <= maxDeltaSeconds ? best : null
}

function formatClock(seconds: number): string {
  const safe = Math.max(0, seconds)
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`
}

export function SmoothLiveOverlay({
  inspection,
  localVideoUrl,
  onPlaybackError,
}: SmoothLiveOverlayProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const framesRef = useRef<LiveOverlayFrame[]>([])
  const lastFrameRef = useRef<number>(-1)
  const dimsRef = useRef<{ w: number; h: number }>({
    w: inspection.video_width ?? 0,
    h: inspection.video_height ?? 0,
  })
  const scannedUntilRef = useRef<number>(0)

  const [scannedUntil, setScannedUntil] = useState(0)
  const [cachedFrameCount, setCachedFrameCount] = useState(0)
  const [videoDuration, setVideoDuration] = useState(0)
  const [currentBoxCount, setCurrentBoxCount] = useState<number | null>(null)

  useEffect(() => {
    framesRef.current = []
    lastFrameRef.current = -1
    scannedUntilRef.current = 0
    dimsRef.current = {
      w: inspection.video_width ?? 0,
      h: inspection.video_height ?? 0,
    }
    setScannedUntil(0)
    setCachedFrameCount(0)
    setCurrentBoxCount(null)
  }, [inspection.id])

  useEffect(() => {
    if (inspection.video_width && inspection.video_height && dimsRef.current.w === 0) {
      dimsRef.current = { w: inspection.video_width, h: inspection.video_height }
    }
  }, [inspection.video_width, inspection.video_height])

  // Incremental zero-DB-query overlay polling while inspection runs.
  useEffect(() => {
    let cancelled = false
    let inFlight = false
    const active = isInspectionActive(inspection.status)

    const pullOverlay = async () => {
      if (inFlight || cancelled) return
      inFlight = true
      try {
        const res = await getInspectionOverlay(inspection.id, lastFrameRef.current)
        if (cancelled) return
        if (res.video_width && res.video_height) {
          dimsRef.current = { w: res.video_width, h: res.video_height }
        }
        if (res.scanned_until_seconds > scannedUntilRef.current) {
          scannedUntilRef.current = res.scanned_until_seconds
          setScannedUntil(res.scanned_until_seconds)
        }
        if (res.frames.length > 0) {
          const next = framesRef.current
          for (const frame of res.frames) {
            if (frame.frame_number > lastFrameRef.current) {
              lastFrameRef.current = frame.frame_number
              next.push(frame)
            }
          }
          setCachedFrameCount(next.length)
        }
      } catch {
        // Ignore transient network hiccups during live polling.
      } finally {
        inFlight = false
      }
    }

    void pullOverlay()
    if (!active) return () => { cancelled = true }

    const timer = window.setInterval(() => {
      void pullOverlay()
    }, 450)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [inspection.id, inspection.status])

  // Synced 60fps canvas overlay loop locked to native <video>.currentTime.
  useEffect(() => {
    let rafId = 0
    let lastCountReported: number | null = null

    const draw = () => {
      const video = videoRef.current
      const canvas = canvasRef.current
      const container = containerRef.current
      if (!video || !canvas || !container) {
        rafId = window.requestAnimationFrame(draw)
        return
      }

      const cssW = container.clientWidth
      const cssH = container.clientHeight
      if (cssW <= 0 || cssH <= 0) {
        rafId = window.requestAnimationFrame(draw)
        return
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const targetW = Math.round(cssW * dpr)
      const targetH = Math.round(cssH * dpr)
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW
        canvas.height = targetH
      }

      const ctx = canvas.getContext('2d')
      if (!ctx) {
        rafId = window.requestAnimationFrame(draw)
        return
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, cssW, cssH)

      const natW = video.videoWidth || dimsRef.current.w
      const natH = video.videoHeight || dimsRef.current.h
      const srcW = dimsRef.current.w || natW
      const srcH = dimsRef.current.h || natH
      if (natW > 0 && natH > 0 && srcW > 0 && srcH > 0) {
        const videoAspect = natW / natH
        const boxAspect = cssW / cssH
        let drawW = cssW
        let drawH = cssH
        let offsetX = 0
        let offsetY = 0
        if (videoAspect > boxAspect) {
          drawH = cssW / videoAspect
          offsetY = (cssH - drawH) / 2
        } else {
          drawW = cssH * videoAspect
          offsetX = (cssW - drawW) / 2
        }

        const scaleX = drawW / srcW
        const scaleY = drawH / srcH

        const nearest = findNearestFrame(framesRef.current, video.currentTime, 0.45)
        const count = nearest ? nearest.detections.length : null
        if (count !== lastCountReported) {
          lastCountReported = count
          setCurrentBoxCount(count)
        }

        if (nearest && nearest.detections.length > 0) {
          ctx.lineWidth = Math.max(2, Math.round(Math.min(drawW, drawH) / 300))
          ctx.font = `600 ${Math.max(11, Math.min(13, Math.round(drawW / 70)))}px ui-monospace, SFMono-Regular, Menlo, monospace`
          ctx.textBaseline = 'top'

          for (const det of nearest.detections) {
            const x1 = offsetX + det.x1 * scaleX
            const y1 = offsetY + det.y1 * scaleY
            const x2 = offsetX + det.x2 * scaleX
            const y2 = offsetY + det.y2 * scaleY
            const bw = Math.max(2, x2 - x1)
            const bh = Math.max(2, y2 - y1)
            const color = getBoxColor(det.class_name)

            ctx.strokeStyle = color
            ctx.strokeRect(x1, y1, bw, bh)

            const track = det.track_id !== null ? ` #${det.track_id}` : ''
            const label = `${det.display_name || det.class_name}${track} ${Math.round(det.confidence * 100)}%`
            const metrics = ctx.measureText(label)
            const padX = 5
            const padY = 3
            const pillW = Math.min(drawW, metrics.width + padX * 2)
            const pillH = Math.max(17, Math.round(drawW / 70) + padY * 2)
            const pillY = y1 - pillH >= offsetY ? y1 - pillH : y1

            ctx.fillStyle = color
            ctx.fillRect(x1, pillY, pillW, pillH)
            ctx.fillStyle = '#0E1114'
            ctx.fillText(label, x1 + padX, pillY + padY)
          }
        }
      }

      rafId = window.requestAnimationFrame(draw)
    }

    rafId = window.requestAnimationFrame(draw)
    return () => window.cancelAnimationFrame(rafId)
  }, [inspection.id])

  const scanPct =
    videoDuration > 0 ? Math.max(0, Math.min(100, (scannedUntil / videoDuration) * 100)) : 0

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-[#090b1f]">
      <video
        ref={videoRef}
        src={localVideoUrl}
        autoPlay
        muted
        loop
        playsInline
        controls
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration
          if (Number.isFinite(d) && d > 0) setVideoDuration(d)
        }}
        onError={() => onPlaybackError?.()}
        className="h-full w-full object-contain"
      />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Compact live overlay status pill */}
      <div className="pointer-events-none absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#7d96ff]/50 bg-[#090b1f]/85 px-2 py-1 font-mono text-[9.5px] font-semibold tracking-[0.07em] text-white uppercase backdrop-blur-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-[#6b85ff] animate-pulse" />
          Smooth Preview · AI Synced
        </span>
        {cachedFrameCount > 0 && (
          <span className="rounded-[2px] border border-white/20 bg-[#090b1f]/80 px-2 py-1 font-mono text-[9.5px] text-[#dbe2ff] tabular-nums backdrop-blur-sm">
            AI scanned to {formatClock(scannedUntil)}
            {videoDuration > 0 ? ` / ${formatClock(videoDuration)}` : ''}
            {currentBoxCount !== null ? ` · ${currentBoxCount} here` : ' · scanning this section'}
          </span>
        )}
      </div>

      {/* Thin scan-cursor bar just above controls */}
      {videoDuration > 0 && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[3px] bg-white/15">
          <div
            className="h-full bg-[#6b85ff] transition-[width] duration-300"
            style={{ width: `${scanPct}%` }}
          />
        </div>
      )}
    </div>
  )
}
