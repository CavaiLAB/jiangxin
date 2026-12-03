import type { Page } from '@playwright/test'

/** 一张像小程序码的位图（三个定位块加随机的点），只为截图好看，不是能扫的码。 */
export async function sampleWechatCode(page: Page): Promise<string> {
  const scratch = await page.context().newPage()
  const data = await scratch.evaluate(() => {
    const n = 25
    const cell = 8
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = n * cell
    const g = canvas.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.fillStyle = '#0f1115'
    let seed = 7
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const finder = (x: number, y: number) => {
      for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
        const ring = i === 0 || i === 6 || j === 0 || j === 6
        const core = i >= 2 && i <= 4 && j >= 2 && j <= 4
        if (ring || core) g.fillRect((x + i) * cell, (y + j) * cell, cell, cell)
      }
    }
    const reserved = (x: number, y: number) => (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!reserved(x, y) && random() < 0.47) g.fillRect(x * cell, y * cell, cell, cell)
    finder(0, 0)
    finder(n - 7, 0)
    finder(0, n - 7)
    return canvas.toDataURL('image/png')
  })
  await scratch.close()
  return data
}
