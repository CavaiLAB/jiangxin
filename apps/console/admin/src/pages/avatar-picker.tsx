import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { usePortalContainer } from '@jx/ui-kit'
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'

import avatar01 from '../assets/avatars/avatar-01.webp'
import avatar02 from '../assets/avatars/avatar-02.webp'
import avatar03 from '../assets/avatars/avatar-03.webp'
import avatar04 from '../assets/avatars/avatar-04.webp'
import avatar05 from '../assets/avatars/avatar-05.webp'
import avatar06 from '../assets/avatars/avatar-06.webp'
import avatar07 from '../assets/avatars/avatar-07.webp'
import avatar08 from '../assets/avatars/avatar-08.webp'
import avatar09 from '../assets/avatars/avatar-09.webp'
import avatar10 from '../assets/avatars/avatar-10.webp'
import avatar11 from '../assets/avatars/avatar-11.webp'
import avatar12 from '../assets/avatars/avatar-12.webp'
import avatar13 from '../assets/avatars/avatar-13.webp'
import avatar14 from '../assets/avatars/avatar-14.webp'
import avatar15 from '../assets/avatars/avatar-15.webp'
import avatar16 from '../assets/avatars/avatar-16.webp'
import avatar17 from '../assets/avatars/avatar-17.webp'
import avatar18 from '../assets/avatars/avatar-18.webp'

/** 标准头像生成与裁剪像素尺寸（80x80 CSS 展示框的 @2x Retina 规格） */
export const AVATAR_STANDARD_PX = 160
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

export const BUILTIN_AVATARS: readonly { id: string; label: string; url: string }[] = [
  { id: 'builtin:avatar-01', label: '内置头像 01', url: avatar01 },
  { id: 'builtin:avatar-02', label: '内置头像 02', url: avatar02 },
  { id: 'builtin:avatar-03', label: '内置头像 03', url: avatar03 },
  { id: 'builtin:avatar-04', label: '内置头像 04', url: avatar04 },
  { id: 'builtin:avatar-05', label: '内置头像 05', url: avatar05 },
  { id: 'builtin:avatar-06', label: '内置头像 06', url: avatar06 },
  { id: 'builtin:avatar-07', label: '内置头像 07', url: avatar07 },
  { id: 'builtin:avatar-08', label: '内置头像 08', url: avatar08 },
  { id: 'builtin:avatar-09', label: '内置头像 09', url: avatar09 },
  { id: 'builtin:avatar-10', label: '内置头像 10', url: avatar10 },
  { id: 'builtin:avatar-11', label: '内置头像 11', url: avatar11 },
  { id: 'builtin:avatar-12', label: '内置头像 12', url: avatar12 },
  { id: 'builtin:avatar-13', label: '内置头像 13', url: avatar13 },
  { id: 'builtin:avatar-14', label: '内置头像 14', url: avatar14 },
  { id: 'builtin:avatar-15', label: '内置头像 15', url: avatar15 },
  { id: 'builtin:avatar-16', label: '内置头像 16', url: avatar16 },
  { id: 'builtin:avatar-17', label: '内置头像 17', url: avatar17 },
  { id: 'builtin:avatar-18', label: '内置头像 18', url: avatar18 },
]

const BUILTIN_URL_MAP = new Map(BUILTIN_AVATARS.map(item => [item.id, item.url]))

export function resolveBuiltinAvatarUrl(src: string | null | undefined): string | null {
  if (!src) return null
  return BUILTIN_URL_MAP.get(src) ?? null
}

