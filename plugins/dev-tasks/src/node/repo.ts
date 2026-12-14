/**
 * 读写一个仓库的任务目录。宿主一半和连接器共用。
 *
 * 安全上的几条：
 * - 只碰 `<仓库>/pm/tasks/<编号>.md`。编号先按格式校验（只有大写字母、数字、短横线），再拼路径。
 * - 仓库目录和任务目录都取真实路径，任务目录必须还在仓库目录里面（`pm` 或 `pm/tasks` 是指向别处的符号链接就不认）。
 * - 任务文件本身是符号链接的不读不写；读用 O_NOFOLLOW 打开，防止查完以后被换成链接。
 * - 只读普通文件：打开时带 O_NONBLOCK（命名管道不会卡住 open），打开后 fstat，不是普通文件就拒。列目录也只认普通文件。
 * - 写入先写同目录下的临时文件（O_EXCL 新建），再改名替换；新建用硬链接落位，目标已存在就失败，不会盖掉别人刚建的同号任务。
 *   改写沿用原文件的权限。
 * - 打开仓库时记下仓库目录、`pm`、`pm/tasks` 的设备号与 inode；每次读写前后逐级 lstat、再取一次真实路径复核，
 *   对不上（目录被挪走、换成了符号链接）就不用这次的结果，刚写的文件按 inode 认出来删掉，报错。
 *   Node 没有 openat 这类按目录句柄的调用，这只能把「查过以后被换掉」的窗口缩小，不能完全关上（见 README 的安全一节）。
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

/** 一个文件或目录是哪一个：设备号加 inode。 */
interface FileIdentity {
  dev: bigint
  ino: bigint
}

/** 打开的一个仓库：真实路径、任务目录、方言。 */
export interface RepoHandle {
  /** 仓库目录的真实路径。 */
  root: string
  /** 任务目录的真实路径。 */
  tasksDir: string
  dialect: Dialect
  /** 打开时记下的仓库目录、pm、pm/tasks 是哪一个，读写前后拿来复核。 */
  readonly guard: { root: FileIdentity; pm: FileIdentity; tasks: FileIdentity }
}

const MOVED = '任务目录刚被挪动或替换过，这次没有读写，请刷新后再试'

/** lstat 一个目录，返回它是哪一个；不是目录（包括符号链接）返回 undefined。 */
async function dirIdentity(path: string): Promise<FileIdentity | undefined> {
  try {
    const stat = await fs.lstat(path, { bigint: true })
    if (!stat.isDirectory() || await fs.realpath(path) !== path) return undefined
    return { dev: stat.dev, ino: stat.ino }
  } catch {
    return undefined
  }
}

const sameFile = (a: FileIdentity | undefined, b: FileIdentity): boolean => a !== undefined && a.dev === b.dev && a.ino === b.ino

/**
 * 复核仓库目录、pm、pm/tasks 还是打开时的那几个，任务目录的真实路径也没变。
 * @throws TaskFileError 对不上时（code 为 conflict）。
 */
async function verifyDirs(repo: RepoHandle): Promise<void> {
  const ok = sameFile(await dirIdentity(repo.root), repo.guard.root)
    && sameFile(await dirIdentity(join(repo.root, 'pm')), repo.guard.pm)
    && sameFile(await dirIdentity(repo.tasksDir), repo.guard.tasks)
    && await fs.realpath(repo.tasksDir).then(real => real === repo.tasksDir, () => false)
  if (!ok) throw new TaskFileError('conflict', MOVED)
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
 * 打开一个普通文件来读：不跟符号链接；带 O_NONBLOCK，命名管道之类不会卡住 open；打开后 fstat，不是普通文件就关掉、报错。
 * @throws TaskFileError 不是普通文件时（code 为 unsupported）；系统错误原样抛，调用方再换成短句。
 */
async function openRegular(path: string): Promise<fs.FileHandle> {
  const handle = await fs.open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = await handle.stat()
    if (!stat.isFile()) throw new TaskFileError('unsupported', '这不是普通文件')
  } catch (error) {
    await handle.close()
    throw error
  }
  return handle
}

/**
 * 看仓库用的是哪一边的看板：有匠心的 tools/pm.py 是匠心，有 scripts/pm.py 是 Kun，都没有就按编号猜，猜不出是 generic。
 * 只读脚本开头的一小段，不执行。
 */
