import { useState } from 'react'
import { motion } from 'framer-motion'
import { AlertCircle, Check, CheckCircle2, Copy, RefreshCw, Terminal } from 'lucide-react'
import { ApiError } from '../api/client'
import { ModelStatusBadge } from '../components/StatusBadge'
import type { HealthResponse } from '../types'
import { getClassColor } from '../utils/format'

interface ModelStatusPageProps {
  health: HealthResponse | null
  apiOffline: boolean
  onReloadModel: () => Promise<void>
}

function CommandBlock({ command }: { command: string }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    if (!navigator.clipboard) return
    navigator.clipboard
      .writeText(command)
      .then(() => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1800)
      })
      .catch(() => {
        // Ignore clipboard errors in restricted contexts
      })
  }

  return (
    <div className="group flex items-start gap-2 rounded-[4px] border border-white/[0.08] bg-[#07090B] py-2 pr-2 pl-3">
      <pre className="min-w-0 flex-1 overflow-x-auto font-mono text-[11px] leading-relaxed text-[#EEF2F6]">
        <code>{command}</code>
      </pre>
      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy command"
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] border border-white/[0.09] bg-[#13181E] text-[#8E9AA6] opacity-80 transition-[color,background-color,border-color,opacity] group-hover:opacity-100 hover:border-white/[0.16] hover:text-[#EEF2F6]"
      >
        {copied ? (
          <Check className="h-3 w-3 text-[#5DD389]" />
        ) : (
          <Copy className="h-3 w-3" />
        )}
      </button>
    </div>
  )
}

