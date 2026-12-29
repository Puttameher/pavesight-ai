import { useState } from 'react'
import { AlertCircle, CheckCircle2, RefreshCw, Terminal } from 'lucide-react'
import { ApiError } from '../api/client'
import { ModelStatusBadge } from '../components/StatusBadge'
import type { HealthResponse } from '../types'
import { getClassColor } from '../utils/format'

interface ModelStatusPageProps {
  health: HealthResponse | null
  apiOffline: boolean
  onReloadModel: () => Promise<void>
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[18px] font-semibold tracking-[-0.015em] text-[#E8EDF2]">
              Model Status
            </h1>
            {model && <ModelStatusBadge status={model.status} />}
          </div>
          <p className="mt-0.5 text-[12.5px] text-[#97A3AE]">
            Live checkpoint diagnostics, compute device state, class compatibility, and setup guide.
          </p>
        </div>

        <button
          type="button"
          onClick={handleReload}
          disabled={reloading || apiOffline || hasActiveRun}
          title={hasActiveRun ? 'Stop the active inspection before reloading weights' : undefined}
          className="inline-flex h-8.5 items-center gap-1.5 rounded-[4px] bg-[#C6F135] px-3.5 text-[12.5px] font-semibold text-[#0E1114] transition-colors hover:bg-[#9DC124] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${reloading ? 'animate-spin' : ''}`} />
          {reloading ? 'Reloading...' : 'Reload model'}
        </button>
      </div>

      {hasActiveRun && (
        <div className="rounded-[6px] border border-[#4CB5C3]/30 bg-[#4CB5C3]/10 px-4 py-2.5 text-[12px] text-[#4CB5C3]">
          Model reload is paused while an inspection is actively processing frames.
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-[6px] border px-4 py-2.5 text-[12.5px] ${
            feedback.kind === 'ok'
              ? 'border-[#6BD484]/30 bg-[#6BD484]/10 text-[#6BD484]'
              : 'border-[#E05252]/35 bg-[#E05252]/10 text-[#E05252]'
          }`}
        >
          {feedback.kind === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {model?.error_message && (
        <div className="flex items-start gap-2.5 rounded-[6px] border border-[#E5B84B]/30 bg-[#E5B84B]/8 px-4 py-3 text-[12.5px] text-[#E5B84B]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="font-medium">Checkpoint diagnostic</div>
            <p className="mt-0.5 text-[#E8EDF2]/90">{model.error_message}</p>
          </div>
        </div>
      )}

      {/* Diagnostics grid */}
      <div className="grid gap-4 lg:grid-cols-12">
        <section className="panel-frame overflow-hidden lg:col-span-8">
          <div className="border-b border-[#273038] px-4 py-3">
            <h2 className="text-[13px] font-semibold text-[#E8EDF2]">Checkpoint &amp; inference</h2>
          </div>
          {!model ? (
            <div className="px-4 py-10 text-center text-[12.5px] text-[#697682]">
              {apiOffline ? 'Backend offline.' : 'Loading diagnostics...'}
            </div>
          ) : (
            <dl className="divide-y divide-[#273038] text-[12.5px]">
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
                  <dt className="text-[#97A3AE]">{row.label}</dt>
                  <dd
                    className={`break-all text-[#E8EDF2] sm:col-span-2 ${
                      row.mono ? 'font-mono text-[12px] tabular-nums' : ''
                    }`}
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        <section className="panel-frame overflow-hidden lg:col-span-4">
          <div className="border-b border-[#273038] px-4 py-3">
            <h2 className="text-[13px] font-semibold text-[#E8EDF2]">Runtime environment</h2>
          </div>
          {!system ? (
            <div className="px-4 py-10 text-center text-[12.5px] text-[#697682]">
              {apiOffline ? 'Backend offline.' : 'Loading environment versions...'}
            </div>
          ) : (
            <dl className="divide-y divide-[#273038] text-[12.5px]">
              {[
                { label: 'Python', value: system.python_version },
                { label: 'PyTorch', value: system.torch_version ?? 'Not installed' },
                { label: 'Ultralytics', value: system.ultralytics_version ?? 'Not installed' },
                { label: 'OpenCV', value: system.opencv_version ?? 'Not installed' },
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
                  <dt className="text-[#97A3AE]">{row.label}</dt>
                  <dd className="font-mono text-[12px] text-[#E8EDF2] tabular-nums">{row.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      </div>

      {/* Supported vs expected classes */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel-frame overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#273038] px-4 py-3">
            <h2 className="text-[13px] font-semibold text-[#E8EDF2]">Expected RDD2022 classes</h2>
            <span className="font-mono text-[11px] text-[#697682]">Target schema</span>
          </div>
          <div className="divide-y divide-[#273038]">
            {expectedEntries.length === 0 ? (
              <div className="px-4 py-6 text-[12px] text-[#697682]">
                Waiting for backend schema...
              </div>
            ) : (
              expectedEntries.map(([code, name]) => {
                const matched = supportedNamesSet.has(code.toUpperCase())
                return (
                  <div
                    key={code}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-[12.5px]"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 rounded-[2px]"
                        style={{ backgroundColor: getClassColor(code) }}
                      />
                      <span className="font-mono text-[12px] font-medium text-[#E8EDF2]">
                        {code}
                      </span>
                      <span className="text-[#97A3AE]">{name}</span>
                    </div>
                    <span
                      className={`font-mono text-[11px] ${
                        matched ? 'text-[#6BD484]' : 'text-[#697682]'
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
          <div className="flex items-center justify-between border-b border-[#273038] px-4 py-3">
            <h2 className="text-[13px] font-semibold text-[#E8EDF2]">
              Checkpoint classes (loaded)
            </h2>
            <span className="font-mono text-[11px] text-[#697682] tabular-nums">
              {supportedEntries.length} class{supportedEntries.length === 1 ? '' : 'es'}
            </span>
          </div>
          {supportedEntries.length === 0 ? (
            <div className="px-4 py-8 text-center text-[12.5px] text-[#697682]">
              No checkpoint classes loaded yet.
            </div>
          ) : (
            <div className="max-h-[260px] divide-y divide-[#273038] overflow-y-auto">
              {supportedEntries.map(([idx, name]) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-[12.5px]"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-2.5 w-2.5 rounded-[2px]"
                      style={{ backgroundColor: getClassColor(name) }}
                    />
                    <span className="font-mono text-[11.5px] text-[#697682]">id {idx}</span>
                    <span className="font-mono text-[12px] font-medium text-[#E8EDF2]">{name}</span>
                  </div>
                  <span className="text-[12px] text-[#97A3AE]">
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
        <div className="flex items-center gap-2 border-b border-[#273038] px-4 py-3">
          <Terminal className="h-4 w-4 text-[#C6F135]" />
          <h2 className="text-[13px] font-semibold text-[#E8EDF2]">
            Windows setup guide — RDD2022 road damage weights
          </h2>
        </div>

        <div className="space-y-4 p-4 text-[12.5px] text-[#97A3AE]">
          {model?.setup_instructions && (
            <p className="rounded-[4px] border border-[#273038] bg-[#1B2228]/55 px-3.5 py-2.5 leading-relaxed text-[#E8EDF2]/90">
              {model.setup_instructions}
            </p>
          )}

          <div className="space-y-1.5">
            <h3 className="text-[12.5px] font-semibold text-[#E8EDF2]">
              Why generic COCO checkpoints (e.g. yolo11n.pt) are rejected
            </h3>
            <p className="leading-relaxed">
              Standard pretrained YOLO weights detect everyday objects such as cars, people, and
              traffic lights — not pavement cracks or potholes. PaveSight AI inspects checkpoint
              class names on load and rejects incompatible weights rather than running misleading or
              fabricated road-damage detections.
            </p>
          </div>

          <div className="space-y-2.5">
            <div>
              <p className="mb-1.5 font-medium text-[#E8EDF2]">
                1. Convert RDD2022 Pascal VOC XML annotations to YOLO labels (PowerShell)
              </p>
              <pre className="overflow-x-auto rounded-[4px] border border-[#273038] bg-[#0E1114] p-3 font-mono text-[11.5px] text-[#E8EDF2]">
                <code>
                  {
                    'backend\\.venv\\Scripts\\python.exe backend\\scripts\\convert_voc_to_yolo.py --source-dir datasets\\RDD2022\\China_Drone\\train --output-dir datasets\\rdd2022_china_drone_yolo --val-ratio 0.2 --seed 42'
                  }
                </code>
              </pre>
            </div>

            <div>
              <p className="mb-1.5 font-medium text-[#E8EDF2]">
                2. Fine-tune a road-damage model (GPU recommended; copies best.pt directly)
              </p>
              <pre className="overflow-x-auto rounded-[4px] border border-[#273038] bg-[#0E1114] p-3 font-mono text-[11.5px] text-[#E8EDF2]">
                <code>
                  {
                    'backend\\.venv\\Scripts\\python.exe backend\\scripts\\train_rdd2022.py --data datasets\\rdd2022_china_drone_yolo\\data.yaml --base-model yolo11n.pt --epochs 50 --imgsz 640 --batch 16 --install-best-to backend\\models\\best.pt'
                  }
                </code>
              </pre>
            </div>

            <div>
              <p className="mb-1.5 font-medium text-[#E8EDF2]">
                3. Place trained weights and reload
              </p>
              <p className="leading-relaxed">
                Ensure the checkpoint is saved at{' '}
                <code className="rounded-[3px] bg-[#1B2228] px-1.5 py-0.5 font-mono text-[11.5px] text-[#C6F135]">
                  backend\models\best.pt
                </code>{' '}
                (or update{' '}
                <code className="rounded-[3px] bg-[#1B2228] px-1.5 py-0.5 font-mono text-[11.5px] text-[#E8EDF2]">
                  MODEL_PATH
                </code>{' '}
                in{' '}
                <code className="rounded-[3px] bg-[#1B2228] px-1.5 py-0.5 font-mono text-[11.5px] text-[#E8EDF2]">
                  backend\.env
                </code>
                ), then click <strong className="font-medium text-[#E8EDF2]">Reload model</strong>{' '}
                above.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
