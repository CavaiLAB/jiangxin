// 在实例普通运行用户下通过 stdin 执行。stdout 只由外侧的内存扫描器读取。
const fs = require('node:fs')
let launcher = false
let runtime = false
for (const pid of fs.readdirSync('/proc').filter((value) => /^\d+$/.test(value) && Number(value) !== process.pid)) {
  const path = '/proc/' + pid
  try {
    if (fs.statSync(path).uid !== process.getuid()) continue
    const argv = fs.readFileSync(path + '/cmdline', 'utf8').split('\0')
    const environment = fs.readFileSync(path + '/environ')
    if (!environment.length) process.exit(2)
    const marker = Buffer.from('JX_ACCEPTANCE_PROBE=' + process.env.JX_ACCEPTANCE_PROBE + '\0')
    if (argv.some((a) => a.endsWith('/managed/start.mjs'))) launcher = environment.includes(marker)
    if (argv.some((a) => a.endsWith('/dsh')) && argv.includes('web')) runtime = environment.includes(marker)
    fs.writeSync(1, environment)
  } catch (err) {
    if (err.code !== 'ENOENT' && err.code !== 'ESRCH') process.exit(3)
  }
}
if (!launcher || !runtime) process.exit(4)
