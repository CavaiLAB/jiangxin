/**
 * 读写一个仓库的任务目录。宿主一半和连接器共用。
 *
 * 安全上的几条：
 * - 只碰 `<仓库>/pm/tasks/<编号>.md`。编号先按格式校验（只有大写字母、数字、短横线），再拼路径。
 * - 仓库目录和任务目录都取真实路径，任务目录必须还在仓库目录里面（`pm` 或 `pm/tasks` 是指向别处的符号链接就不认）。
 * - 任务文件本身是符号链接的不读不写；读用 O_NOFOLLOW 打开，防止查完以后被换成链接。
 * - 写入先写同目录下的临时文件（O_EXCL 新建），再改名替换；新建用硬链接落位，目标已存在就失败，不会盖掉别人刚建的同号任务。
 * - 抛出去的错误只有 TaskFileError，message 是写好的短句，不带系统错误原文和路径。
 */
import { createHash, randomBytes } from 'node:crypto'
import { constants, promises as fs } from 'node:fs'
import { join, relative, isAbsolute, sep } from 'node:path'
import { GENERIC, JIANGXIN, KUN, isSafeTaskId, type Dialect } from '../core/dialect.ts'
import { TaskFileError } from '../core/taskfile.ts'

/** 一个任务文件最大多少字节，超过的当坏文件。 */
export const MAX_TASK_BYTES = 256 * 1024
/** 一个目录里最多认多少个任务文件。 */
export const MAX_TASK_FILES = 5000

/** 打开的一个仓库：真实路径、任务目录、方言。 */
export interface RepoHandle {
  /** 仓库目录的真实路径。 */
  root: string
  /** 任务目录的真实路径。 */
  tasksDir: string
  dialect: Dialect
}

/** 文件内容的版本：sha256 的前 16 个十六进制字符。页面带着它来改，对不上说明别处改过。 */
export function revisionOf(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16)
}

/** 路径 child 是否在 parent 里面（都是真实路径）。 */
function isInside(parent: string, child: string): boolean {
  const rel = relative(parent, child)
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel))
}

/** 把系统错误换成短句；ENOENT 单独认。 */
function ioError(error: unknown, notFound: string): TaskFileError {
  if (error instanceof TaskFileError) return error
  const code = (error as NodeJS.ErrnoException | null)?.code
  if (code === 'ENOENT' || code === 'ENOTDIR') return new TaskFileError('not-found', notFound)
  if (code === 'ELOOP') return new TaskFileError('unsupported', '任务文件是符号链接，不读也不改')
  return new TaskFileError('io', '读写任务文件失败')
}

/**
 * 看仓库用的是哪一边的看板：有匠心的 tools/pm.py 是匠心，有 scripts/pm.py 是 Kun，都没有就按编号猜，猜不出是 generic。
 * 只读脚本开头的一小段，不执行。
 */
