const workspace = document.querySelector('.workspace')
const desktop = document.querySelector('#desktop')
const status = document.querySelector('#status')
const takeover = document.querySelector('#takeover')
const finish = document.querySelector('#finish')
const retry = document.querySelector('#retry')
const originalSize = document.querySelector('#original-size')
const fullscreen = document.querySelector('#fullscreen')
let activeConnection
let showOriginalSize = false
let compact = false
let enteringFullscreen = false

function renderState(state, message) {
  status.dataset.state = state
  status.textContent = message
  takeover.hidden = state !== 'viewing'
  finish.hidden = state !== 'controlling'
  retry.hidden = state !== 'disconnected'
  originalSize.disabled = state !== 'viewing' && state !== 'controlling'
}

function disconnected() {
  activeConnection = undefined
  renderState('disconnected', '桌面已断开')
}

async function connect(controlling) {
  const previous = activeConnection
  activeConnection = undefined
  previous?.disconnect()
  renderState('connecting', '正在连接')

  try {
    const { default: RFB } = await import('/novnc/core/rfb.js')
    const response = await fetch(controlling ? '/api/takeover' : '/api/view', { method: 'POST', cache: 'no-store' })
    if (!response.ok) throw new Error('桌面尚未就绪')
    const credentials = await response.json()
    const connection = new RFB(desktop, `ws://${location.host}/websockify`, { credentials })
    activeConnection = connection
    connection.scaleViewport = !showOriginalSize
    connection.viewOnly = !controlling
    connection.addEventListener('connect', () => {
      if (connection !== activeConnection) return
      if (controlling) {
        renderState('controlling', '你正在控制')
        finish.focus()
      } else {
        renderState('viewing', '仅查看')
        if (previous) takeover.focus()
      }
    })
    connection.addEventListener('disconnect', () => {
      if (connection === activeConnection) disconnected()
    })
  } catch {
    disconnected()
  }
}

function updateViewportScale() {
  if (activeConnection) activeConnection.scaleViewport = !showOriginalSize
}

// 页内全屏只改变桌面的尺寸，不触发 noVNC 所监听的窗口 resize。
new ResizeObserver(updateViewportScale).observe(desktop)

originalSize.addEventListener('click', () => {
  showOriginalSize = !showOriginalSize
  originalSize.setAttribute('aria-pressed', String(showOriginalSize))
  updateViewportScale()
})

function syncFullscreenState() {
  const expanded = document.fullscreenElement === workspace || compact
  fullscreen.setAttribute('aria-pressed', String(expanded))
  fullscreen.textContent = expanded ? '退出全屏' : '全屏'
}

function returnDesktopFocus() {
  const connection = activeConnection
  if (!connection || connection.viewOnly) return
  requestAnimationFrame(() => {
    if (connection === activeConnection) connection.focus()
  })
}

function setCompactLayout(enabled) {
  compact = enabled
  workspace.toggleAttribute('data-compact', enabled)
  syncFullscreenState()
  returnDesktopFocus()
}

async function exitFullscreen() {
  if (document.fullscreenElement === workspace) {
    try {
      await document.exitFullscreen()
    } catch {
      // 宿主可能正在退出全屏，按钮仍可重试。
    } finally {
      syncFullscreenState()
    }
    return
  }
  setCompactLayout(false)
}

fullscreen.addEventListener('click', async () => {
  if (compact || document.fullscreenElement === workspace) {
    await exitFullscreen()
    return
  }
  if (enteringFullscreen) return
  if (!document.fullscreenEnabled) {
    setCompactLayout(true)
    return
  }
  enteringFullscreen = true
  try {
    await workspace.requestFullscreen()
  } catch {
    if (document.fullscreenElement !== workspace) setCompactLayout(true)
  } finally {
    enteringFullscreen = false
  }
})
document.addEventListener('fullscreenchange', () => {
  syncFullscreenState()
  returnDesktopFocus()
})
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || (!compact && document.fullscreenElement !== workspace)) return
  event.preventDefault()
  event.stopPropagation()
  void exitFullscreen()
}, true)
syncFullscreenState()

takeover.addEventListener('click', () => connect(true))
finish.addEventListener('click', () => connect(false))
retry.addEventListener('click', () => connect(false))
connect(false)