/** 在严格 img-src 'self' CSP 下解码绘制自定义 data:image 位图；内置头像则直接渲染同源 WebP 静态资源。 */
export function AvatarGraphic({
  src,
  size = 80,
  alt = '用户头像预览',
}: {
  src: string
  size?: number
  alt?: string
}) {
  const builtinUrl = resolveBuiltinAvatarUrl(src)
  const isDataUrl = src.startsWith('data:image/')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null)

  useEffect(() => {
    if (!isDataUrl || typeof createImageBitmap !== 'function') {
      setBitmap(null)
      return
    }
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(src)
    if (!match) {
      setBitmap(null)
      return
    }
    let cancelled = false
    let active: ImageBitmap | null = null
    try {
      const bytes = Uint8Array.from(atob(match[2]!), c => c.charCodeAt(0))
      const blob = new Blob([bytes], { type: match[1] })
      void createImageBitmap(blob).then(
        decoded => {
          if (cancelled) { decoded.close(); return }
          active = decoded
          setBitmap(decoded)
        },
        () => { if (!cancelled) setBitmap(null) },
      )
    } catch {
      setBitmap(null)
    }
    return () => {
      cancelled = true
      active?.close()
    }
  }, [isDataUrl, src])

  useEffect(() => {
    if (!bitmap || !canvasRef.current) return
    const node = canvasRef.current
    node.width = AVATAR_STANDARD_PX
    node.height = AVATAR_STANDARD_PX
    const ctx = node.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, AVATAR_STANDARD_PX, AVATAR_STANDARD_PX)
    const side = Math.min(bitmap.width, bitmap.height)
    const sx = Math.max(0, (bitmap.width - side) / 2)
    const sy = Math.max(0, (bitmap.height - side) / 2)
    ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, AVATAR_STANDARD_PX, AVATAR_STANDARD_PX)
  }, [bitmap])

  if (builtinUrl || !isDataUrl) {
    return (
      <img
        src={builtinUrl ?? src}
        alt={alt}
        width={size}
        height={size}
        className="jx-avatar-img"
        decoding="async"
      />
    )
  }

  if (bitmap) {
    return (
      <canvas
        ref={canvasRef}
        width={AVATAR_STANDARD_PX}
        height={AVATAR_STANDARD_PX}
        role="img"
        aria-label={alt}
        className="jx-avatar-img"
      />
    )
  }

  return <span role="img" aria-label={alt} className="jx-avatar-placeholder-dot" />
}

async function normalizeCustomAvatarFile(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
    throw new Error('仅支持上传 PNG、JPG 或 WebP 格式的图片。')
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('图片大小不能超过 5MB。')
  }
  if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
    try {
      const bmp = await createImageBitmap(file)
      try {
        const canvas = document.createElement('canvas')
        canvas.width = AVATAR_STANDARD_PX
        canvas.height = AVATAR_STANDARD_PX
        const ctx = canvas.getContext('2d')
        if (ctx) {
          const side = Math.min(bmp.width, bmp.height)
          const sx = Math.max(0, (bmp.width - side) / 2)
          const sy = Math.max(0, (bmp.height - side) / 2)
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, AVATAR_STANDARD_PX, AVATAR_STANDARD_PX)
          ctx.drawImage(bmp, sx, sy, side, side, 0, 0, AVATAR_STANDARD_PX, AVATAR_STANDARD_PX)
          const webp = canvas.toDataURL('image/webp', 0.86)
          if (webp.startsWith('data:image/webp;base64,')) return webp
          const png = canvas.toDataURL('image/png')
          if (png.startsWith('data:image/png;base64,')) return png
        }
      } finally {
        bmp.close()
      }
    } catch {
      // 测试环境（jsdom）无 Canvas 位图编码实现时回退 FileReader
    }
  }
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('读取图片失败。'))
    }
    reader.onerror = () => reject(new Error('读取图片失败。'))
    reader.readAsDataURL(file)
  })
}

