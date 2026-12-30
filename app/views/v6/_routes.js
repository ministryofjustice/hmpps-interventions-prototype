const openCases = [
  {
    name: 'River, Alex', crn: 'X123456', dateOfBirth: '1975-02-20',
    referralNumber: 'REF-1001', dateReceived: '5 May 2026', receivedSort: '20260505', assignedTo: 'A.Name',
    sentenceEnd: '20 May 2026', sentenceSort: '20260520', sentenceType: 'Licence end date',
    status: 'In progress', statusColour: 'light-blue'
  },
  {
    name: 'Booth, Sham', crn: 'B739123', dateOfBirth: '1984-06-15',
    referralNumber: 'REF-1002', dateReceived: '10 May 2026', receivedSort: '20260510', assignedTo: 'Unassigned',
    sentenceEnd: '31 May 2026', sentenceSort: '20260531', sentenceType: 'Licence end date',
    status: 'Unassigned', statusColour: 'grey'
  },
  {
    name: 'Sviatoslav, Stefan', crn: 'B552940', dateOfBirth: '1991-11-03',
    referralNumber: 'REF-1003', dateReceived: '15 Jun 2026', receivedSort: '20260615', assignedTo: 'Caseworker 2',
    sentenceEnd: '12 Dec 2027', sentenceSort: '20271212', sentenceType: 'Order end date',
    status: 'In progress', statusColour: 'light-blue'
  },
  {
    name: 'Pitambar, Bilal', crn: 'D199983', dateOfBirth: '1987-04-12',
    referralNumber: 'REF-1004', dateReceived: '20 Jun 2026', receivedSort: '20260620', assignedTo: 'A.Name',
    sentenceEnd: '11 Jul 2026', sentenceSort: '20260711', sentenceType: 'Order end date',
    status: 'In progress', statusColour: 'light-blue'
  },
  {
    name: 'Clement, Anthony', crn: 'P689325', dateOfBirth: '1979-09-24',
    referralNumber: 'REF-1005', dateReceived: '1 Jul 2026', receivedSort: '20260701', assignedTo: 'Unassigned',
    sentenceEnd: '1 Dec 2027', sentenceSort: '20271201', sentenceType: 'Order end date',
    status: 'Unassigned', statusColour: 'grey'
  },
  {
    name: 'Partha, Asif', crn: 'R023468', dateOfBirth: '1995-01-30',
    referralNumber: 'REF-1006', dateReceived: '10 Jul 2026', receivedSort: '20260710', assignedTo: 'Unassigned',
    sentenceEnd: '14 Nov 2026', sentenceSort: '20261114', sentenceType: 'Licence end date',
    status: 'Unassigned', statusColour: 'grey'
  }
]

const closedCases = [
  {
    name: 'Taylor, Morgan', crn: 'C123456', dateOfBirth: '1982-08-08',
    referralNumber: 'REF-2001', dateReceived: '10 Jan 2025', receivedSort: '20250110', assignedTo: 'A.Name',
    sentenceEnd: '10 Jan 2026', sentenceSort: '20260110',
    status: 'Completed', statusColour: 'green'
  },
  {
    name: 'Patel, Sam', crn: 'C234567', dateOfBirth: '1990-12-17',
    referralNumber: 'REF-2002', dateReceived: '1 Mar 2025', receivedSort: '20250301', assignedTo: 'Caseworker 2',
    sentenceEnd: '1 Mar 2026', sentenceSort: '20260301',
    status: 'Withdrawn', statusColour: 'grey'
  },
  {
    name: 'Jones, Robin', crn: 'C345678', dateOfBirth: '1972-05-05',
    referralNumber: 'REF-2003', dateReceived: '15 Jun 2025', receivedSort: '20250615', assignedTo: 'A.Name',
    sentenceEnd: '15 Jun 2026', sentenceSort: '20260615',
    status: 'Completed', statusColour: 'green'
  }
]

const profileTabs = [
  { slug: '', label: 'Overview', template: 'details' },
  { slug: 'referral-details', label: 'Referral details', template: 'referral-details' },
  { slug: 'appointments', label: 'Appointments', template: 'appointments' },
  { slug: 'action-plan', label: 'Action plan', template: 'action-plan' },
  { slug: 'notes', label: 'Notes', template: 'notes' },
  { slug: 'reports', label: 'Reports', template: 'reports' },
  { slug: 'timeline', label: 'Timeline', template: 'timeline' }
]

module.exports = function (router) {
  function renderCases(status, cases, request, response) {
    const query = request.query
    const name = typeof query.caseName === 'string' ? query.caseName.trim() : ''
    const assignedToMe = Array.isArray(query.caseAssignedToMe)
      ? query.caseAssignedToMe.includes('yes')
      : query.caseAssignedToMe === 'yes'
    const search = name.toLowerCase()
    const matchingCases = cases.filter(item =>
      (!search || item.name.toLowerCase().includes(search) || item.crn.toLowerCase().includes(search)) &&
      (!assignedToMe || item.assignedTo === 'A.Name')
    )

    response.render(`v6/cases/${status}`, {
      cases: matchingCases,
      caseName: name,
      assignedToMe
    })
  }

  router.get('/v6/cases/open', (request, response) => renderCases('open', openCases, request, response))
  router.get('/v6/cases/closed', (request, response) => renderCases('closed', closedCases, request, response))
  function renderProfile(request, response) {
    const caseDetails = [...openCases, ...closedCases].find(
      item => item.crn === request.params.crn
    )

    if (!caseDetails) return response.status(404).send('Case not found')
    const currentTab = profileTabs.find(tab => tab.slug === (request.params.section || ''))
    if (!currentTab) return response.status(404).send('Page not found')

    const commaIndex = caseDetails.name.indexOf(',')
    const firstName = commaIndex === -1
      ? caseDetails.name
      : caseDetails.name.slice(commaIndex + 1).trim()
    const breadcrumbName = commaIndex === -1
      ? caseDetails.name
      : `${firstName} ${caseDetails.name.slice(0, commaIndex).trim()}`

    const birthDate = new Date(`${caseDetails.dateOfBirth}T00:00:00Z`)
    const today = new Date()
    const age = today.getFullYear() - birthDate.getUTCFullYear() -
      (today.getMonth() < birthDate.getUTCMonth() ||
        (today.getMonth() === birthDate.getUTCMonth() && today.getDate() < birthDate.getUTCDate()) ? 1 : 0)
    const formattedDateOfBirth = new Intl.DateTimeFormat('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
    }).format(birthDate)

    response.render(`v6/cases/${currentTab.template}`, {
      caseDetails,
      breadcrumbName,
      firstName,
      formattedDateOfBirth,
      age,
      currentTab,
      navigationItems: profileTabs.map(tab => ({
        text: tab.label,
        href: `/referral-details/${encodeURIComponent(caseDetails.crn)}${tab.slug ? `/${tab.slug}` : ''}`,
        active: tab === currentTab
      })),
      casesUrl: closedCases.includes(caseDetails) ? '/v6/cases/closed' : '/v6/cases/open'
    })
  }

  router.get('/referral-details/:crn', renderProfile)
  router.get('/referral-details/:crn/:section', renderProfile)
}