export function ModelStatusPage({
  health,
  apiOffline,
  onReloadModel,
}: ModelStatusPageProps) {
  const [reloading, setReloading] = useState(false)
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; message: string } | null>(null)

  const model = health?.model ?? null
  const system = health?.system ?? null
  const hasActiveRun = Boolean(health?.active_inspection_id)

  const handleReload = async () => {
    setFeedback(null)
    setReloading(true)
    try {
      await onReloadModel()
      setFeedback({
        kind: 'ok',
        message: 'Model status refreshed from backend.',
      })
    } catch (err) {
      setFeedback({
        kind: 'error',
        message:
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Failed to reload model weights.',
      })
    } finally {
      setReloading(false)
    }
  }

  const supportedEntries = model ? Object.entries(model.supported_classes) : []
  const expectedEntries = model ? Object.entries(model.expected_classes) : []
  const supportedNamesSet = new Set(supportedEntries.map(([, name]) => name.toUpperCase()))

  return (
    <div className="space-y-3.5">
      {/* Hero diagnostic strip with subtle ambient radial sheen */}
      <section className="panel-frame relative overflow-hidden px-5 py-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(520px circle at 92% -10%, rgba(198,241,53,0.08), transparent 62%), radial-gradient(460px circle at 8% 120%, rgba(94,200,216,0.08), transparent 60%)',
          }}
        />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[18px] font-semibold tracking-[-0.02em] text-[#EEF2F6]">
                Model Status
              </h1>
              {model && <ModelStatusBadge status={model.status} />}
            </div>
            <p className="mt-0.5 text-[12px] text-[#8E9AA6]">
              Live checkpoint diagnostics, compute device state, class compatibility, and setup
              guide.
            </p>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={handleReload}
            disabled={reloading || apiOffline || hasActiveRun}
            title={hasActiveRun ? 'Stop the active inspection before reloading weights' : undefined}
            className="inline-flex h-8.5 items-center gap-1.5 rounded-[4px] bg-[#C6F135] px-3.5 text-[12px] font-semibold text-[#07090B] transition-colors hover:bg-[#9DC124] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reloading ? 'animate-spin' : ''}`} />
            {reloading ? 'Reloading...' : 'Reload model'}
          </motion.button>
        </div>
      </section>

      {hasActiveRun && (
        <div className="glass-dock relative flex items-center gap-2 overflow-hidden rounded-[5px] py-2 pr-3.5 pl-4 text-[11.5px] text-[#5EC8D8]">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] bg-[#5EC8D8]"
          />
          Model reload is paused while an inspection is actively processing frames.
        </div>
      )}

      {feedback && (
        <div
          className={`glass-dock relative flex items-center gap-2 overflow-hidden rounded-[5px] py-2 pr-3.5 pl-4 text-[12px] ${
            feedback.kind === 'ok' ? 'text-[#5DD389]' : 'text-[#EB5757]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] ${
              feedback.kind === 'ok' ? 'bg-[#5DD389]' : 'bg-[#EB5757]'
            }`}
          />
          {feedback.kind === 'ok' ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {model?.error_message && (
        <div className="glass-dock relative flex items-start gap-2.5 overflow-hidden rounded-[5px] py-2.5 pr-3.5 pl-4 text-[12px]">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] bg-[#E5B84B]"
          />
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E5B84B]" />
          <div>
            <div className="font-mono text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#E5B84B]">
              Checkpoint diagnostic
            </div>
            <p className="mt-0.5 text-[#8E9AA6]">{model.error_message}</p>
          </div>
        </div>
      )}

      {/* Diagnostics grid */}
      <div className="grid gap-3.5 lg:grid-cols-12 lg:items-stretch">
        <section className="panel-frame flex flex-col overflow-hidden lg:col-span-8">
          <div className="border-b border-white/[0.07] px-4 py-2.5">
            <h2 className="text-[12.5px] font-semibold tracking-[-0.01em] text-[#EEF2F6]">
              Checkpoint &amp; inference
            </h2>
          </div>
          {!model ? (
            <div className="px-4 py-10 text-center font-mono text-[12px] text-[#5A6672]">
              {apiOffline ? 'Backend offline.' : 'Loading diagnostics...'}
            </div>
          ) : (
            <dl className="divide-y divide-white/[0.06] text-[12px]">
              {[
                { label: 'Checkpoint filename', value: model.checkpoint_filename, mono: true },
                { label: 'Configured path', value: model.configured_path, mono: true },
                { label: 'Resolved path', value: model.resolved_path, mono: true },
                {
                  label: 'File exists / Loaded',
                  value: `${model.exists ? 'Yes' : 'No'} / ${model.loaded ? 'Yes' : 'No'}`,
                  mono: true,
                },
                {
                  label: 'Compute device',
                  value: model.device_label,
                },
                {
                  label: 'Default tracker',
                  value: `${model.tracker} → ${model.tracker_resolved}`,
                  mono: true,
                },
                {
                  label: 'Inference defaults',
                  value: `conf ${model.confidence_threshold.toFixed(2)} · imgsz ${model.inference_image_size} · sample ${model.frame_sample_fps} fps`,
                  mono: true,
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="grid gap-1 px-4 py-2.5 sm:grid-cols-3 sm:items-center sm:gap-4"
                >
                  <dt className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#5A6672]">
                    {row.label}
                  </dt>
                  <dd
                    className={`break-all text-[#EEF2F6] sm:col-span-2 ${
                      row.mono ? 'font-mono text-[11.5px] tabular-nums' : 'text-[12px]'
                    }`}
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        <section className="panel-frame flex flex-col overflow-hidden lg:col-span-4">
          <div className="border-b border-white/[0.07] px-4 py-2.5">
            <h2 className="text-[12.5px] font-semibold tracking-[-0.01em] text-[#EEF2F6]">
              Runtime environment
            </h2>
          </div>
          {!system ? (
            <div className="px-4 py-10 text-center font-mono text-[12px] text-[#5A6672]">
              {apiOffline ? 'Backend offline.' : 'Loading environment versions...'}
            </div>
          ) : (
            <dl className="divide-y divide-white/[0.06] text-[12px]">
              {[
                { label: 'Python', value: system.python_version },
                { label: 'PyTorch', value: system.torch_version ?? 'Not installed' },
                { label: 'Ultralytics', value: system.ultralytics_version ?? 'Not installed' },
                { label: 'OpenCV', value: system.opencv_version ?? 'Not installed' },
                {
                  label: 'Database backend',
                  value: system.database_backend ?? 'sqlite',
                },
                {
                  label: 'Upload limit',
                  value: health ? `${health.storage.max_upload_mb} MB` : '—',
                },
                {
                  label: 'Allowed formats',
                  value: health ? health.storage.allowed_extensions.join(', ') : '—',
                },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-4 px-4 py-2.5">
                  <dt className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#7C8894]">
                    {row.label}
                  </dt>
                  <dd className="font-mono text-[11.5px] text-[#EEF2F6] tabular-nums">{row.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      </div>

      {/* Supported vs expected classes */}
      <div className="grid gap-3.5 lg:grid-cols-2">
        <section className="panel-frame overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5">
            <h2 className="text-[12.5px] font-semibold tracking-[-0.01em] text-[#EEF2F6]">
              Expected RDD2022 classes
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-[#5A6672]">
              Target schema
            </span>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {expectedEntries.length === 0 ? (
              <div className="px-4 py-6 text-[12px] text-[#5A6672]">
                Waiting for backend schema...
              </div>
            ) : (
              expectedEntries.map(([code, name]) => {
                const matched = supportedNamesSet.has(code.toUpperCase())
                return (
                  <div
                    key={code}
                    className="flex items-center justify-between gap-3 px-4 py-2 text-[12px] transition-colors hover:bg-white/[0.02]"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2 w-2 rounded-[2px]"
                        style={{ backgroundColor: getClassColor(code) }}
                      />
                      <span className="font-mono text-[11.5px] font-medium text-[#EEF2F6]">
                        {code}
                      </span>
                      <span className="text-[#8E9AA6]">{name}</span>
                    </div>
                    <span
                      className={`font-mono text-[10.5px] uppercase tracking-[0.06em] ${
                        matched ? 'text-[#5DD389]' : 'text-[#5A6672]'
                      }`}
                    >
                      {matched ? 'Present' : 'Missing'}
                    </span>
                  </div>
                )
              })
            )}
          </div>
        </section>

        <section className="panel-frame overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5">
            <h2 className="text-[12.5px] font-semibold tracking-[-0.01em] text-[#EEF2F6]">
              Checkpoint classes (loaded)
            </h2>
            <span className="font-mono text-[10.5px] text-[#5A6672] tabular-nums">
              {supportedEntries.length} class{supportedEntries.length === 1 ? '' : 'es'}
            </span>
          </div>
          {supportedEntries.length === 0 ? (
            <div className="px-4 py-8 text-center text-[12px] text-[#5A6672]">
              No checkpoint classes loaded yet.
            </div>
          ) : (
            <div className="max-h-[260px] divide-y divide-white/[0.06] overflow-y-auto">
              {supportedEntries.map(([idx, name]) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-3 px-4 py-2 text-[12px] transition-colors hover:bg-white/[0.02]"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-2 w-2 rounded-[2px]"
                      style={{ backgroundColor: getClassColor(name) }}
                    />
                    <span className="font-mono text-[10.5px] text-[#5A6672]">id {idx}</span>
                    <span className="font-mono text-[11.5px] font-medium text-[#EEF2F6]">
                      {name}
                    </span>
                  </div>
                  <span className="text-[11.5px] text-[#8E9AA6]">
                    {model?.class_display_names[name] ?? name}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Windows setup guide */}
      <section className="panel-frame overflow-hidden">
        <div className="flex items-center gap-2 border-b border-white/[0.07] px-4 py-2.5">
          <Terminal className="h-3.5 w-3.5 text-[#C6F135]" />
          <h2 className="text-[12.5px] font-semibold tracking-[-0.01em] text-[#EEF2F6]">
            Windows setup guide — RDD2022 road damage weights
          </h2>
        </div>

        <div className="space-y-4 p-4 text-[12px] text-[#8E9AA6]">
          {model?.setup_instructions && (
            <p className="rounded-[4px] border border-white/[0.07] bg-[#13181E]/60 px-3.5 py-2.5 leading-relaxed text-[#EEF2F6]/90">
              {model.setup_instructions}
            </p>
          )}

          <div className="space-y-1">
            <h3 className="text-[12px] font-semibold text-[#EEF2F6]">
              Why generic COCO checkpoints (e.g. yolo11n.pt) are rejected
            </h3>
            <p className="leading-relaxed">
              Standard pretrained YOLO weights detect everyday objects such as cars, people, and
              traffic lights — not pavement cracks or potholes. PaveSight AI inspects checkpoint
              class names on load and rejects incompatible weights rather than running misleading or
              fabricated road-damage detections.
            </p>
          </div>

          {/* Option A: Quick start pretrained checkpoint */}
          <div className="space-y-2 rounded-[5px] border border-white/[0.07] bg-[#13181E]/40 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[12px] font-semibold text-[#EEF2F6]">
                Option A — Quick-start pretrained checkpoint (Solenvo/yolo11n-rdd2022)
              </h3>
              <span className="rounded-[3px] border border-[#C6F135]/30 bg-[#C6F135]/10 px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] text-[#C6F135]">
                AGPL-3.0 · D00 / D10 / D20 / D40
              </span>
            </div>
            <p className="text-[11.5px] text-[#8E9AA6]">
              Download the checksum-verified RDD2022 YOLO11n weights into{' '}
              <code className="rounded-[3px] bg-[#07090B] px-1.5 py-0.5 font-mono text-[11px] text-[#EEF2F6]">
                backend\models\best.pt
              </code>{' '}
              using PowerShell:
            </p>
            <CommandBlock command='curl.exe -fL "https://huggingface.co/Solenvo/yolo11n-rdd2022/resolve/main/yolo11n-rdd2022.pt" -o "d:\youtube\pavesight.ai\backend\models\best.pt"' />
            <p className="text-[11.5px] text-[#8E9AA6]">Verify the SHA-256 digest:</p>
            <CommandBlock command='Get-FileHash "d:\youtube\pavesight.ai\backend\models\best.pt" -Algorithm SHA256' />
            <p className="font-mono text-[10.5px] text-[#5A6672] break-all">
              Expected SHA-256:{' '}
              <span className="text-[#5EC8D8]">
                D262EA5C4F834CC39E3FCAF6C63B5C00012AA69B48B1F2B5D4FCEF561162A598
              </span>
            </p>
          </div>

          {/* Option B: Fine-tune on RDD2022 China Drone */}
          <div className="space-y-2.5 rounded-[5px] border border-white/[0.07] bg-[#13181E]/40 p-3.5">
            <h3 className="text-[12px] font-semibold text-[#EEF2F6]">
              Option B — Fine-tune on RDD2022 China Drone
            </h3>

            <div>
              <p className="mb-1.5 text-[11.5px] font-medium text-[#EEF2F6]">
                1. Convert Pascal VOC XML annotations to YOLO labels (PowerShell)
              </p>
              <CommandBlock command="backend\.venv\Scripts\python.exe backend\scripts\convert_voc_to_yolo.py --source-dir datasets\RDD2022\China_Drone\train --output-dir datasets\rdd2022_china_drone_yolo --val-ratio 0.2 --seed 42" />
            </div>

            <div>
              <p className="mb-1.5 text-[11.5px] font-medium text-[#EEF2F6]">
                2. Fine-tune road-damage model (GPU recommended; copies best.pt directly)
              </p>
              <CommandBlock command="backend\.venv\Scripts\python.exe backend\scripts\train_rdd2022.py --data datasets\rdd2022_china_drone_yolo\data.yaml --base-model yolo11n.pt --epochs 50 --imgsz 640 --batch 16 --install-best-to backend\models\best.pt" />
            </div>
          </div>

          <p className="leading-relaxed">
            Ensure weights are saved at{' '}
            <code className="rounded-[3px] bg-[#13181E] px-1.5 py-0.5 font-mono text-[11px] text-[#C6F135]">
              backend\models\best.pt
            </code>{' '}
            (or update{' '}
            <code className="rounded-[3px] bg-[#13181E] px-1.5 py-0.5 font-mono text-[11px] text-[#EEF2F6]">
              MODEL_PATH
            </code>{' '}
            in{' '}
            <code className="rounded-[3px] bg-[#13181E] px-1.5 py-0.5 font-mono text-[11px] text-[#EEF2F6]">
              backend\.env
            </code>
            ), then click <strong className="font-medium text-[#EEF2F6]">Reload model</strong>{' '}
            above.
          </p>
        </div>
      </section>
    </div>
  )
}