export function AvatarPickerField({
  value,
  change,
}: {
  value: string
  change(next: string): void
}) {
  const portalTarget = usePortalContainer() ?? (typeof document !== 'undefined' ? document.body : null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const [customList, setCustomList] = useState<string[]>(() =>
    value && !resolveBuiltinAvatarUrl(value) ? [value] : [])
  const [uploadError, setUploadError] = useState('')

  useEffect(() => {
    if (value && !resolveBuiltinAvatarUrl(value)) {
      setCustomList(prev => (prev.includes(value) ? prev : [value, ...prev]))
    }
  }, [value])

  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [open])

  function openModal() {
    setDraft(value)
    setUploadError('')
    setOpen(true)
  }

  async function handleCustomFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploadError('')
    try {
      const normalized = await normalizeCustomAvatarFile(file)
      setCustomList(prev => [normalized, ...prev.filter(item => item !== normalized)])
      setDraft(normalized)
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : '读取图片失败。')
    }
  }

  return (
    <div className="jx-avatar-field">
      {value ? (
        <div className="jx-avatar-preview-card">
          <button
            ref={triggerRef}
            type="button"
            className="jx-avatar-preview-main"
            aria-label="选择头像"
            title="点击更换头像"
            onClick={openModal}
          >
            <AvatarGraphic src={value} size={80} alt="用户头像预览" />
          </button>
          <div className="jx-avatar-hover-actions">
            <button
              type="button"
              aria-label="更换头像"
              title="更换头像"
              onClick={openModal}
            >
              <Pencil size={15} />
            </button>
            <button
              type="button"
              aria-label="移除头像"
              title="移除头像"
              onClick={() => change('')}
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          className="jx-avatar-tile"
          aria-label="选择头像"
          title="点击选择图片"
          onClick={openModal}
        >
          <Plus size={24} aria-hidden />
        </button>
      )}

      {open && portalTarget && createPortal(
        <div
          className="jx-icon-modal-backdrop"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setOpen(false)
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="选择图片"
            className="jx-image-select-card"
          >
            <div className="jx-icon-modal-header">
              <div className="jx-icon-modal-title-group">
                <strong>选择图片</strong>
              </div>
              <button
                type="button"
                className="jx-icon-modal-close"
                aria-label="关闭选择图片"
                onClick={() => setOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="jx-image-select-body">
              <div className="jx-image-section-head">
                <h4>自定义</h4>
                <small>支持 JPG / PNG / WebP（≤ 5MB），自动居中裁剪为 160×160 标准方形头像</small>
              </div>
              <div className="jx-image-select-grid">
                <label className="jx-avatar-tile jx-image-upload-tile" title="上传自定义头像">
                  <input
                    type="file"
                    aria-label="上传头像"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={e => void handleCustomFile(e)}
                  />
                  <Plus size={24} aria-hidden />
                </label>
                {customList.map((customSrc, index) => {
                  const active = draft === customSrc
                  return (
                    <button
                      key={`custom-${index}`}
                      type="button"
                      className="jx-image-select-item"
                      aria-label={`自定义头像 ${index + 1}`}
                      data-selected={active || undefined}
                      onClick={() => setDraft(customSrc)}
                    >
                      <AvatarGraphic src={customSrc} size={80} alt={`自定义头像 ${index + 1}`} />
                      {active && (
                        <span className="jx-image-checked-corner" aria-hidden>
                          <Check size={11} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              {uploadError && <p className="jx-field-inline-err" role="alert">{uploadError}</p>}

              <div className="jx-image-section-head">
                <h4>系统内置</h4>
              </div>
              <div className="jx-image-select-grid">
                {BUILTIN_AVATARS.map(item => {
                  const active = draft === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="jx-image-select-item"
                      aria-label={item.label}
                      title={item.label}
                      data-selected={active || undefined}
                      onClick={() => setDraft(item.id)}
                    >
                      <img
                        src={item.url}
                        alt={item.label}
                        width={80}
                        height={80}
                        className="jx-avatar-img"
                        decoding="async"
                      />
                      {active && (
                        <span className="jx-image-checked-corner" aria-hidden>
                          <Check size={11} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="jx-image-select-footer">
              <button
                type="button"
                className="jx-btn-clear-danger"
                disabled={!draft}
                onClick={() => setDraft('')}
              >
                清除选中
              </button>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>取消</Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  change(draft)
                  setOpen(false)
                }}
              >
                确定
              </Button>
            </div>
          </div>
        </div>,
        portalTarget,
      )}
    </div>
  )
}
