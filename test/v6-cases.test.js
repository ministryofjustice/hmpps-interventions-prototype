const assert = require('node:assert/strict')
const test = require('node:test')
const nunjucks = require(require.resolve('nunjucks', { paths: [require.resolve('govuk-prototype-kit')] }))

class LayoutStub extends nunjucks.Loader {
  getSource(name) {
    if (name === 'v6/includes/layout.html') {
      return {
        src: '{% block pageTitle %}{% endblock %}{% block beforeContent %}{% endblock %}{% block content %}{% endblock %}',
        path: name,
        noCache: true
      }
    }
    return null
  }
}

const templates = new nunjucks.Environment([
  new LayoutStub(),
  new nunjucks.FileSystemLoader(['app/views', 'node_modules/@ministryofjustice/frontend', 'node_modules/govuk-frontend/dist'])
], { autoescape: true })

const handlers = new Map()
require('../app/views/v6/_routes')({
  get: (path, callback) => handlers.set(path, callback)
})

function render(query, status = 'open') {
  let result
  handlers.get(`/v6/cases/${status}`)({ query }, {
    render: (template, data) => {
      assert.equal(template, `v6/cases/${status}`)
      result = data
    }
  })
  return result
}

test('open cases show all example records without filters', () => {
  assert.equal(render({}).cases.length, 6)
})

test('name and CRN search ignores case and surrounding spaces', () => {
  assert.deepEqual(render({ caseName: '  x123456  ' }).cases.map(item => item.name), ['River, Alex'])
  assert.deepEqual(render({ caseName: 'booth' }).cases.map(item => item.crn), ['B739123'])
})

test('assigned to me shows only cases assigned to the prototype user', () => {
  const result = render({ caseAssignedToMe: 'yes' })
  assert.deepEqual(result.cases.map(item => item.name), ['River, Alex', 'Pitambar, Bilal'])
  assert.equal(result.assignedToMe, true)
})

test('search and assigned to me work together', () => {
  assert.equal(render({ caseName: 'Booth', caseAssignedToMe: 'yes' }).cases.length, 0)
  assert.deepEqual(
    render({ caseName: 'River', caseAssignedToMe: 'yes' }).cases.map(item => item.name),
    ['River, Alex']
  )
})

test('prototype kit unchecked markers do not change the checkbox selection', () => {
  assert.equal(render({ caseAssignedToMe: '_unchecked' }).cases.length, 6)
  assert.equal(render({ caseAssignedToMe: ['yes', '_unchecked'] }).cases.length, 2)
})

test('closed cases use separate records and support the same filters', () => {
  const all = render({}, 'closed')
  assert.equal(all.cases.length, 3)
  assert.deepEqual(new Set(all.cases.map(item => item.status)), new Set(['Completed', 'Withdrawn']))
  assert.deepEqual(
    render({ caseName: 'C123456', caseAssignedToMe: ['yes', '_unchecked'] }, 'closed').cases.map(item => item.name),
    ['Taylor, Morgan']
  )
  assert.equal(render({ caseName: 'River' }, 'closed').cases.length, 0)
})

test('case profiles load the matching open or closed record', () => {
  const handler = handlers.get('/referral-details/:crn')
  for (const status of ['open', 'closed']) {
    for (const record of render({}, status).cases) {
      let result
      handler({ params: { crn: record.crn } }, {
        render: (template, data) => {
          assert.equal(template, 'v6/cases/details')
          result = data
        }
      })
      assert.deepEqual(result.caseDetails, record)
      const [surname, firstName] = record.name.split(',')
      assert.equal(result.breadcrumbName, `${firstName.trim()} ${surname.trim()}`)
      assert.match(result.formattedDateOfBirth, /^\d{1,2} [A-Z][a-z]{2,3} \d{4}$/)
      assert.ok(Number.isInteger(result.age) && result.age > 0)
      assert.equal(result.casesUrl, `/v6/cases/${status}`)
    }
  }
})

