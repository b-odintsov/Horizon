// Expose the production planner's functions in memory, before the macOS bridge loads a file.
const fs = require('node:fs')
const path = require('node:path')
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8')
const model = read('model.js').replaceAll('export ', '')
const app = read('native/site.js')
const marker = 'async function initPlanner() {'
const start = app.indexOf(marker)
const end = app.indexOf('try {await loadPlan()}')
if (start < 0 || end < start) throw Error('Check the planner initialization in tests/helper.cjs')
const init = app.slice(start + marker.length, end)
const document = { addEventListener() {}, querySelector() { return null }, querySelectorAll() { return [] } }
const window = { addEventListener() {} }

module.exports = names => {
  const logic = [
    model, init, 'db = example(); render = () => {}; save = () => {};',
    'return {' + names + '}'
  ].join('\n')
  return new Function('document', 'window', 'ICONS', 'matchMedia', logic)(
    document, window, {}, () => ({ matches: false, addEventListener() {} })
  )
}
