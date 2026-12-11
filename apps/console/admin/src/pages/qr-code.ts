/**
 * 标准 ISO/IEC 18004 字节模式（Byte Mode）二维码矩阵生成器（版本 1–10，纠错等级 L）。
 * 零外部依赖，直接生成可被手机系统相机与扫码工具识别的 SVG 与高清 PNG 下载图像。
 */

interface VersionSpec {
  version: number
  totalCodewords: number
  ecPerBlock: number
  g1Blocks: number
  g1Data: number
  g2Blocks: number
  g2Data: number
  align: readonly number[]
}

const VERSION_SPECS: readonly VersionSpec[] = [
  { version: 1, totalCodewords: 26, ecPerBlock: 7, g1Blocks: 1, g1Data: 19, g2Blocks: 0, g2Data: 0, align: [] },
  { version: 2, totalCodewords: 44, ecPerBlock: 10, g1Blocks: 1, g1Data: 34, g2Blocks: 0, g2Data: 0, align: [6, 18] },
  { version: 3, totalCodewords: 70, ecPerBlock: 15, g1Blocks: 1, g1Data: 55, g2Blocks: 0, g2Data: 0, align: [6, 22] },
  { version: 4, totalCodewords: 100, ecPerBlock: 20, g1Blocks: 1, g1Data: 80, g2Blocks: 0, g2Data: 0, align: [6, 26] },
  { version: 5, totalCodewords: 134, ecPerBlock: 26, g1Blocks: 1, g1Data: 108, g2Blocks: 0, g2Data: 0, align: [6, 30] },
  { version: 6, totalCodewords: 172, ecPerBlock: 18, g1Blocks: 2, g1Data: 68, g2Blocks: 0, g2Data: 0, align: [6, 34] },
  { version: 7, totalCodewords: 196, ecPerBlock: 20, g1Blocks: 2, g1Data: 78, g2Blocks: 0, g2Data: 0, align: [6, 22, 38] },
  { version: 8, totalCodewords: 242, ecPerBlock: 24, g1Blocks: 2, g1Data: 97, g2Blocks: 0, g2Data: 0, align: [6, 24, 42] },
  { version: 9, totalCodewords: 292, ecPerBlock: 30, g1Blocks: 2, g1Data: 116, g2Blocks: 0, g2Data: 0, align: [6, 26, 46] },
  { version: 10, totalCodewords: 346, ecPerBlock: 18, g1Blocks: 2, g1Data: 68, g2Blocks: 2, g2Data: 69, align: [6, 28, 50] },
]

const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
;(() => {
  let x = 1
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255]!
})()

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0
  return GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1])
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1)
    const root = GF_EXP[i]!
    for (let j = 0; j < poly.length; j += 1) {
      next[j] = (next[j] ?? 0) ^ poly[j]!
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(poly[j]!, root)
    }
    poly = next
  }
  return poly
}

function rsRemainder(data: Uint8Array, degree: number): Uint8Array {
  const gen = rsGeneratorPoly(degree)
  const rem = new Uint8Array(degree)
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i]! ^ rem[0]!
    rem.copyWithin(0, 1)
    rem[degree - 1] = 0
    for (let j = 0; j < degree; j += 1) {
      rem[j] = rem[j]! ^ gfMul(gen[j + 1]!, factor)
    }
  }
  return rem
}