async function detectDialect(root: string, tasksDir: string): Promise<Dialect> {
  const head = async (path: string): Promise<string | undefined> => {
    try {
      if (await fs.realpath(path) !== path) return undefined
      const handle = await openRegular(path)
      try {
        const buffer = Buffer.alloc(16 * 1024)
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
        return await fs.realpath(path) === path ? buffer.subarray(0, bytesRead).toString('utf8') : undefined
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
    const entries = await fs.readdir(tasksDir, { withFileTypes: true })
    names = entries.filter(entry => entry.isFile()).map(entry => entry.name)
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
  const guard = { root: await dirIdentity(root), pm: await dirIdentity(join(root, 'pm')), tasks: await dirIdentity(tasksDir) }
  if (guard.root === undefined || guard.pm === undefined || guard.tasks === undefined) {
    // 刚取完真实路径就变了：不是目录了，或者换成了符号链接。
    if (await fs.stat(tasksDir).then(stat => !stat.isDirectory(), () => true)) return undefined
    throw new TaskFileError('unsupported', '任务目录是指向别处的符号链接，不读也不改')
  }
  const repo: RepoHandle = { root, tasksDir, dialect: GENERIC, guard: { root: guard.root, pm: guard.pm, tasks: guard.tasks } }
  await verifyDirs(repo)
  repo.dialect = await detectDialect(root, tasksDir)
  await verifyDirs(repo)
  return repo
}

/** 一个任务文件的路径；编号先校验。 */
function taskPath(repo: RepoHandle, id: string): string {
  if (!isSafeTaskId(id)) throw new TaskFileError('invalid-input', '任务编号格式不对')
  const path = join(repo.tasksDir, `${id}.md`)
  // 编号里没有路径字符，这一步按理不会失败；留着当最后一道闸。
  if (!isInside(repo.tasksDir, path) || path === repo.tasksDir) throw new TaskFileError('invalid-input', '任务编号格式不对')
  return path
}

/** 读出来的文件：原文和权限位。 */
interface ReadResult {
  text: string
  mode: number
}

/** 读一个文件：只读普通文件，不跟符号链接，分块边读边限大小，按 UTF-8 解码（坏字节按坏文件算）。 */
async function readNoFollow(path: string, notFound: string): Promise<ReadResult> {
  let handle: fs.FileHandle
  try {
    handle = await openRegular(path)
  } catch (error) {
    throw ioError(error, notFound)
  }
  try {
    const stat = await handle.stat()
    if (stat.size > MAX_TASK_BYTES) throw new TaskFileError('malformed', '任务文件太大了')
    const buffer = Buffer.alloc(stat.size + 1)
    let size = 0
    while (size < buffer.length) {
      const { bytesRead } = await handle.read(buffer, size, buffer.length - size, size)
      if (bytesRead === 0) break
      size += bytesRead
    }
    if (size !== stat.size) throw new TaskFileError('conflict', '读取时文件大小改变，请刷新后再试')
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer.subarray(0, size))
    return { text, mode: stat.mode & 0o7777 }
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
  /** 文件的权限位，写回时沿用。 */
  mode: number
}

/**
 * 读一个任务文件。
 * @param repo 打开的仓库。
 * @param id 任务编号。
 */
export async function readTaskText(repo: RepoHandle, id: string): Promise<TaskText> {
  const path = taskPath(repo, id)
  await verifyDirs(repo)
  const { text, mode } = await readNoFollow(path, '没有这个任务')
  // 读完再核一次：读的过程中目录被换过，读到的可能是别处的文件，不用。
  await verifyDirs(repo)
  return { id, text, revision: revisionOf(text), path, mode }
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
  await verifyDirs(repo)
  try {
    entries = await fs.readdir(repo.tasksDir, { withFileTypes: true })
  } catch (error) {
    throw ioError(error, '没有任务目录')
  }
  const items: TaskText[] = []
  const problems: TaskTexts['problems'] = []
  const names = entries.filter(entry => entry.name.endsWith('.md')).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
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
    if (!entry.isFile()) {
      // 目录、命名管道、套接字等：不打开。
      problems.push({ file: entry.name, message: '不是普通文件，不读' })
      continue
    }
    try {
      items.push(await readTaskText(repo, id))
    } catch (error) {
      problems.push({ file: entry.name, message: error instanceof TaskFileError ? error.message : '读不了' })
    }
  }
  if (names.length > MAX_TASK_FILES) problems.push({ file: '', message: `任务文件超过 ${MAX_TASK_FILES} 个，只读了前 ${MAX_TASK_FILES} 个` })
  await verifyDirs(repo)
  return { items, problems }
}

/**
 * 只列任务目录里已占用的 `<编号>.md` 文件名（不读文件内容），给新建任务取号与检查依赖用。
 * @param repo 打开的仓库。
 */
export async function listTaskIds(repo: RepoHandle): Promise<{ all: string[]; readable: string[] }> {
  await verifyDirs(repo)
  let entries: import('node:fs').Dirent[]
  try {
    entries = await fs.readdir(repo.tasksDir, { withFileTypes: true })
  } catch (error) {
    throw ioError(error, '没有任务目录')
  }
  await verifyDirs(repo)
  const all: string[] = []
  const readable: string[] = []
  for (const entry of entries) {
    if (!entry.name.endsWith('.md')) continue
    const id = entry.name.slice(0, -3)
    if (!isSafeTaskId(id)) continue
    all.push(id)
    if (!entry.isSymbolicLink() && entry.isFile()) readable.push(id)
  }
  return { all, readable }
}

/** 写好的临时文件：路径和它是哪一个（按 inode 认，路径可能被换到别处）。 */
interface TempFile {
  path: string
  id: FileIdentity
  mode: number
}

/**
 * 在任务目录里写一个临时文件。
 * @param mode 给了就设成这个权限（改写时沿用原文件的）；不给按 0o666 减去 umask，和 pm.py 新建文件一样。
 */
async function writeTemp(repo: RepoHandle, id: string, text: string, mode?: number): Promise<TempFile> {
  const path = join(repo.tasksDir, `.${id}.md.${randomBytes(6).toString('hex')}.tmp`)
  await verifyDirs(repo)
  const handle = await fs.open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, mode ?? 0o666)
  let temp: TempFile | undefined
  try {
    const stat = await handle.stat({ bigint: true })
    temp = { path, id: { dev: stat.dev, ino: stat.ino }, mode: mode ?? Number(stat.mode & 0o7777n) }
    await verifyDirs(repo)
    await handle.writeFile(text, 'utf8')
    if (mode !== undefined) await handle.chmod(mode)
    await handle.sync()
    await verifyDirs(repo)
    return temp
  } catch (error) {
    if (temp !== undefined) await removeIfOurs(path, temp)
    throw error
  } finally {
    await handle.close()
  }
}

/** 路径上现在的文件是不是 temp 这一个（不跟符号链接）。 */
async function isOurFile(path: string, temp: TempFile): Promise<boolean> {
  try {
    const stat = await fs.lstat(path, { bigint: true })
    return stat.isFile() && stat.dev === temp.id.dev && stat.ino === temp.id.ino
  } catch {
    return false
  }
}

/** 删掉路径上的文件，但只在它确实是我们写的那一个时（目录被换过时，按路径删可能删到别人的文件）。 */
async function removeIfOurs(path: string, temp: TempFile): Promise<void> {
  if (await isOurFile(path, temp)) await fs.unlink(path).catch(() => undefined)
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
  let temp: TempFile | undefined
  let renamed = false
  try {
    temp = await writeTemp(repo, id, next, current.mode)
    await verifyDirs(repo)
    if (!await isOurFile(temp.path, temp)) throw new TaskFileError('conflict', MOVED)
    // 改名以前再看一眼：目标还得是普通文件，并且没被别处改过。
    const again = await readNoFollow(current.path, '没有这个任务')
    if (again.text !== current.text || again.mode !== current.mode) throw new TaskFileError('conflict', '任务文件刚被别处改过，请刷新后再试')
    await verifyDirs(repo)
    await fs.rename(temp.path, current.path)
    renamed = true
    // 改完再核：目录还是原来的，路径上的文件也是刚写的那一个。对不上说明这次写到了别处。
    await verifyDirs(repo)
    if (!await isOurFile(current.path, temp)) throw new TaskFileError('conflict', MOVED)
  } catch (error) {
    if (temp !== undefined) {
      // 没改名：删临时文件；改了名：只在路径上的确实是我们写的那一个时删（写到了别处的那份）。
      await removeIfOurs(renamed ? current.path : temp.path, temp)
    }
    throw ioError(error, '没有这个任务')
  }
  return { id, text: next, revision: revisionOf(next), path: current.path, mode: current.mode }
}

/**
 * 新建一个任务文件：已经存在就失败（code 为 exists），调用方换下一个编号再试。
 * @param repo 打开的仓库。
 * @param id 新编号。
 * @param text 全文。
 */
export async function createTaskText(repo: RepoHandle, id: string, text: string): Promise<TaskText> {
  const path = taskPath(repo, id)
  let temp: TempFile | undefined
  let linked = false
  try {
    await verifyDirs(repo)
    temp = await writeTemp(repo, id, text)
    await verifyDirs(repo)
    if (!await isOurFile(temp.path, temp)) throw new TaskFileError('conflict', MOVED)
    // link 在目标已存在时失败，不会覆盖。
    await fs.link(temp.path, path)
    linked = true
    await verifyDirs(repo)
    if (!await isOurFile(path, temp)) throw new TaskFileError('conflict', MOVED)
  } catch (error) {
    if (temp !== undefined && linked) await removeIfOurs(path, temp)
    if ((error as NodeJS.ErrnoException | null)?.code === 'EEXIST') throw new TaskFileError('exists', '这个编号已经有任务了')
    throw ioError(error, '没有任务目录')
  } finally {
    if (temp !== undefined) await removeIfOurs(temp.path, temp)
  }
  return { id, text, revision: revisionOf(text), path, mode: temp.mode }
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
