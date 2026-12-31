const assert = require('node:assert/strict')
const test = require('node:test')
const { execFileSync } = require('node:child_process')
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
const postHandlers = new Map()
require('../app/views/v6/_routes')({
  get: (path, callback) => handlers.set(path, callback),
  post: (path, callback) => postHandlers.set(path, callback)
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
            assert.ok(html.includes(`href="/referral-details/${crn}/appointments/book"`))
            assert.match(html, /<h3 class="govuk-heading-m">Upcoming appointments<\/h3>/)
            assert.match(html, /There are no upcoming appointments\./)
            assert.match(html, /<h3 class="govuk-heading-m">Past appointments<\/h3>/)
            assert.match(html, /There are no past appointments\./)
            assert.ok(html.indexOf('Book appointment') < html.indexOf('Upcoming appointments'))
            assert.ok(html.indexOf('Upcoming appointments') < html.indexOf('Past appointments'))
          }
          if (section === 'action-plan') {
            assert.match(html, /Create an action plan/)
            assert.ok(html.includes(`href="/referral-details/${crn}/action-plan/create"`))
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

test('action-plan creation starts the standalone area-of-need journey', () => {
  handlers.get('/referral-details/:crn/action-plan/create')({ params: { crn: 'X123456' }, session: {} }, {
    render: (template, data) => {
      assert.equal(template, 'v6/action-plans/area-of-need')
      assert.equal(data.backUrl, '/referral-details/X123456/action-plan')
      const html = templates.render(`${template}.html`, data)
      assert.match(html, /Area of need/)
      assert.match(html, /Show the needs identified in the referral/)
      assert.ok(html.includes('Thinking behaviours and attitudes'))
      for (const need of [
        'Accommodation',
        'Employment and education',
        'Finances',
        'Personal relationships and community',
        'Drug use',
        'Alcohol use',
        'Health and wellbeing'
      ]) {
        assert.ok(html.includes(need), `Missing need: ${need}`)
      }
      assert.deepEqual(
        [...html.matchAll(/class="govuk-radios__input"[^>]*value="([^"]+)"/g)].map(match => match[1]),
        [
          'Accommodation',
          'Employment and education',
          'Finances',
          'Drug use',
          'Alcohol use',
          'Health and wellbeing',
          'Personal relationships and community'
        ]
      )
      assert.match(html, /Select one option\. You can select more needs later\./)
      assert.match(html, /type="submit"[\s\S]*Continue/)
      assert.ok(html.includes('href="/referral-details/X123456/action-plan"'))
      assert.doesNotMatch(html, /moj-sub-navigation|govuk-breadcrumbs/)
    }
  })
})

test('area of need sends choices with alternatives to outcomes and predefined needs to activities', () => {
  const post = postHandlers.get('/referral-details/:crn/action-plan/create')
  const session = {}
  for (const [need, slug] of [
    ['Accommodation', 'accommodation'],
    ['Personal relationships and community', 'personal-relationships-and-community']
  ]) {
    post({ params: { crn: 'X123456' }, body: { _need: need }, session }, {
      redirect: url => assert.equal(
        url,
        `/referral-details/X123456/action-plan/create/outcome/${slug}`
      )
    })
  }
  for (const [need, slug] of [
    ['Employment and education', 'employment-and-education'],
    ['Finances', 'finances'],
    ['Drug use', 'drug-use'],
    ['Alcohol use', 'alcohol-use'],
    ['Health and wellbeing', 'health-and-wellbeing']
  ]) {
    post({ params: { crn: 'X123456' }, body: { _need: need }, session }, {
      redirect: url => assert.equal(
        url,
        `/referral-details/X123456/action-plan/create/activity/${slug}/0`
      )
    })
  }
})

test('select outcome shows the correct case-specific options for each supported need', () => {
  const get = handlers.get('/referral-details/:crn/action-plan/create/outcome/:need')
  const cases = [
    [
      'accommodation',
      'I want to secure and maintain settled and suitable accommodation.',
      'I want to manage my tenancy and prevent rent arrears or other debts while I am in custody.'
    ],
    [
      'personal-relationships-and-community',
      'I want to improve my relationships with my family or other people who support me.',
      'I want to access support to help with my family relationships and circumstances, and to help me prepare for any changes that may affect me when I leave custody.'
    ]
  ]

  for (const [need, firstOption, secondOption] of cases) {
    get({ params: { crn: 'X123456', need } }, {
      render: (template, data) => {
        assert.equal(template, 'v6/action-plans/select-outcome')
        assert.equal(data.actionPlanTitle, 'Select an outcome')
        const html = templates.render(`${template}.html`, data)
        assert.match(html, /Which outcome is appropriate for Alex\?/)
        assert.match(html, /Select one option\./)
        assert.ok(html.includes(firstOption))
        assert.ok(html.includes(secondOption))
        assert.equal(data.outcomeItems.length, 2)
        assert.ok(html.includes('href="/referral-details/X123456/action-plan/create"'))
      }
    })
  }
})

test('selecting an outcome continues to Add an activity', () => {
  const post = postHandlers.get('/referral-details/:crn/action-plan/create/outcome/:need')
  const getActivity = handlers.get('/referral-details/:crn/action-plan/create/activity/:need/:outcome')
  for (const need of ['accommodation', 'personal-relationships-and-community']) {
    let outcomeItems
    handlers.get('/referral-details/:crn/action-plan/create/outcome/:need')({
      params: { crn: 'X123456', need }
    }, {
      render: (template, data) => { outcomeItems = data.outcomeItems }
    })

    for (const item of outcomeItems) {
      post({
        params: { crn: 'X123456', need },
        body: { _outcome: item.value }
      }, {
        redirect: url => {
          assert.equal(url, `/referral-details/X123456/action-plan/create/activity/${need}/${item.value}`)
          getActivity({
            params: { crn: 'X123456', need, outcome: url.split('/').pop() }
          }, {
            render: (template, data) => {
              assert.equal(template, 'v6/action-plans/add-activity')
              assert.equal(data.outcome, item.text)
              assert.ok(templates.render(`${template}.html`, data).includes(item.text))
            }
          })
        }
      })
    }
  }

  let status
  post({
    params: { crn: 'X123456', need: 'accommodation' },
    body: {}
  }, {
    status: value => {
      status = value
      return {
        render: (template, data) => {
          assert.equal(template, 'v6/action-plans/select-outcome')
          assert.equal(data.error, 'Select an outcome')
          assert.match(templates.render(`${template}.html`, data), /There is a problem/)
        }
      }
    }
  })
  assert.equal(status, 400)
})

test('Add an activity shows the selected need and predefined or chosen outcome', () => {
  const get = handlers.get('/referral-details/:crn/action-plan/create/activity/:need/:outcome')
  const cases = [
    ['accommodation', '0', 'Accommodation', 'I want to secure and maintain settled and suitable accommodation.'],
    ['accommodation', '1', 'Accommodation', 'I want to manage my tenancy and prevent rent arrears or other debts while I am in custody.'],
    ['employment-and-education', '0', 'Employment and education', 'I want to find and keep suitable employment, or take steps towards employment through education, training, or other opportunities.'],
    ['finances', '0', 'Finances', 'I want to improve my financial situation by reducing debt, managing my money better and accessing the benefits I am entitled to.'],
    ['drug-use', '0', 'Drug use', 'I want to make progress in my recovery from drug or alcohol dependency or gambling.'],
    ['alcohol-use', '0', 'Alcohol use', 'I want to make progress in my recovery from drug or alcohol dependency or gambling.'],
    ['health-and-wellbeing', '0', 'Health and wellbeing', 'I want to find positive ways to spend my time and to build supportive social networks.'],
    ['personal-relationships-and-community', '0', 'Personal relationships and community', 'I want to improve my relationships with my family or other people who support me.'],
    ['personal-relationships-and-community', '1', 'Personal relationships and community', 'I want to access support to help with my family relationships and circumstances, and to help me prepare for any changes that may affect me when I leave custody.']
  ]

  for (const [need, outcomeIndex, areaOfNeed, outcome] of cases) {
    get({ params: { crn: 'X123456', need, outcome: outcomeIndex } }, {
      render: (template, data) => {
        assert.equal(template, 'v6/action-plans/add-activity')
        assert.equal(data.actionPlanTitle, 'Add an activity')
        assert.equal(data.areaOfNeed, areaOfNeed)
        assert.equal(data.outcome, outcome)
        const html = templates.render(`${template}.html`, data)
        assert.match(html, /Add an activity/)
        assert.ok(html.includes(`<strong>Area of need:</strong> ${areaOfNeed}`))
        assert.ok(html.includes(`<strong>Outcome:</strong> ${outcome}`))
        assert.match(html, /Who will deliver the activity\?/)
        assert.match(html, /For example, the name of the organisation or person running the activity\./)
        assert.match(html, /What does the activity involve\?/)
        assert.match(html, /class="govuk-input" id="activity-deliverer"/)
        assert.match(html, /class="govuk-textarea" id="activity-description"/)
        assert.match(html, /Save and continue/)
      }
    })
  }
})

test('saving an activity plays back session data and restores it for changes', () => {
  const base = '/referral-details/:crn/action-plan/create/activity/:need/:outcome'
  const params = { crn: 'X123456', need: 'accommodation', outcome: '1' }
  const session = {}
  const activityUrl = '/referral-details/X123456/action-plan/create/activity/accommodation/1'
  handlers.get(`${base}/review`)({ params, session }, {
    redirect: url => assert.equal(url, activityUrl)
  })

  postHandlers.get(base)({
    params,
    session,
    body: {
      _activityDeliverer: '  Probation practitioner  ',
      _activityDescription: 'Set up appointments with housing agencies <script>alert(1)</script>'
    }
  }, { redirect: url => assert.equal(url, `${activityUrl}/review`) })

  handlers.get(`${base}/review`)({ params, session }, {
    render: (template, data) => {
      assert.equal(template, 'v6/action-plans/activities')
      assert.equal(data.backUrl, `${activityUrl}?edit=0`)
      const html = templates.render(`${template}.html`, data)
      assert.match(html, /class="govuk-grid-column-full"/)
      assert.match(html, /Probation practitioner/)
      assert.match(html, /Set up appointments with housing agencies &lt;script&gt;/)
      assert.doesNotMatch(html, /<script>/)
      assert.match(html, /Who will deliver this/)
      assert.match(html, /Activity details/)
      assert.match(html, /Do you want to add another activity\?/)
      assert.doesNotMatch(html, /govuk-radios--small/)
      assert.ok(html.includes(`href="${activityUrl}?edit=0"`))
      assert.ok(html.includes(`action="${activityUrl}/remove"`))
    }
  })
  handlers.get(base)({ params, session, query: { edit: '0' } }, {
    render: (template, data) => {
      const html = templates.render(`${template}.html`, data)
      assert.match(html, /value="Probation practitioner"/)
      assert.match(html, /Set up appointments with housing agencies &lt;script&gt;/)
    }
  })
  handlers.get(`${base}/review`)({ params: { ...params, crn: 'C123456' }, session }, {
    redirect: url => assert.equal(url, activityUrl.replace('X123456', 'C123456'))
  })
  postHandlers.get(`${base}/remove`)({ params, session, body: { _activityIndex: '0' } }, {
    redirect: url => assert.equal(url, `${activityUrl}/remove/0`)
  })
  postHandlers.get(`${base}/remove/:index`)({
    params: { ...params, index: '0' }, session, body: { _removeActivity: 'yes' }
  }, {
    redirect: url => assert.equal(url, '/referral-details/X123456/action-plan')
  })
  handlers.get(`${base}/review`)({ params, session }, {
    redirect: url => assert.equal(url, activityUrl)
  })
})

test('adding another activity loops to a blank form and keeps all activities in the list', () => {
  const base = '/referral-details/:crn/action-plan/create/activity/:need/:outcome'
  const activityUrl = '/referral-details/X123456/action-plan/create/activity/finances/0'
  const params = { crn: 'X123456', need: 'finances', outcome: '0' }
  const session = {}
  const post = postHandlers.get(base)
  const review = handlers.get(`${base}/review`)
  const expectedActivities = []

  for (let index = 0; index < 3; index++) {
    const activity = { deliverer: `Provider ${index}`, description: `Activity ${index}` }
    expectedActivities.push(activity)
    post({
      params, session,
      body: { _activityDeliverer: activity.deliverer, _activityDescription: activity.description }
    }, { redirect: url => assert.equal(url, `${activityUrl}/review`) })

    review({ params, session }, {
      render: (template, data) => {
        assert.deepEqual(data.activities, expectedActivities)
        const html = templates.render(`${template}.html`, data)
        for (const saved of expectedActivities) assert.ok(html.includes(saved.description))
      }
    })
    postHandlers.get(`${base}/review`)({
      params, session, body: { _anotherActivity: 'yes' }
    }, { redirect: url => assert.equal(url, activityUrl) })
    handlers.get(base)({ params, session }, {
      render: (template, data) => {
        assert.equal(data.activity, undefined)
        assert.equal(data.backUrl, `${activityUrl}/review`)
      }
    })
  }

  for (const [index, activity] of expectedActivities.entries()) {
    review({ params, session }, {
      render: (template, data) => {
        const html = templates.render(`${template}.html`, data)
        assert.ok(html.includes(`href="${activityUrl}?edit=${index}"`))
      }
    })
    handlers.get(base)({ params, session, query: { edit: String(index) } }, {
      render: (template, data) => {
        assert.equal(template, 'v6/action-plans/add-activity')
        assert.deepEqual(data.activity, activity)
        const html = templates.render(`${template}.html`, data)
        assert.ok(html.includes(`value="${activity.deliverer}"`))
        assert.ok(html.includes(activity.description))
      }
    })
  }

  post({
    params, session, query: { edit: '1' },
    body: { _activityDeliverer: 'New provider', _activityDescription: 'Updated activity' }
  }, { redirect: () => {} })
  expectedActivities[1] = { deliverer: 'New provider', description: 'Updated activity' }
  review({ params, session }, {
    render: (template, data) => assert.deepEqual(data.activities, expectedActivities)
  })
  postHandlers.get(`${base}/remove`)({
    params, session, body: { _activityIndex: '0' }
  }, { redirect: url => assert.equal(url, `${activityUrl}/remove/0`) })
  postHandlers.get(`${base}/remove/:index`)({
    params: { ...params, index: '0' }, session, body: { _removeActivity: 'yes' }
  }, { redirect: url => assert.equal(url, `${activityUrl}/review`) })
  expectedActivities.shift()
  review({ params, session }, {
    render: (template, data) => assert.deepEqual(data.activities, expectedActivities)
  })
  postHandlers.get(`${base}/review`)({
    params, session, body: { _anotherActivity: 'no' }
  }, {
    redirect: url => assert.equal(url, '/referral-details/X123456/action-plan')
  })
})

test('finishing activities returns to the action-plan tab with saved outcome summary cards', () => {
  const base = '/referral-details/:crn/action-plan/create/activity/:need/:outcome'
  const session = {}
  const outcomes = [
    { need: 'accommodation', outcome: '1', activities: [
      { deliverer: 'Probation practitioner', description: 'Contact housing agencies' },
      { deliverer: 'Alex', description: '<script>Follow the rules</script>' }
    ] },
    { need: 'finances', outcome: '0', activities: [
      { deliverer: 'Money adviser', description: 'Review debts' }
    ] }
  ]
  for (const outcome of outcomes) {
    const params = { crn: 'X123456', need: outcome.need, outcome: outcome.outcome }
    for (const activity of outcome.activities) {
      postHandlers.get(base)({
        params, session,
        body: { _activityDeliverer: activity.deliverer, _activityDescription: activity.description }
      }, { redirect: () => {} })
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      postHandlers.get(`${base}/review`)({
        params, session, body: { _anotherActivity: 'no' }
      }, { redirect: url => assert.equal(url, '/referral-details/X123456/action-plan') })
    }
  }
  assert.deepEqual(session.data.v6ActionPlanOutcomes.X123456, ['accommodation/1', 'finances/0'])
  assert.ok(session.data.v6ActionPlanUpdatedAt.X123456)

  const get = handlers.get('/referral-details/:crn/:section')
  get({ params: { crn: 'X123456', section: 'action-plan' }, session }, {
    render: (template, data) => {
      assert.equal(template, 'v6/cases/action-plan')
      assert.equal(data.actionPlanOutcomes.length, 2)
      assert.equal(data.actionPlanOutcomes[0].activities.length, 2)
      assert.equal(data.outcomeAdded, true)
      const html = templates.render(`${template}.html`, data)
      assert.equal((html.match(/class="govuk-summary-card"/g) || []).length, 2)
      assert.match(html, /I want to manage my tenancy/)
      assert.match(html, /Contact housing agencies/)
      assert.match(html, /Review debts/)
      assert.match(html, /&lt;script&gt;Follow the rules&lt;\/script&gt;/)
      assert.doesNotMatch(html, /<script>/)
      assert.match(html, /You added an outcome to Alex’s plan\./)
      assert.match(html, /data-dismissible="true"/)
      assert.match(html, /Last updated \d{1,2} [A-Za-z]+ \d{4} at /)
      assert.match(html, /Add another outcome/)
      assert.match(html, /Submit action plan/)
      assert.match(html, /Add or change activities/)
      assert.doesNotMatch(html, /does not have an action plan yet/)
      assert.ok(html.includes('href="/referral-details/X123456/action-plan/create/activity/accommodation/1/review"'))
    }
  })
  get({ params: { crn: 'X123456', section: 'action-plan' }, session }, {
    render: (template, data) => assert.equal(data.outcomeAdded, false)
  })
  get({ params: { crn: 'C123456', section: 'action-plan' }, session }, {
    render: (template, data) => {
      assert.equal(data.actionPlanOutcomes.length, 0)
      assert.match(templates.render(`${template}.html`, data), /Morgan does not have an action plan yet/)
    }
  })
})

test('removing from multiple activities requires confirmation and supports cancellation', () => {
  const base = '/referral-details/:crn/action-plan/create/activity/:need/:outcome'
  const params = { crn: 'X123456', need: 'finances', outcome: '0' }
  const url = '/referral-details/X123456/action-plan/create/activity/finances/0'
  const activities = [
    { deliverer: 'Provider one', description: 'First activity' },
    { deliverer: 'Provider two', description: 'Second activity' }
  ]
  const session = { data: { v6ActionPlanActivities: { X123456: { 'finances/0': activities } } } }
  postHandlers.get(`${base}/remove`)({ params, session, body: { _activityIndex: '1' } }, {
    redirect: target => assert.equal(target, `${url}/remove/1`)
  })
  assert.equal(activities.length, 2)
  const confirmParams = { ...params, index: '1' }
  handlers.get(`${base}/remove/:index`)({ params: confirmParams, session }, {
    render: (template, data) => {
      assert.equal(template, 'v6/action-plans/remove-activity')
      assert.equal(data.backUrl, `${url}/review`)
      const html = templates.render(`${template}.html`, data)
      assert.match(html, /Are you sure you want to remove this activity\?/)
      assert.doesNotMatch(html, /This is the only activity/)
      assert.match(html, /name="_removeActivity"/)
      assert.match(html, /Save and continue/)
    }
  })
  postHandlers.get(`${base}/remove/:index`)({
    params: confirmParams, session, body: { _removeActivity: 'no' }
  }, { redirect: target => assert.equal(target, `${url}/review`) })
  assert.equal(activities.length, 2)
  postHandlers.get(`${base}/remove/:index`)({
    params: confirmParams, session, body: {}
  }, {
    status: code => {
      assert.equal(code, 400)
      return {
        render: (template, data) => {
          assert.equal(template, 'v6/action-plans/remove-activity')
          assert.match(templates.render(`${template}.html`, data), /There is a problem/)
        }
      }
    }
  })
  assert.equal(activities.length, 2)
  postHandlers.get(`${base}/remove/:index`)({
    params: confirmParams, session, body: { _removeActivity: 'yes' }
  }, { redirect: target => assert.equal(target, `${url}/review`) })
  assert.deepEqual(activities, [{ deliverer: 'Provider one', description: 'First activity' }])
  handlers.get(`${base}/review`)({ params, session }, {
    render: (template, data) => {
      assert.equal(data.activityRemoved, true)
      const html = templates.render(`${template}.html`, data)
      assert.match(html, /moj-alert--success/)
      assert.match(html, /data-dismissible="true"/)
      assert.match(html, /moj-alert__dismiss/)
      assert.match(html, /You removed an activity from Alex’s plan\./)
      assert.ok(html.indexOf('<h1') < html.indexOf('moj-alert--success'))
      assert.ok(html.indexOf('moj-alert--success') < html.indexOf('govuk-inset-text'))
    }
  })
  handlers.get(`${base}/review`)({ params, session }, {
    render: (template, data) => assert.equal(data.activityRemoved, false)
  })
})

test('last activity warns before removal and returns to the action-plan tab on confirmation', () => {
  const base = '/referral-details/:crn/action-plan/create/activity/:need/:outcome'
  const params = { crn: 'X123456', need: 'finances', outcome: '0', index: '0' }
  const activities = [{ deliverer: 'Provider', description: 'Activity' }]
  const session = { data: {
    v6ActionPlanActivities: { X123456: { 'finances/0': activities } },
    v6ActionPlanNeeds: { X123456: 'Finances', C123456: 'Accommodation' }
  } }
  const warning = 'This is the only activity in the action plan. If you remove it, you will need to start the action plan again.'
  handlers.get(`${base}/remove/:index`)({ params, session }, {
    render: (template, data) => {
      assert.equal(data.lastActivity, true)
      assert.ok(templates.render(`${template}.html`, data).includes(warning))
    }
  })
  postHandlers.get(`${base}/remove/:index`)({ params, session, body: {} }, {
    status: code => {
      assert.equal(code, 400)
      return { render: (template, data) => {
        assert.ok(templates.render(`${template}.html`, data).includes(warning))
      } }
    }
  })
  postHandlers.get(`${base}/remove/:index`)({ params, session, body: { _removeActivity: 'no' } }, {
    redirect: url => assert.match(url, /\/review$/)
  })
  assert.equal(activities.length, 1)
  assert.equal(session.data.v6ActionPlanNeeds.X123456, 'Finances')
  postHandlers.get(`${base}/remove/:index`)({ params, session, body: { _removeActivity: 'yes' } }, {
    redirect: url => assert.equal(url, '/referral-details/X123456/action-plan')
  })
  assert.equal(activities.length, 0)
  assert.equal(session.data.v6ActionPlanNeeds.X123456, undefined)
  assert.equal(session.data.v6ActionPlanNeeds.C123456, 'Accommodation')
  handlers.get('/referral-details/:crn/:section')({
    params: { crn: 'X123456', section: 'action-plan' }, session
  }, {
    render: (template, data) => {
      const html = templates.render(`${template}.html`, data)
      assert.match(html, /moj-alert--success/)
      assert.match(html, /You removed an activity from Alex’s plan\./)
      assert.match(html, /Create an action plan/)
    }
  })
  assert.equal(session.data.v6ActivityRemovalNotice, undefined)
})

test('activity actions reject invalid row indexes and missing another-activity choices', () => {
  const base = '/referral-details/:crn/action-plan/create/activity/:need/:outcome'
  const params = { crn: 'X123456', need: 'finances', outcome: '0' }
  const activities = [{ deliverer: 'Provider', description: 'Activity' }]
  const session = { data: { v6ActionPlanActivities: { X123456: { 'finances/0': activities } } } }
  for (const edit of ['-1', '1', 'abc']) {
    handlers.get(base)({ params, session, query: { edit } }, {
      status: code => {
        assert.equal(code, 404)
        return { send: text => assert.equal(text, 'Activity not found') }
      }
    })
  }
  postHandlers.get(`${base}/review`)({ params, session, body: {} }, {
    status: code => {
      assert.equal(code, 400)
      return {
        render: (template, data) => {
          assert.equal(data.error, 'Select whether you want to add another activity')
          assert.match(templates.render(`${template}.html`, data), /There is a problem/)
        }
      }
    }
  })
  assert.equal(activities.length, 1)
})

test('area of need validates missing selections', () => {
  const post = postHandlers.get('/referral-details/:crn/action-plan/create')
  let status
  post({ params: { crn: 'X123456' }, body: {}, session: {} }, {
    status: value => {
      status = value
      return {
        render: (template, data) => {
          assert.equal(template, 'v6/action-plans/area-of-need')
          assert.equal(data.error, 'Select a need')
          assert.match(templates.render(`${template}.html`, data), /There is a problem/)
        }
      }
    }
  })
  assert.equal(status, 400)
})

test('area-of-need selection is stored and restored per case', () => {
  const get = handlers.get('/referral-details/:crn/action-plan/create')
  const post = postHandlers.get('/referral-details/:crn/action-plan/create')
  const session = {}

  post({ params: { crn: 'X123456' }, body: { _need: 'Accommodation' }, session }, {
    redirect: () => {}
  })
  assert.equal(session.data.v6ActionPlanNeeds.X123456, 'Accommodation')

  post({ params: { crn: 'C123456' }, body: { _need: 'Drug use' }, session }, {
    redirect: () => {}
  })
  assert.equal(session.data.v6ActionPlanNeeds.C123456, 'Drug use')

  for (const [crn, need] of [['X123456', 'Accommodation'], ['C123456', 'Drug use']]) {
    get({ params: { crn }, session }, {
      render: (template, data) => {
        assert.equal(data.selectedNeed, need)
        const html = templates.render(`${template}.html`, data)
        const selectedRadio = html.match(new RegExp(`<input[^>]*value="${need}"[^>]*>`))
        assert.ok(selectedRadio?.[0].includes('checked'))
      }
    })
  }
})

test('appointment booking shows the type choices for the selected case', () => {
  const handler = handlers.get('/referral-details/:crn/appointments/book')
  handler({ params: { crn: 'X123456' }, session: {} }, {
    render: (template, data) => {
      const html = templates.render(`${template}.html`, data)
      assert.match(html, /Alex River/)
      assert.match(html, /X123456/)
      assert.match(html, /20 Feb 1975/)
      assert.match(html, /Appointment type/)
      for (const type of ['Contact session', 'Initial contact session', 'Handover session', 'Post-release session', 'Pre-release session']) {
        assert.ok(html.includes(type))
      }
      assert.ok(html.includes('href="/referral-details/X123456/appointments"'))
    }
  })
})

test('appointment type is validated, saved per case and restored when going back', () => {
  const post = postHandlers.get('/referral-details/:crn/appointments/book')
  const get = handlers.get('/referral-details/:crn/appointments/book')
  const next = handlers.get('/referral-details/:crn/appointments/book/next')
  const session = {}
  let status
  for (const invalid of [undefined, 'not a type']) {
    post({ params: { crn: 'X123456' }, body: { _appointmentType: invalid }, session }, {
      status: value => {
        status = value
        return { render: (template, data) => {
          const html = templates.render(`${template}.html`, data)
          assert.match(html, /Select an appointment type/)
          assert.match(html, /href="#appointment-type"/)
        } }
      }
    })
    assert.equal(status, 400)
    assert.equal(session.data.v6AppointmentTypes, undefined)
  }

  for (const [crn, type] of [['X123456', 'Handover session'], ['C123456', 'Contact session']]) {
    post({ params: { crn }, body: { _appointmentType: type }, session }, {
      redirect: url => assert.equal(url, `/referral-details/${crn}/appointments/book/next`)
    })
  }
  get({ params: { crn: 'X123456' }, session }, {
    render: (template, data) => {
      const html = templates.render(`${template}.html`, data)
      assert.match(html, /value="Handover session"\s+checked/)
    }
  })
  next({ params: { crn: 'C123456' }, session }, {
    render: (template, data) => {
      const html = templates.render(`${template}.html`, data)
      assert.match(html, /Book contact session/)
      assert.match(html, /How was Morgan informed about the session\?/)
      assert.ok(html.includes('href="/referral-details/C123456/appointments/book"'))
    }
  })
})

test('session details form reflects the selected type and renders the requested questions', () => {
  const session = { data: { v6AppointmentTypes: { X123456: 'Initial contact session' } } }
  handlers.get('/referral-details/:crn/appointments/book/next')({ params: { crn: 'X123456' }, session }, {
    render: (template, data) => {
      const html = templates.render(`${template}.html`, data)
      for (const text of [
        'Book initial contact session (ICS)', 'Session date', 'Start time',
        'How will the session take place?', 'In person', 'Probation office', 'Another address',
        'Remote', 'Phone call', 'Video call', 'How was Alex informed about the session?',
        'Email', 'Text message', 'Other contact method'
      ]) assert.ok(html.includes(text), `Missing ${text}`)
      assert.match(html, /class="govuk-grid-column-two-thirds"[\s\S]*<form method="post">/)
      assert.match(html, /class="moj-datepicker"[^>]*data-module="moj-date-picker"/)
      assert.match(html, /class="[^"]*moj-js-datepicker-input[^"]*"[^>]*id="session-date"[^>]*type="text"/)
      assert.match(html, /class="govuk-select\s+v6-session-period" id="session-period"/)
      assert.match(html, /data-aria-controls="conditional-session-method"/)
    }
  })
})

test('session details persist per case and restore after returning', () => {
  const post = postHandlers.get('/referral-details/:crn/appointments/book/next')
  const get = handlers.get('/referral-details/:crn/appointments/book/next')
  const session = { data: { v6AppointmentTypes: { X123456: 'Initial contact session', C123456: 'Contact session' } } }
  const body = {
    _date: '20/2/2027', _hour: '11', _minute: '30', _period: 'am',
    _method: 'phone', _phoneReason: 'Travel', _videoReason: 'Previous value',
    _informed: ['Email', 'Other'], _otherContact: 'Letter'
  }
  post({ params: { crn: 'X123456' }, body, session }, {
    redirect: url => assert.equal(url, '/referral-details/X123456/appointments/book/review')
  })
  assert.equal(session.data.v6AppointmentDetails.X123456.videoReason, '')
  assert.equal(session.data.v6AppointmentDetails.X123456.date, '2027-02-20')
  get({ params: { crn: 'X123456' }, session }, {
    render: (template, data) => {
      const html = templates.render(`${template}.html`, data)
      assert.match(html, /value="20\/2\/2027"/)
      assert.match(html, /value="phone"\s+checked/)
      assert.match(html, /value="Other"\s+checked/)
      assert.match(html, /value="Letter"/)
    }
  })
  get({ params: { crn: 'C123456' }, session }, {
    render: (template, data) => assert.equal(data.details.date, undefined)
  })
  handlers.get('/referral-details/:crn/appointments/book/review')({ params: { crn: 'X123456' }, session }, {
    render: (template, data) => {
      const html = templates.render(`${template}.html`, data)
      for (const text of ['Check the details before booking the ICS', 'Initial contact session', '20 February 2027', '11:30am', 'Remote: phone call', 'Travel', 'Email, Other: Letter']) {
        assert.ok(html.includes(text), `Missing ${text}`)
      }
      assert.ok(html.includes('href="/referral-details/X123456/appointments/book/next"'))
      assert.match(html, /class="govuk-link" href="\/referral-details\/X123456\/appointments\/book\/next"/)
      assert.ok(html.includes('href="/referral-details/X123456/appointments/book/review/next"'))
      assert.match(html, /Save and continue/)
    }
  })
  handlers.get('/referral-details/:crn/appointments/book/review/next')({ params: { crn: 'X123456' }, session }, {
    render: (template, data) => {
      const html = templates.render(`${template}.html`, data)
      assert.match(html, /The appointment has not been booked/)
    }
  })
  postHandlers.get('/referral-details/:crn/appointments/book')({
    params: { crn: 'X123456' }, body: { _appointmentType: 'Handover session' }, session
  }, { redirect: () => {} })
  assert.equal(session.data.v6AppointmentDetails.X123456, undefined)
})

test('session details allow an unselected probation office', () => {
  const session = { data: { v6AppointmentTypes: { X123456: 'Contact session' } } }
  const post = postHandlers.get('/referral-details/:crn/appointments/book/next')
  const body = { _date: '01/05/2027', _hour: '3', _minute: '00', _period: 'pm', _method: 'office', _informed: 'Email' }
  post({ params: { crn: 'X123456' }, body, session }, {
    redirect: url => assert.equal(url, '/referral-details/X123456/appointments/book/review')
  })
  assert.equal(session.data.v6AppointmentDetails.X123456.office, '')
  post({ params: { crn: 'X123456' }, body: { ...body, _office: 'Bedford: Bedford Probation Office' }, session }, {
    redirect: url => assert.equal(url, '/referral-details/X123456/appointments/book/review')
  })
  assert.equal(session.data.v6AppointmentDetails.X123456.office, 'Bedford: Bedford Probation Office')
})

test('another address uses separate fields and restores saved answers', () => {
  const session = { data: { v6AppointmentTypes: { X123456: 'Contact session' } } }
  const post = postHandlers.get('/referral-details/:crn/appointments/book/next')
  const get = handlers.get('/referral-details/:crn/appointments/book/next')
  const request = {
    params: { crn: 'X123456' }, session,
    body: { _date: '01/05/2027', _hour: '3', _minute: '00', _period: 'pm', _method: 'address', _informed: 'Email' }
  }
  post(request, {
    redirect: url => assert.equal(url, '/referral-details/X123456/appointments/book/review')
  })
  get({ params: request.params, session }, {
    render: (template, data) => {
      const html = templates.render(`${template}.html`, data)
      for (const text of ['Address line 1', 'Address line 2 (optional)', 'Town or city', 'County (optional)', 'Postcode']) {
        assert.ok(html.includes(text))
      }
      assert.match(html, /value="address"\s+checked/)
    }
  })

  request.body = { ...request.body, _addressLine1: '1 Example Road', _town: 'Bedford', _postcode: 'MK40 1AA' }
  post(request, { redirect: url => assert.equal(url, '/referral-details/X123456/appointments/book/review') })
  assert.equal(session.data.v6AppointmentDetails.X123456.addressLine2, '')
  assert.equal(session.data.v6AppointmentDetails.X123456.county, '')
  get({ params: request.params, session }, {
    render: (template, data) => {
      const html = templates.render(`${template}.html`, data)
      for (const value of ['1 Example Road', 'Bedford', 'MK40 1AA']) assert.ok(html.includes(`value="${value}"`))
    }
  })

  request.body = { ...request.body, _addressLine2: 'Floor 2', _county: 'Bedfordshire' }
  post(request, { redirect: () => {} })
  assert.equal(session.data.v6AppointmentDetails.X123456.addressLine2, 'Floor 2')
  assert.equal(session.data.v6AppointmentDetails.X123456.county, 'Bedfordshire')
  handlers.get('/referral-details/:crn/appointments/book/review')({ params: request.params, session }, {
    render: (template, data) => {
      const html = templates.render(`${template}.html`, data)
      for (const text of ['1 May 2027', '3pm', 'In person: another address', '1 Example Road', 'Floor 2', 'Bedford', 'Bedfordshire', 'MK40 1AA', 'Email']) {
        assert.ok(html.includes(text), `Missing ${text}`)
      }
      assert.match(html, /1 Example Road<br>\s*Floor 2<br>/)
      assert.ok(html.includes('href="/referral-details/X123456/appointments/book/next"'))
    }
  })
})

test('review handles empty, partial and untrusted answers without inventing details', () => {
  const session = { data: { v6AppointmentTypes: { X123456: 'Contact session' } } }
  const post = postHandlers.get('/referral-details/:crn/appointments/book/next')
  const review = handlers.get('/referral-details/:crn/appointments/book/review')
  const params = { crn: 'X123456' }

  post({ params, body: {}, session }, { redirect: () => {} })
  review({ params, session }, { render: (template, data) => {
    const html = templates.render(`${template}.html`, data)
    assert.match(html, /Check the details before booking the contact session/)
    assert.ok((html.match(/Not provided/g) || []).length >= 4)
  } })

  post({ params, body: {
    _date: 'not a date', _minute: '20', _period: 'pm', _method: 'address',
    _addressLine1: '<script>alert(1)</script>', _informed: 'Other', _otherContact: 'Letter'
  }, session }, { redirect: () => {} })
  review({ params, session }, { render: (template, data) => {
    const html = templates.render(`${template}.html`, data)
    assert.ok(html.includes('not a date'))
    assert.ok(html.includes('Minutes: 20, am or pm: pm'))
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
    assert.ok(!html.includes('<script>alert(1)</script>'))
    assert.ok(html.includes('Other: Letter'))
  } })
})

test('review displays the selected probation office or video reason', () => {
  const session = { data: { v6AppointmentTypes: { X123456: 'Handover session' } } }
  const post = postHandlers.get('/referral-details/:crn/appointments/book/next')
  const review = handlers.get('/referral-details/:crn/appointments/book/review')
  const params = { crn: 'X123456' }
  for (const [body, expected] of [
    [{ _method: 'office', _office: 'Bedford: Bedford Probation Office', _hour: '3', _minute: '0', _period: 'pm' }, ['In person: probation office', 'Bedford: Bedford Probation Office', '3pm']],
    [{ _method: 'video', _videoReason: 'Distance', _hour: '3', _minute: '5', _period: 'pm' }, ['Remote: video call', 'Distance', '3:05pm']]
  ]) {
    post({ params, body, session }, { redirect: () => {} })
    review({ params, session }, { render: (template, data) => {
      const html = templates.render(`${template}.html`, data)
      for (const text of expected) assert.ok(html.includes(text), `Missing ${text}`)
    } })
  }
})

test('existing single-line address remains available when returning to the form', () => {
  const session = {
    data: {
      v6AppointmentTypes: { X123456: 'Contact session' },
      v6AppointmentDetails: { X123456: { date: '2027-05-01', method: 'address', address: '1 Example Road' } }
    }
  }
  handlers.get('/referral-details/:crn/appointments/book/next')({ params: { crn: 'X123456' }, session }, {
    render: (template, data) => {
      const html = templates.render(`${template}.html`, data)
      assert.match(html, /id="address-line-1"[^>]*value="1 Example Road"/)
    }
  })
})

test('session details allow empty and invalid inputs and retain entered dates', () => {
  const session = { data: { v6AppointmentTypes: { X123456: 'Contact session' } } }
  const post = postHandlers.get('/referral-details/:crn/appointments/book/next')
  const body = { _hour: '3', _minute: '00', _period: 'pm', _method: 'phone', _phoneReason: 'Travel', _informed: 'Email' }

  post({ params: { crn: 'X123456' }, body: {}, session }, {
    redirect: url => assert.equal(url, '/referral-details/X123456/appointments/book/review')
  })
  for (const date of ['', '29/2/2027', '31/04/2027', '2027-02-30', 'not a date']) {
    post({ params: { crn: 'X123456' }, body: { ...body, _date: date, _hour: '99' }, session }, {
      redirect: url => assert.equal(url, '/referral-details/X123456/appointments/book/review')
    })
    handlers.get('/referral-details/:crn/appointments/book/next')({ params: { crn: 'X123456' }, session }, {
      render: (template, data) => {
        assert.equal(data.details.date, date)
        assert.equal(data.details.hour, '99')
      }
    })
  }
  post({ params: { crn: 'X123456' }, body: { ...body, _date: '29/02/2028' }, session }, {
    redirect: url => assert.equal(url, '/referral-details/X123456/appointments/book/review')
  })
  assert.equal(session.data.v6AppointmentDetails.X123456.date, '2028-02-29')
})

test('prototype kit Clear data clears case-specific booking answers', () => {
  const script = `
    const assert = require('node:assert/strict')
    const { postClearDataHandler } = require('./node_modules/govuk-prototype-kit/lib/manage-prototype/handlers')
    const get = new Map()
    const post = new Map()
    require('./app/views/v6/_routes')({
      get: (path, handler) => get.set(path, handler),
      post: (path, handler) => post.set(path, handler)
    })
    const session = { data: { unrelated: 'example' } }
    for (const crn of ['X123456', 'C123456']) {
      post.get('/referral-details/:crn/appointments/book')(
        { params: { crn }, body: { _appointmentType: 'Contact session' }, session },
        { redirect: () => {} }
      )
      post.get('/referral-details/:crn/appointments/book/next')(
        { params: { crn }, body: { _date: '20/2/2027' }, session },
        { redirect: () => {} }
      )
    }
    assert.equal(session.data.v6AppointmentTypes.X123456, 'Contact session')
    assert.equal(session.data.v6AppointmentDetails.C123456.date, '2027-02-20')
    assert.equal(session.data.unrelated, 'example')
    postClearDataHandler({ session }, { send: () => {} })
    assert.deepEqual(session.data, {})
    for (const crn of ['X123456', 'C123456']) {
      get.get('/referral-details/:crn/appointments/book')(
        { params: { crn }, session },
        { render: (template, data) => assert.equal(data.selectedType, undefined) }
      )
      get.get('/referral-details/:crn/appointments/book/review')(
        { params: { crn }, session },
        { redirect: url => assert.equal(url, '/referral-details/' + crn + '/appointments/book') }
      )
    }
    process.exit(0)
  `
  execFileSync(process.execPath, ['-e', script], { cwd: process.cwd(), timeout: 15000 })
})

test('legacy booking answers are not restored after Clear data', () => {
  const session = {
    data: {},
    v6AppointmentTypes: { X123456: 'Contact session' },
    v6AppointmentDetails: { X123456: { date: '2027-05-01' } }
  }
  handlers.get('/referral-details/:crn/appointments/book')({ params: { crn: 'X123456' }, session }, {
    render: (template, data) => assert.equal(data.selectedType, undefined)
  })
  assert.equal(session.v6AppointmentTypes, undefined)
  assert.equal(session.v6AppointmentDetails, undefined)
})

test('booking rejects unknown cases and redirects to type selection without an answer', () => {
  const get = handlers.get('/referral-details/:crn/appointments/book')
  const post = postHandlers.get('/referral-details/:crn/appointments/book')
  const next = handlers.get('/referral-details/:crn/appointments/book/next')
  const response = { status: code => {
    assert.equal(code, 404)
    return { send: message => assert.equal(message, 'Case not found') }
  } }
  get({ params: { crn: 'missing' }, session: {} }, response)
  post({ params: { crn: 'missing' }, body: {}, session: {} }, response)
  next({ params: { crn: 'missing' }, session: {} }, response)
  next({ params: { crn: 'X123456' }, session: {} }, {
    redirect: url => assert.equal(url, '/referral-details/X123456/appointments/book')
  })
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
