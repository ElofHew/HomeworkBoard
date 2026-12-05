/**
 * 状态层入口：真正的实现拆在 ./state/ 下，这里只汇总导出一次。
 *
 *   schema.js     数据形状、默认值、schema 号
 *   store.js      内存状态与读写
 *   records.js    词表/科目/内置项、按天的作业与通知、汇总
 *   appearance.js 主题、配色、缩放、背景、字体
 *
 * 其它文件照旧 `from './state.js'` 引入即可；
 * 新代码想少加载一点，可以直接从具体模块引入。
 */
export * from './state/schema.js';
export * from './state/store.js';
export * from './state/records.js';
export * from './state/appearance.js';
export { uid } from './util.js';
