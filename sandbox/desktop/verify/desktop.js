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

originalSize.addEventListener('click', () => {
  showOriginalSize = !showOriginalSize
  originalSize.setAttribute('aria-pressed', String(showOriginalSize))
  if (activeConnection) activeConnection.scaleViewport = !showOriginalSize
})

function renderFullscreenAction() {
  const expanded = document.fullscreenElement === workspace
  fullscreen.setAttribute('aria-pressed', String(expanded || compact))
  if (expanded) fullscreen.textContent = '退出全屏'
  else if (compact) fullscreen.textContent = '恢复布局'
  else fullscreen.textContent = document.fullscreenEnabled ? '全屏' : '展开桌面'
}

function setCompactLayout(enabled) {
  compact = enabled
  workspace.toggleAttribute('data-compact', enabled)
  renderFullscreenAction()
}

fullscreen.addEventListener('click', async () => {
  if (compact || !document.fullscreenEnabled) {
    setCompactLayout(!compact)
    return
  }
  fullscreen.disabled = true
  try {
    if (document.fullscreenElement === workspace) await document.exitFullscreen()
    else await workspace.requestFullscreen()
  } catch {
    if (document.fullscreenElement !== workspace) setCompactLayout(true)
  } finally {
    fullscreen.disabled = false
  }
})
document.addEventListener('fullscreenchange', renderFullscreenAction)
renderFullscreenAction()

takeover.addEventListener('click', () => connect(true))
finish.addEventListener('click', () => connect(false))
retry.addEventListener('click', () => connect(false))
connect(false)
