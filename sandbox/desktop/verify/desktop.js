const desktop = document.querySelector('#desktop')
const status = document.querySelector('#status')
const takeover = document.querySelector('#takeover')
const control = document.querySelector('#control')
const finish = document.querySelector('#finish')
const retry = document.querySelector('#retry')
let activeConnection

function disconnected() {
  activeConnection = undefined
  takeover.hidden = true
  control.hidden = true
  status.hidden = false
  status.textContent = '桌面连接已断开'
  retry.hidden = false
}

async function connect(controlling) {
  const previous = activeConnection
  activeConnection = undefined
  previous?.disconnect()
  takeover.hidden = true
  control.hidden = true
  retry.hidden = true
  status.textContent = '正在连接桌面…'
  status.hidden = false

  try {
    const { default: RFB } = await import('/novnc/core/rfb.js')
    const response = await fetch(controlling ? '/api/takeover' : '/api/view', { method: 'POST', cache: 'no-store' })
    if (!response.ok) throw new Error('桌面尚未就绪')
    const credentials = await response.json()
    const connection = new RFB(desktop, `ws://${location.host}/websockify`, { credentials })
    activeConnection = connection
    connection.scaleViewport = true
    connection.viewOnly = !controlling
    connection.addEventListener('connect', () => {
      if (connection !== activeConnection) return
      status.hidden = true
      takeover.hidden = controlling
      control.hidden = !controlling
    })
    connection.addEventListener('disconnect', () => {
      if (connection === activeConnection) disconnected()
    })
  } catch {
    disconnected()
  }
}

takeover.addEventListener('click', () => connect(true))
finish.addEventListener('click', () => connect(false))
retry.addEventListener('click', () => connect(false))
connect(false)