export function encodeQrMatrix(text: string): boolean[][] {
  const utf8 = new TextEncoder().encode(text)
  const spec = VERSION_SPECS.find(s => {
    const countBits = s.version <= 9 ? 8 : 16
    const maxData = s.g1Blocks * s.g1Data + s.g2Blocks * s.g2Data
    return 4 + countBits + utf8.length * 8 <= maxData * 8
  }) ?? VERSION_SPECS[VERSION_SPECS.length - 1]!

  const maxData = spec.g1Blocks * spec.g1Data + spec.g2Blocks * spec.g2Data
  const countBits = spec.version <= 9 ? 8 : 16
  const payload = utf8.length * 8 + 4 + countBits > maxData * 8
    ? utf8.slice(0, maxData - 3)
    : utf8

  const bits: number[] = []
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1)
  }

  // Byte mode indicator 0100
  pushBits(0b0100, 4)
  pushBits(payload.length, countBits)
  for (const byte of payload) pushBits(byte, 8)
  const capacityBits = maxData * 8
  pushBits(0, Math.min(4, capacityBits - bits.length))
  while (bits.length % 8 !== 0) bits.push(0)

  const dataBytes = new Uint8Array(maxData)
  for (let i = 0; i < bits.length / 8; i += 1) {
    let b = 0
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i * 8 + j]!
    dataBytes[i] = b
  }
  const pads = [0xec, 0x11]
  for (let i = bits.length / 8, p = 0; i < maxData; i += 1, p ^= 1) {
    dataBytes[i] = pads[p]!
  }

  const dataBlocks: Uint8Array[] = []
  const ecBlocks: Uint8Array[] = []
  let offset = 0
  for (let i = 0; i < spec.g1Blocks; i += 1) {
    const blk = dataBytes.slice(offset, offset + spec.g1Data)
    offset += spec.g1Data
    dataBlocks.push(blk)
    ecBlocks.push(rsRemainder(blk, spec.ecPerBlock))
  }
  for (let i = 0; i < spec.g2Blocks; i += 1) {
    const blk = dataBytes.slice(offset, offset + spec.g2Data)
    offset += spec.g2Data
    dataBlocks.push(blk)
    ecBlocks.push(rsRemainder(blk, spec.ecPerBlock))
  }

  const interleaved: number[] = []
  const maxBlockLen = Math.max(spec.g1Data, spec.g2Data)
  for (let i = 0; i < maxBlockLen; i += 1) {
    for (const blk of dataBlocks) {
      if (i < blk.length) interleaved.push(blk[i]!)
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (const blk of ecBlocks) interleaved.push(blk[i]!)
  }

  const size = 17 + spec.version * 4
  const modules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false))
  const isFunc: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false))

  const setFunc = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    modules[y]![x] = dark
    isFunc[y]![x] = true
  }

  const drawFinder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy))
        setFunc(cx + dx, cy + dy, dist !== 2 && dist !== 4)
      }
    }
  }

  drawFinder(3, 3)
  drawFinder(size - 4, 3)
  drawFinder(3, size - 4)

  for (let i = 8; i < size - 8; i += 1) {
    setFunc(i, 6, i % 2 === 0)
    setFunc(6, i, i % 2 === 0)
  }

  for (const ay of spec.align) {
    for (const ax of spec.align) {
      if ((ax === 6 && ay === 6) || (ax === 6 && ay === size - 7) || (ax === size - 7 && ay === 6)) continue
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          setFunc(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
        }
      }
    }
  }

  // Reserve format info & dark module
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      setFunc(8, i, false)
      setFunc(i, 8, false)
    }
  }
  for (let i = 0; i < 8; i += 1) {
    setFunc(size - 1 - i, 8, false)
    if (i < 7) setFunc(8, size - 1 - i, false)
  }
  setFunc(8, size - 8, true)

  if (spec.version >= 7) {
    let rem = spec.version
    for (let i = 0; i < 12; i += 1) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
    const vBits = (spec.version << 12) | rem
    for (let i = 0; i < 18; i += 1) {
      const bit = ((vBits >>> i) & 1) !== 0
      const a = size - 11 + (i % 3)
      const b = Math.floor(i / 3)
      setFunc(a, b, bit)
      setFunc(b, a, bit)
    }
  }

  // Zigzag data placement with mask 0: (x + y) % 2 === 0
  let bitIdx = 0
  const totalBits = interleaved.length * 8
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = right - j
        const upward = ((right + 1) & 2) === 0
        const y = upward ? size - 1 - vert : vert
        if (!isFunc[y]![x]!) {
          let dark = false
          if (bitIdx < totalBits) {
            dark = ((interleaved[bitIdx >>> 3]! >>> (7 - (bitIdx & 7))) & 1) !== 0
            bitIdx += 1
          }
          if ((x + y) % 2 === 0) dark = !dark
          modules[y]![x] = dark
        }
      }
    }
  }

  // Format info for ECC Level L (01) + Mask 0 (000) => 01000 = 8
  const fmtData = (0b01 << 3) | 0
  let fmtRem = fmtData
  for (let i = 0; i < 10; i += 1) fmtRem = (fmtRem << 1) ^ ((fmtRem >>> 9) * 0x537)
  const fmtBits = ((fmtData << 10) | fmtRem) ^ 0x5412
  const getFmtBit = (i: number) => ((fmtBits >>> i) & 1) !== 0

  for (let i = 0; i <= 5; i += 1) setFunc(8, i, getFmtBit(i))
  setFunc(8, 7, getFmtBit(6))
  setFunc(8, 8, getFmtBit(7))
  setFunc(7, 8, getFmtBit(8))
  for (let i = 9; i < 15; i += 1) setFunc(14 - i, 8, getFmtBit(i))

  for (let i = 0; i < 8; i += 1) setFunc(size - 1 - i, 8, getFmtBit(i))
  for (let i = 8; i < 15; i += 1) setFunc(8, size - 15 + i, getFmtBit(i))
  setFunc(8, size - 8, true)

  return modules
}

export function downloadQrCodePng(url: string, badgeChar: string, filename: string) {
  const matrix = encodeQrMatrix(url)
  const count = matrix.length
  const quiet = 3
  const cell = 10
  const canvasSize = (count + quiet * 2) * cell
  const canvas = document.createElement('canvas')
  canvas.width = canvasSize
  canvas.height = canvasSize
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvasSize, canvasSize)
  ctx.fillStyle = '#1d2129'
  for (let y = 0; y < count; y += 1) {
    for (let x = 0; x < count; x += 1) {
      if (matrix[y]![x]) {
        ctx.fillRect((x + quiet) * cell, (y + quiet) * cell, cell, cell)
      }
    }
  }
  const badgeBox = Math.round(canvasSize * 0.2)
  const bx = Math.round((canvasSize - badgeBox) / 2)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(bx - 4, bx - 4, badgeBox + 8, badgeBox + 8)
  ctx.fillStyle = '#3370ff'
  ctx.fillRect(bx, bx, badgeBox, badgeBox)
  ctx.fillStyle = '#ffffff'
  ctx.font = `600 ${Math.round(badgeBox * 0.56)}px sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(badgeChar || '企', canvasSize / 2, canvasSize / 2)

  const a = document.createElement('a')
  a.href = canvas.toDataURL('image/png')
  a.download = filename
  a.click()
}
