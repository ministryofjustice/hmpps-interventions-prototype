const assert = require('node:assert/strict')
const test = require('node:test')

function routesFor(version) {
  const routes = new Map()
  const router = {
    get: (path, handler) => routes.set(`GET ${path}`, handler),
    post: (path, handler) => routes.set(`POST ${path}`, handler)
  }
  require(`../app/views/archive/${version}/_routes`)(router)
  return routes
}

test('archived referral routes retain their branching', () => {
  for (const version of ['v1', 'v2', 'v5']) {
    const handler = routesFor(version).get(`POST /archive/${version}/pp/referral-type-prison`)
    assert.ok(handler, `missing archived ${version} route`)
    let destination
    handler(
      { session: { data: { 'referral-type': 'community' } } },
      { redirect: value => { destination = value } }
    )
    assert.equal(destination, 'make-a-referral-community')
  }
})

test('archived cancellation route renders and redirects within v4', () => {
  const routes = routesFor('v4')
  let template
  routes.get('GET /archive/v4/pp/cancellation-request')({}, { render: value => { template = value } })
  assert.equal(template, 'archive/v4/pp/cancellation-request')

  let destination
  routes.get('POST /archive/v4/pp/cancellation-request')(
    { session: { data: { 'do-you-want-to-cancel': 'no' } } },
    { redirect: value => { destination = value } }
  )
  assert.equal(destination, 'case-progress-assigned-alex-no-cancellation')
})

test('archived session feedback routes retain their branching', () => {
  const cases = [
    ['v3', '/archive/v3/sp/did-they-attend-answer', { 'did-the-session-happen': 'yes', 'did-they-attend': 'yes' }, 'session-happen'],
    ['IPB-265', '/archive/IPB-265/sp/did-they-come-to-session', { 'did-they-come-to-session': 'No' }, 'did-not-attend']
  ]
  for (const [version, path, data, expected] of cases) {
    const handler = routesFor(version).get(`POST ${path}`)
    assert.ok(handler, `missing archived route ${path}`)
    let destination
    handler({ session: { data } }, { redirect: value => { destination = value } })
    assert.equal(destination, expected)
  }
})
