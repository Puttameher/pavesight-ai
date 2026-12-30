import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, Download, Film } from 'lucide-react'
import { getAnnotatedVideoUrl, getPreviewUrl } from '../api/client'
import type { InspectionSummary } from '../types'

interface AnnotatedVideoPlayerProps {
  inspection: InspectionSummary
}

export function AnnotatedVideoPlayer({ inspection }: AnnotatedVideoPlayerProps) {
  const [videoFailed, setVideoFailed] = useState(false)
  const [previewFailed, setPreviewFailed] = useState(false)

  useEffect(() => {
    setVideoFailed(false)
    setPreviewFailed(false)
  }, [inspection.id, inspection.annotated_video_available, inspection.completed_at])

  const hasPreviewCandidate =
    inspection.annotated_video_available || inspection.frames_processed > 0
  const videoUrl = getAnnotatedVideoUrl(inspection.id)
  const previewUrl = getPreviewUrl(
    inspection.id,
    inspection.completed_at ?? inspection.frames_processed,
  )

  if (inspection.annotated_video_available && !videoFailed) {
    return (
      <div className="relative h-full w-full bg-[#090b1f]">
        <video
          key={`${inspection.id}-${inspection.completed_at ?? 'done'}`}
          controls
          playsInline
          preload="metadata"
          poster={previewFailed ? undefined : previewUrl}
          onError={() => setVideoFailed(true)}
          className="h-full w-full bg-[#090b1f] object-contain"
        >
          <source src={videoUrl} type="video/mp4" />
          Your browser cannot play this video codec directly.
        </video>
      </div>
    )
  }

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#090b1f] text-[#f2f3f8]">
      {hasPreviewCandidate && !previewFailed && (
        <img
          src={previewUrl}
          alt={`Preview frame for ${inspection.source_name}`}
          onError={() => setPreviewFailed(true)}
          className="absolute inset-0 h-full w-full object-contain opacity-25"
        />
      )}

      <div className="relative z-10 mx-4 max-w-md rounded-[2px] border border-white/25 bg-[#090b1f]/90 p-5 text-center backdrop-blur-md">
        <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-[2px] border border-white/20 bg-white/5">
          {inspection.annotated_video_available ? (
            <AlertTriangle className="h-4 w-4 text-[#f2b44f]" />
          ) : (
            <Film className="h-4 w-4 text-[#b4badd]" />
          )}
        </div>

        <p className="mt-3 font-display text-[20px] font-normal tracking-[-0.01em] text-white uppercase">
          {inspection.annotated_video_available
            ? 'Inline playback unsupported'
            : 'No annotated MP4 available'}
        </p>

        <p className="mt-1.5 text-[12px] leading-relaxed text-[#b4badd]">
          {inspection.annotated_video_available
            ? 'Your browser cannot play this recorded video format inline. Download the MP4 file to watch it in your media player.'
            : inspection.error_message
              ? inspection.error_message
              : 'This inspection ended before an annotated video file could be finalized.'}
        </p>

        {inspection.annotated_video_available && (
          <motion.a
            href={getAnnotatedVideoUrl(inspection.id, true)}
            whileTap={{ scale: 0.97 }}
            className="btn-cobalt mt-4 h-8.5 px-4 font-mono text-[10.5px] tracking-[0.07em] uppercase"
          >
            <Download className="h-3.5 w-3.5" />
            Download MP4
          </motion.a>
        )}
      </div>
    </div>
  )
}
