import { useState } from 'react'
import { motion } from 'framer-motion'
import { AlertCircle, Check, CheckCircle2, Copy, RefreshCw, Terminal } from 'lucide-react'
import { ApiError } from '../api/client'
import { EmergingModelsDeck } from '../components/EmergingModelsDeck'
import { ModelStatusBadge } from '../components/StatusBadge'
import type { HealthResponse } from '../types'
import { getClassColor } from '../utils/format'

interface ModelStatusPageProps {
  health: HealthResponse | null
  apiOffline: boolean
  preferredTracker: string
  onTrackerChange: (tracker: string) => void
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
      .catch(() => {})
  }

  return (
    <div className="group flex items-start gap-2 rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] py-2 pr-2 pl-3">
      <pre className="min-w-0 flex-1 overflow-x-auto font-mono text-[11px] leading-relaxed text-[var(--ps-ink)]">
        <code>{command}</code>
      </pre>
      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy command"
        className="btn-outline-editorial h-6 w-6 shrink-0 p-0"
      >
        {copied ? (
          <Check className="h-3 w-3 text-[var(--ps-ok)]" />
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
  preferredTracker,
  onTrackerChange,
  onReloadModel,
}: ModelStatusPageProps) {
  const [reloading, setReloading] = useState(false)
  const [shellTab, setShellTab] = useState<'unix' | 'win'>('unix')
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
    <div>
      {/* Full-bleed Cobalt Model Lab Header */}
      <section className="ps-cobalt-band">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-end justify-between gap-4 px-4 py-8 sm:px-6 sm:py-10">
          <div>
            <p className="font-mono text-[10px] font-medium tracking-[0.12em] text-white/75 uppercase">
              // Diagnostics &amp; Emerging Model Lab
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <h1 className="display-title text-[40px] text-white sm:text-[52px]">
                Model Architecture
              </h1>
              {model && (
                <span className="rounded-[2px] border border-white/40 bg-white/12 px-2 py-0.5 font-mono text-[10px] font-medium tracking-[0.07em] text-white uppercase">
                  {model.status.replace('_', ' ')}
                </span>
              )}
            </div>
            <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-white/80">
              Inspect YOLO11n checkpoint compatibility, switch live tracking presets, verify
              compute runtime state, and grab setup commands.
            </p>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={handleReload}
            disabled={reloading || apiOffline || hasActiveRun}
            title={hasActiveRun ? 'Stop active inspection before reloading weights' : undefined}
            className="inline-flex h-9 items-center gap-2 rounded-[2px] bg-[#f4f4f8] px-4 font-mono text-[10.5px] font-semibold tracking-[0.08em] text-[#0000e0] uppercase transition-colors hover:bg-white disabled:opacity-45"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reloading ? 'animate-spin' : ''}`} />
            {reloading ? 'Reloading...' : 'Reload model'}
          </motion.button>
        </div>
      </section>

      <div className="mx-auto max-w-[1380px] space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        {hasActiveRun && (
          <div className="panel-sheet border-l-[3px] border-l-[var(--ps-cobalt)] px-4 py-2 font-mono text-[11px] text-[var(--ps-cobalt-ink)]">
            Model reload is paused while an inspection is actively processing frames.
          </div>
        )}

        {feedback && (
          <div
            className={`panel-sheet flex items-center gap-2 border-l-[3px] px-4 py-2.5 text-[12px] ${
              feedback.kind === 'ok'
                ? 'border-l-[var(--ps-ok)] text-[var(--ps-ok)]'
                : 'border-l-[var(--ps-err)] text-[var(--ps-err)]'
            }`}
          >
            {feedback.kind === 'ok' ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        {model?.error_message && (
          <div className="panel-sheet flex items-start gap-2.5 border-l-[3px] border-l-[var(--ps-warn)] px-4 py-3 text-[12px]">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ps-warn)]" />
            <div>
              <div className="font-mono text-[10px] font-semibold tracking-[0.08em] text-[var(--ps-warn)] uppercase">
                Checkpoint diagnostic
              </div>
              <p className="mt-0.5 text-[var(--ps-ink-secondary)]">{model.error_message}</p>
            </div>
          </div>
        )}

        {/* Interactive Emerging Stack Specimen Lab */}
        <EmergingModelsDeck
          model={model}
          activeTracker={preferredTracker}
          onSelectTracker={onTrackerChange}
          variant="sheet"
        />

        {/* Diagnostics grid */}
        <div className="grid gap-4 lg:grid-cols-12">
          <section className="panel-sheet flex flex-col overflow-hidden lg:col-span-8">
            <div className="flex items-center justify-between border-b border-[var(--ps-rule)] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-[18px] font-medium tracking-[-0.01em] text-[var(--ps-ink)] uppercase">
                  Checkpoint &amp; Inference
                </h2>
                {model && <ModelStatusBadge status={model.status} />}
              </div>
            </div>
            {!model ? (
              <div className="px-4 py-12 text-center font-mono text-[11.5px] text-[var(--ps-ink-muted)]">
                {apiOffline
                  ? 'Backend offline — start FastAPI to read live checkpoint diagnostics.'
                  : 'Loading diagnostics...'}
              </div>
            ) : (
              <dl className="text-[12px]">
                {[
                  { label: 'Checkpoint filename', value: model.checkpoint_filename, mono: true },
                  { label: 'Configured path', value: model.configured_path, mono: true },
                  { label: 'Resolved path', value: model.resolved_path, mono: true },
                  {
                    label: 'File exists / Loaded',
                    value: `${model.exists ? 'Yes' : 'No'} / ${model.loaded ? 'Yes' : 'No'}`,
                    mono: true,
                  },
                  { label: 'Compute device', value: model.device_label },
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
                    className="rule-dotted grid gap-1 px-4 py-2.5 last:border-b-0 sm:grid-cols-3 sm:items-center sm:gap-4"
                  >
                    <dt className="font-mono text-[10px] tracking-[0.07em] text-[var(--ps-ink-muted)] uppercase">
                      {row.label}
                    </dt>
                    <dd
                      className={`break-all text-[var(--ps-ink)] sm:col-span-2 ${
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

          <section className="panel-sheet flex flex-col overflow-hidden lg:col-span-4">
            <div className="border-b border-[var(--ps-rule)] px-4 py-2.5">
              <h2 className="font-display text-[18px] font-medium tracking-[-0.01em] text-[var(--ps-ink)] uppercase">
                Runtime Stack
              </h2>
            </div>
            {!system ? (
              <div className="px-4 py-12 text-center font-mono text-[11.5px] text-[var(--ps-ink-muted)]">
                {apiOffline ? 'Backend offline.' : 'Loading environment versions...'}
              </div>
            ) : (
              <dl className="text-[12px]">
                {[
                  { label: 'Python', value: system.python_version },
                  { label: 'PyTorch', value: system.torch_version ?? 'Not installed' },
                  { label: 'Ultralytics', value: system.ultralytics_version ?? 'Not installed' },
                  { label: 'OpenCV', value: system.opencv_version ?? 'Not installed' },
                  { label: 'Database', value: system.database_backend ?? 'sqlite' },
                  {
                    label: 'Upload limit',
                    value: health ? `${health.storage.max_upload_mb} MB` : '—',
                  },
                  {
                    label: 'Formats',
                    value: health ? health.storage.allowed_extensions.join(', ') : '—',
                  },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="rule-dotted flex items-center justify-between gap-4 px-4 py-2.5 last:border-b-0"
                  >
                    <dt className="font-mono text-[10px] tracking-[0.07em] text-[var(--ps-ink-muted)] uppercase">
                      {row.label}
                    </dt>
                    <dd className="font-mono text-[11.5px] font-medium text-[var(--ps-ink)] tabular-nums">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        </div>

        {/* Supported vs expected classes */}
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="panel-sheet overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--ps-rule)] px-4 py-2.5">
              <h2 className="font-display text-[17px] font-medium tracking-[-0.01em] text-[var(--ps-ink)] uppercase">
                Expected RDD2022 Classes
              </h2>
              <span className="font-mono text-[9.5px] tracking-[0.09em] text-[var(--ps-ink-muted)] uppercase">
                Target Schema
              </span>
            </div>
            <div>
              {expectedEntries.length === 0 ? (
                <div className="px-4 py-6 font-mono text-[11.5px] text-[var(--ps-ink-muted)]">
                  Waiting for backend schema...
                </div>
              ) : (
                expectedEntries.map(([code, name]) => {
                  const matched = supportedNamesSet.has(code.toUpperCase())
                  return (
                    <div
                      key={code}
                      className="rule-dotted flex items-center justify-between gap-3 px-4 py-2.5 text-[12px] last:border-b-0"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-2.5 w-2.5 rounded-[1px]"
                          style={{ backgroundColor: getClassColor(code) }}
                        />
                        <span className="font-mono text-[11.5px] font-semibold text-[var(--ps-ink)]">
                          {code}
                        </span>
                        <span className="text-[var(--ps-ink-secondary)]">{name}</span>
                      </div>
                      <span
                        className={`font-mono text-[10px] font-medium tracking-[0.07em] uppercase ${
                          matched ? 'text-[var(--ps-ok)]' : 'text-[var(--ps-ink-muted)]'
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

          <section className="panel-sheet overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--ps-rule)] px-4 py-2.5">
              <h2 className="font-display text-[17px] font-medium tracking-[-0.01em] text-[var(--ps-ink)] uppercase">
                Checkpoint Classes (Loaded)
              </h2>
              <span className="font-mono text-[10px] text-[var(--ps-ink-muted)] tabular-nums">
                {supportedEntries.length} class{supportedEntries.length === 1 ? '' : 'es'}
              </span>
            </div>
            {supportedEntries.length === 0 ? (
              <div className="px-4 py-8 text-center font-mono text-[11.5px] text-[var(--ps-ink-muted)]">
                No checkpoint classes loaded yet.
              </div>
            ) : (
              <div className="max-h-[260px] overflow-y-auto">
                {supportedEntries.map(([idx, name]) => (
                  <div
                    key={idx}
                    className="rule-dotted flex items-center justify-between gap-3 px-4 py-2.5 text-[12px] last:border-b-0"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 rounded-[1px]"
                        style={{ backgroundColor: getClassColor(name) }}
                      />
                      <span className="font-mono text-[10.5px] text-[var(--ps-ink-muted)]">
                        id {idx}
                      </span>
                      <span className="font-mono text-[11.5px] font-semibold text-[var(--ps-ink)]">
                        {name}
                      </span>
                    </div>
                    <span className="text-[11.5px] text-[var(--ps-ink-secondary)]">
                      {model?.class_display_names[name] ?? name}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Cross-platform setup guide */}
        <section className="panel-sheet overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ps-rule)] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Terminal className="h-3.5 w-3.5 text-[var(--ps-cobalt-ink)]" />
              <h2 className="font-display text-[17px] font-medium tracking-[-0.01em] text-[var(--ps-ink)] uppercase">
                Setup Guide — RDD2022 Weights
              </h2>
            </div>

            <div className="inline-flex rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] p-0.5">
              <button
                type="button"
                onClick={() => setShellTab('unix')}
                className={`rounded-[1px] px-2.5 py-0.5 font-mono text-[9.5px] font-medium tracking-[0.07em] uppercase transition-colors ${
                  shellTab === 'unix'
                    ? 'bg-[var(--ps-cobalt)] text-white'
                    : 'text-[var(--ps-ink-secondary)]'
                }`}
              >
                macOS / Linux
              </button>
              <button
                type="button"
                onClick={() => setShellTab('win')}
                className={`rounded-[1px] px-2.5 py-0.5 font-mono text-[9.5px] font-medium tracking-[0.07em] uppercase transition-colors ${
                  shellTab === 'win'
                    ? 'bg-[var(--ps-cobalt)] text-white'
                    : 'text-[var(--ps-ink-secondary)]'
                }`}
              >
                Windows
              </button>
            </div>
          </div>

          <div className="space-y-4 p-4 text-[12px] text-[var(--ps-ink-secondary)]">
            {model?.setup_instructions && (
              <p className="rounded-[2px] border border-[var(--ps-rule)] bg-[var(--ps-surface-alt)] px-3.5 py-2.5 leading-relaxed text-[var(--ps-ink)]">
                {model.setup_instructions}
              </p>
            )}

            <div className="space-y-2.5 rounded-[2px] border border-[var(--ps-rule)] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[12.5px] font-semibold text-[var(--ps-ink)]">
                  Option A — Download verified checkpoint (Solenvo/yolo11n-rdd2022)
                </h3>
                <span className="tag-boxed tag-boxed-cobalt">AGPL-3.0 · D00–D40</span>
              </div>
              <CommandBlock
                command={
                  shellTab === 'unix'
                    ? 'curl -fL "https://huggingface.co/Solenvo/yolo11n-rdd2022/resolve/main/yolo11n-rdd2022.pt" -o backend/models/best.pt'
                    : 'curl.exe -fL "https://huggingface.co/Solenvo/yolo11n-rdd2022/resolve/main/yolo11n-rdd2022.pt" -o "backend\\models\\best.pt"'
                }
              />
              <CommandBlock
                command={
                  shellTab === 'unix'
                    ? 'sha256sum backend/models/best.pt'
                    : 'Get-FileHash "backend\\models\\best.pt" -Algorithm SHA256'
                }
              />
              <p className="font-mono text-[10.5px] break-all text-[var(--ps-ink-muted)]">
                Expected SHA-256:{' '}
                <span className="text-[var(--ps-cobalt-ink)]">
                  D262EA5C4F834CC39E3FCAF6C63B5C00012AA69B48B1F2B5D4FCEF561162A598
                </span>
              </p>
            </div>

            <div className="space-y-2.5 rounded-[2px] border border-[var(--ps-rule)] p-3.5">
              <h3 className="text-[12.5px] font-semibold text-[var(--ps-ink)]">
                Option B — Fine-tune on RDD2022 China Drone
              </h3>
              <CommandBlock
                command={
                  shellTab === 'unix'
                    ? 'python3 backend/scripts/convert_voc_to_yolo.py --source-dir datasets/RDD2022/China_Drone/train --output-dir datasets/rdd2022_china_drone_yolo --val-ratio 0.2 --seed 42'
                    : 'backend\\.venv\\Scripts\\python.exe backend\\scripts\\convert_voc_to_yolo.py --source-dir datasets\\RDD2022\\China_Drone\\train --output-dir datasets\\rdd2022_china_drone_yolo --val-ratio 0.2 --seed 42'
                }
              />
              <CommandBlock
                command={
                  shellTab === 'unix'
                    ? 'python3 backend/scripts/train_rdd2022.py --data datasets/rdd2022_china_drone_yolo/data.yaml --base-model yolo11n.pt --epochs 50 --imgsz 640 --batch 16 --install-best-to backend/models/best.pt'
                    : 'backend\\.venv\\Scripts\\python.exe backend\\scripts\\train_rdd2022.py --data datasets\\rdd2022_china_drone_yolo\\data.yaml --base-model yolo11n.pt --epochs 50 --imgsz 640 --batch 16 --install-best-to backend\\models\\best.pt'
                }
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