test('profile age changes on the birthday', t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 1, 19, 12) })
  const handler = handlers.get('/referral-details/:crn')
  let result
  const response = { render: (template, data) => { result = data } }

  handler({ params: { crn: 'X123456' } }, response)
  assert.equal(result.formattedDateOfBirth, '20 Feb 1975')
  assert.equal(result.age, 50)

  t.mock.timers.setTime(new Date(2026, 1, 20, 12).getTime())
  handler({ params: { crn: 'X123456' } }, response)
  assert.equal(result.age, 51)
})

test('all profile pages render the selected tab and keep the case CRN in navigation', () => {
  const sections = [
    ['', 'Overview'],
    ['referral-details', 'Referral details'],
    ['appointments', 'Appointments'],
    ['action-plan', 'Action plan'],
    ['notes', 'Notes'],
    ['reports', 'Reports'],
    ['timeline', 'Timeline']
  ]

  for (const crn of ['X123456', 'C123456']) {
    for (const [section, label] of sections) {
      const path = section ? '/referral-details/:crn/:section' : '/referral-details/:crn'
      handlers.get(path)({ params: { crn, section } }, {
        render: (template, data) => {
          const html = templates.render(`${template}.html`, data)
          const activeHref = `/referral-details/${crn}${section ? `/${section}` : ''}`
          assert.match(html, new RegExp(`aria-current="page" href="${activeHref}"`))
          assert.match(html, new RegExp(`<h2 class="govuk-heading-l">${label}</h2>`))
          assert.match(html, new RegExp(`CRN:</strong> ${crn}`))
          for (const [slug] of sections) {
            const href = `/referral-details/${crn}${slug ? `/${slug}` : ''}`
            assert.ok(html.includes(`href="${href}"`), `Missing ${href}`)
          }
          if (section === 'referral-details') {
            assert.ok(html.includes(data.caseDetails.referralNumber))
          }
          if (section === 'appointments') {
            assert.match(html, /Book appointment/)
            assert.match(html, /<h3 class="govuk-heading-m">Upcoming appointments<\/h3>/)
            assert.match(html, /There are no upcoming appointments\./)
            assert.match(html, /<h3 class="govuk-heading-m">Past appointments<\/h3>/)
            assert.match(html, /There are no past appointments\./)
            assert.ok(html.indexOf('Book appointment') < html.indexOf('Upcoming appointments'))
            assert.ok(html.indexOf('Upcoming appointments') < html.indexOf('Past appointments'))
          }
          if (section === 'action-plan') {
            assert.match(html, /Create an action plan/)
            const firstName = crn === 'X123456' ? 'Alex' : 'Morgan'
            assert.ok(html.includes(`${firstName} does not have an action plan yet.`))
            assert.ok(html.indexOf('Create an action plan') < html.indexOf(`${firstName} does not have an action plan yet.`))
          }
          if (section === 'notes') {
            assert.match(html, /Add a note/)
            assert.match(html, /<h3 class="govuk-heading-m">Added notes<\/h3>/)
            assert.match(html, /No notes have been added yet\./)
            assert.ok(html.indexOf('Add a note') < html.indexOf('Added notes'))
          }
        }
      })
    }
  }
})

test('unknown profile sections return a 404', () => {
  let status
  let message
  handlers.get('/referral-details/:crn/:section')({ params: { crn: 'X123456', section: 'missing' } }, {
    status: value => {
      status = value
      return { send: text => { message = text } }
    }
  })
  assert.equal(status, 404)
  assert.equal(message, 'Page not found')
})

test('an unknown CRN returns a 404', () => {
  const handler = handlers.get('/referral-details/:crn')
  let status
  let message
  handler({ params: { crn: 'missing' } }, {
    status: value => {
      status = value
      return { send: text => { message = text } }
    }
  })
  assert.equal(status, 404)
  assert.equal(message, 'Case not found')
})
