'use strict';

/**
 * 壳自己的补丁：每次启动时生成，排在发行目录的补丁之后（最后叠，所以壳说了算）。
 * 里面只放「不管用哪个发行目录，桌面壳都必须保证」的设置，和只属于这一次启动的设置。不依赖 Electron。
 *
 * 一、默认工作区的位置（每次都有）。
 * DSH 首次使用时会在系统「文稿」目录下建 deepseek-harness/default-workspace 并登记成默认工作区
 * （packages/api/workspace-controller/src/default-directory.ts）。这个位置不跟着 DSH_HOME 走，
 * 不改的话，壳起的实例会用到用户自己那份 DSH 的默认工作区。所以壳把「文稿」目录换成自己管的目录。
 *
 * 二、平台模式的模型（只在平台模式下有，见 src/model-mode.js）。
 * 停掉 llm-pi-ai、agent-default-model、ui-settings-models 三行，插入平台模型适配器。
 * 和托管实例的补丁（apps/web/managed/host.yml）的前三行、插入适配器的那一行一样；托管实例另外停掉的
 * 插件管理、MCP 服务器管理那几行，以及固定权限默认值的那一行，桌面端这里不动。
 * 只能使用平台开放的模型，由适配器保证，两边一样。
 * 适配器写绝对路径：DSH 读补丁时，把插入行里的绝对路径和 ./、../ 开头的路径换成 file URL，
 * 相对路径按补丁文件所在的目录算（@deepseek-ai/dsh-app-boot 的 anchorInsertedPluginNames）。
 * 这个补丁在状态目录里，适配器在发行目录里，所以不能写相对路径。
 *
 * 补丁的规矩：后面的层按行覆盖前面的，而且是把这一行的整个 config 换掉，不是按键合并；
 * 只写 disabled 不写 config 的行，原来的 config 保持不动。
 * workspace-controller 这一行在 0.2.2-rc.5 里没有别的默认配置，所以只写这一个键是安全的；
 * 升级 DSH 时要重新核对这一行多了哪些键，以及上面三行的编号还在不在。
 */

const fs = require('node:fs');
const path = require('node:path');

const { MODEL_ADAPTER_ROW, PLATFORM_DISABLED_ROWS } = require('./model-mode');

/**
 * @param {object} input
 * @param {string} input.documentsDir 代替系统「文稿」目录的绝对路径
 * @param {string} [input.modelAdapter] 平台模式：平台模型适配器的绝对路径。不给就不是平台模式
 * @returns {string} 补丁文件的内容
 */
function renderShellOverlay({ documentsDir, modelAdapter }) {
  if (!path.isAbsolute(documentsDir)) throw new Error(`documentsDir 必须是绝对路径：${documentsDir}`);
  if (modelAdapter !== undefined && !path.isAbsolute(modelAdapter)) throw new Error(`modelAdapter 必须是绝对路径：${modelAdapter}`);
  const lines = [
    '# 这个文件由桌面壳在每次启动时生成，手改会被覆盖。来源：apps/desktop/src/overlay.js',
    '- id: workspace-controller',
    '  config:',
    // JSON 字符串同时也是合法的 YAML 双引号字符串，路径里有空格或中文也不会出错。
    `    documentsDirectory: ${JSON.stringify(documentsDir)}`,
  ];
  if (modelAdapter !== undefined) {
    lines.push(
      '# 平台模式：模型清单来自平台，经壳里的本机模型中转取用。来源：apps/desktop/src/model-mode.js',
      ...PLATFORM_DISABLED_ROWS.flatMap((id) => [`- id: ${id}`, '  disabled: true']),
      '- insert:',
      `    - id: ${MODEL_ADAPTER_ROW}`,
      `      name: ${JSON.stringify(modelAdapter)}`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * 把壳的补丁写到状态目录里，返回文件路径。
 * @param {object} input
 * @param {string} input.generatedDir
 * @param {string} input.documentsDir
 * @param {string} [input.modelAdapter]
 * @returns {string}
 */
function writeShellOverlay({ generatedDir, documentsDir, modelAdapter }) {
  fs.mkdirSync(generatedDir, { recursive: true });
  const file = path.join(generatedDir, 'zz-desktop-shell.yml');
  fs.writeFileSync(file, renderShellOverlay({ documentsDir, modelAdapter }));
  return file;
}

module.exports = { renderShellOverlay, writeShellOverlay };
