/** 测试共用：仓库根、拷一份能跑 pm.py validate 的临时仓库、跑 validate。 */
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseTask } from '../src/core/taskfile.ts'

/** 匠心仓库的根目录。 */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/** 本仓库的任务目录。 */
export const TASKS_DIR = join(REPO_ROOT, 'pm', 'tasks')

/** Kun 的源码检出：设了 JX_KUN_ROOT 才测，只读。 */
export const KUN_ROOT = process.env.JX_KUN_ROOT

/** 本机有没有 python3。 */
export const HAS_PYTHON = spawnSync('python3', ['--version']).status === 0

/** 新建一个临时目录，测试结束时删掉。 */
export function tempDir(t: { after: (fn: () => void) => void }, prefix = 'jx-dev-tasks-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  return dir
}

/**
 * 拷一份最小的匠心仓库：tools/pm.py、pm/ 下的任务文件，再给每个任务 refs 里的文件放一个空文件
 * （validate 只查 refs 指的文件在不在）。真实的任务文件不动。
 * @param dir 目标目录。
 */
export function copyJiangxinRepo(dir: string): void {
  mkdirSync(join(dir, 'tools'), { recursive: true })
  cpSync(join(REPO_ROOT, 'tools', 'pm.py'), join(dir, 'tools', 'pm.py'))
  mkdirSync(join(dir, 'pm', 'tasks'), { recursive: true })
  cpSync(join(REPO_ROOT, 'pm', '_template.html'), join(dir, 'pm', '_template.html'))
  for (const name of readdirSync(TASKS_DIR)) {
    if (!name.endsWith('.md')) continue
    const text = readFileSync(join(TASKS_DIR, name), 'utf8')
    writeFileSync(join(dir, 'pm', 'tasks', name), text)
    for (const ref of parseTask(text).refs) {
      const rel = ref.split('#')[0] ?? ''
      if (rel === '' || rel.startsWith('https://')) continue
      const target = join(dir, rel)
      if (rel.endsWith('/')) {
        mkdirSync(target, { recursive: true })
        continue
      }
      mkdirSync(dirname(target), { recursive: true })
      try {
        writeFileSync(target, '', { flag: 'wx' })
      } catch {
        // 已经有了（目录或文件）。
      }
    }
  }
}

/**
 * 在拷出来的仓库里跑 `python3 tools/pm.py validate`。
 * @param dir 仓库目录。
 * @returns 退出码和输出。
 */
export function pmValidate(dir: string): { status: number | null; output: string } {
  const result = spawnSync('python3', ['tools/pm.py', 'validate'], { cwd: dir, encoding: 'utf8' })
  return { status: result.status, output: `${result.stdout}${result.stderr}` }
}