async function detectDialect(root: string, tasksDir: string): Promise<Dialect> {
  const head = async (path: string): Promise<string | undefined> => {
    try {
      const handle = await fs.open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
      try {
        const buffer = Buffer.alloc(16 * 1024)
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
        return buffer.subarray(0, bytesRead).toString('utf8')
      } finally {
        await handle.close()
      }
    } catch {
      return undefined
    }
  }
  const jx = await head(join(root, 'tools', 'pm.py'))
  if (jx !== undefined && /ID_PREFIX = "JX"/.test(jx)) return JIANGXIN
  const kun = await head(join(root, 'scripts', 'pm.py'))
  if (kun !== undefined && /STAGES = \["S1"/.test(kun)) return KUN
  // 没有脚本：按任务文件的名字猜。
  let names: string[] = []
  try {
    names = await fs.readdir(tasksDir)
  } catch {
    // 读不了目录就当 generic。
  }
  if (names.some(name => /^JX-[A-Z]+-\d{3}\.md$/.test(name))) return JIANGXIN
  if (names.some(name => /^S[1-4]-[A-Z]+-\d{3}\.md$/.test(name))) return KUN
  return GENERIC
}

/**
 * 打开一个仓库的任务目录。
 * @param dir 仓库目录（工作区的路径或配置进来的目录）。
 * @returns 打开的仓库；没有任务目录时返回 undefined。
 * @throws TaskFileError 任务目录指到仓库外面、或者读不了时。
 */
export async function openRepo(dir: string): Promise<RepoHandle | undefined> {
  if (!isAbsolute(dir)) throw new TaskFileError('invalid-input', '仓库目录要是绝对路径')
  let root: string
  try {
    root = await fs.realpath(dir)
  } catch {
    return undefined
  }
  const nominal = join(root, 'pm', 'tasks')
  let tasksDir: string
  try {
    tasksDir = await fs.realpath(nominal)
  } catch {
    return undefined
  }
  if (tasksDir !== nominal || !isInside(root, tasksDir)) {
    throw new TaskFileError('unsupported', '任务目录是指向别处的符号链接，不读也不改')
  }
  const stat = await fs.stat(tasksDir).catch(() => undefined)
  if (stat === undefined || !stat.isDirectory()) return undefined
  return { root, tasksDir, dialect: await detectDialect(root, tasksDir) }
}

/** 一个任务文件的路径；编号先校验。 */
function taskPath(repo: RepoHandle, id: string): string {
  if (!isSafeTaskId(id)) throw new TaskFileError('invalid-input', '任务编号格式不对')
  const path = join(repo.tasksDir, `${id}.md`)
  // 编号里没有路径字符，这一步按理不会失败；留着当最后一道闸。
  if (!isInside(repo.tasksDir, path) || path === repo.tasksDir) throw new TaskFileError('invalid-input', '任务编号格式不对')
  return path
}

/** 读一个文件：不跟符号链接，限大小，按 UTF-8 解码（坏字节按坏文件算）。 */
async function readNoFollow(path: string, notFound: string): Promise<string> {
  let handle: fs.FileHandle
  try {
    handle = await fs.open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  } catch (error) {
    throw ioError(error, notFound)
  }
  try {
    const stat = await handle.stat()
    if (!stat.isFile()) throw new TaskFileError('unsupported', '这不是普通文件')
    if (stat.size > MAX_TASK_BYTES) throw new TaskFileError('malformed', '任务文件太大了')
    const buffer = await handle.readFile()
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer)
    return text
  } catch (error) {
    if (error instanceof TypeError) throw new TaskFileError('malformed', '任务文件不是 UTF-8 文本')
    throw ioError(error, notFound)
  } finally {
    await handle.close()
  }
}

/** 一个任务文件的原文和版本。 */
export interface TaskText {
  id: string
  text: string
  revision: string
  /** 文件的绝对路径（给「打开任务文件」用）。 */
  path: string
}

/**
 * 读一个任务文件。
 * @param repo 打开的仓库。
 * @param id 任务编号。
 */
export async function readTaskText(repo: RepoHandle, id: string): Promise<TaskText> {
  const path = taskPath(repo, id)
  const text = await readNoFollow(path, '没有这个任务')
  return { id, text, revision: revisionOf(text), path }
}

/** 列目录的结果：读得了的任务文件，和读不了的文件名与原因。 */
export interface TaskTexts {
  items: TaskText[]
  problems: { file: string; message: string }[]
}

/**
 * 读任务目录里的全部任务文件（`<编号>.md`，按文件名排序）。符号链接、太大、不是 UTF-8 的记进 problems。
 * @param repo 打开的仓库。
 */
export async function readAllTaskTexts(repo: RepoHandle): Promise<TaskTexts> {
  let entries: import('node:fs').Dirent[]
  try {
    entries = await fs.readdir(repo.tasksDir, { withFileTypes: true })
  } catch (error) {
    throw ioError(error, '没有任务目录')
  }
  const items: TaskText[] = []
  const problems: TaskTexts['problems'] = []
  const names = entries.filter(entry => entry.name.endsWith('.md')).map(entry => entry).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  for (const entry of names.slice(0, MAX_TASK_FILES)) {
    const id = entry.name.slice(0, -3)
    if (!isSafeTaskId(id)) {
      problems.push({ file: entry.name, message: '文件名不是任务编号' })
      continue
    }
    if (entry.isSymbolicLink()) {
      problems.push({ file: entry.name, message: '是符号链接，不读' })
      continue
    }
    try {
      items.push(await readTaskText(repo, id))
    } catch (error) {
      problems.push({ file: entry.name, message: error instanceof TaskFileError ? error.message : '读不了' })
    }
  }
  if (names.length > MAX_TASK_FILES) problems.push({ file: '', message: `任务文件超过 ${MAX_TASK_FILES} 个，只读了前 ${MAX_TASK_FILES} 个` })
  return { items, problems }
}

/** 在任务目录里写一个临时文件，返回它的路径。 */
async function writeTemp(repo: RepoHandle, id: string, text: string): Promise<string> {
  const temp = join(repo.tasksDir, `.${id}.md.${randomBytes(6).toString('hex')}.tmp`)
  const handle = await fs.open(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o644)
  try {
    await handle.writeFile(text, 'utf8')
    await handle.sync()
  } finally {
    await handle.close()
  }
  return temp
}

/**
 * 改写一个已有的任务文件：读出、交给 edit 改、再原子地写回。
 * @param repo 打开的仓库。
 * @param id 任务编号。
 * @param edit 拿到原文，返回新的全文。
 * @param expectedRevision 页面看到的版本；给了而对不上就不写，回 conflict。
 * @returns 写回以后的原文和版本。
 */
export async function updateTaskText(
  repo: RepoHandle, id: string, edit: (text: string) => string, expectedRevision?: string,
): Promise<TaskText> {
  const current = await readTaskText(repo, id)
  if (expectedRevision !== undefined && expectedRevision !== current.revision) {
    throw new TaskFileError('conflict', '任务文件刚被别处改过，请刷新后再试')
  }
  const next = edit(current.text)
  if (Buffer.byteLength(next, 'utf8') > MAX_TASK_BYTES) throw new TaskFileError('invalid-input', '改完的任务文件太大了')
  if (next === current.text) return current
  let temp: string | undefined
  try {
    temp = await writeTemp(repo, id, next)
    // 改名以前再看一眼：目标还得是普通文件，并且没被别处改过。
    const stat = await fs.lstat(current.path)
    if (!stat.isFile()) throw new TaskFileError('unsupported', '这不是普通文件')
    const again = await readNoFollow(current.path, '没有这个任务')
    if (again !== current.text) throw new TaskFileError('conflict', '任务文件刚被别处改过，请刷新后再试')
    await fs.rename(temp, current.path)
    temp = undefined
  } catch (error) {
    throw ioError(error, '没有这个任务')
  } finally {
    if (temp !== undefined) await fs.unlink(temp).catch(() => undefined)
  }
  return { id, text: next, revision: revisionOf(next), path: current.path }
}

/**
 * 新建一个任务文件：已经存在就失败（code 为 exists），调用方换下一个编号再试。
 * @param repo 打开的仓库。
 * @param id 新编号。
 * @param text 全文。
 */
export async function createTaskText(repo: RepoHandle, id: string, text: string): Promise<TaskText> {
  const path = taskPath(repo, id)
  let temp: string | undefined
  try {
    temp = await writeTemp(repo, id, text)
    // link 在目标已存在时失败，不会覆盖。
    await fs.link(temp, path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException | null)?.code === 'EEXIST') throw new TaskFileError('exists', '这个编号已经有任务了')
    throw ioError(error, '没有任务目录')
  } finally {
    if (temp !== undefined) await fs.unlink(temp).catch(() => undefined)
  }
  return { id, text, revision: revisionOf(text), path }
}

/**
 * 仓库里某个相对路径存不存在（新建任务时查 refs，照 pm.py validate）。路径解析后必须还在仓库里。
 * @param repo 打开的仓库。
 * @param ref refs 里的一项，`#` 后面的小节号不算。
 */
export async function refExists(repo: RepoHandle, ref: string): Promise<boolean> {
  const rel = ref.split('#')[0] ?? ''
  if (rel === '') return true
  const path = join(repo.root, rel)
  if (!isInside(repo.root, path)) return false
  try {
    const real = await fs.realpath(path)
    return isInside(repo.root, real)
  } catch {
    return false
  }
}
