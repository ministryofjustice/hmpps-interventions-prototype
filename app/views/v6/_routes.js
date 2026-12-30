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

const appointmentTypes = [
  'Contact session',
  'Initial contact session',
  'Handover session',
  'Post-release session',
  'Pre-release session'
]
const appointmentTypeItems = appointmentTypes.map(type => ({ value: type, text: type }))
const probationOffices = [
  'Bedford: Bedford Probation Office',
  'Cambridgeshire: Cambridge Probation Office',
  'Cambridgeshire: Huntingdon Probation Office'
]

function parseSessionDate(value) {
  const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value)
  if (!parts) return null
  const isoDate = `${parts[3]}-${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}`
  const date = new Date(`${isoDate}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === isoDate ? isoDate : null
}

function displaySessionDetails(details) {
  if (!details) return {}
  const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(details.date)
  const formattedDate = isoDate ? `${Number(isoDate[3])}/${Number(isoDate[2])}/${isoDate[1]}` : details.date
  return {
    ...details,
    date: isoDate && parseSessionDate(formattedDate) === details.date ? formattedDate : details.date,
    addressLine1: details.addressLine1 ?? details.address
  }
}

function sessionDetailsFromBody(body) {
  const text = key => typeof body[key] === 'string' ? body[key].trim() : ''
  const informed = Array.isArray(body._informed) ? body._informed : [body._informed]
  return {
    date: text('_date'),
    hour: text('_hour'),
    minute: text('_minute'),
    period: text('_period'),
    method: text('_method'),
    office: text('_office'),
    addressLine1: text('_addressLine1'),
    addressLine2: text('_addressLine2'),
    town: text('_town'),
    county: text('_county'),
    postcode: text('_postcode'),
    phoneReason: text('_phoneReason'),
    videoReason: text('_videoReason'),
    informed: informed.filter(value => ['Email', 'Phone call', 'Text message', 'Other'].includes(value)),
    otherContact: text('_otherContact')
  }
}

function bookingData(session) {
  // Do not restore legacy answers after the Prototype Kit has cleared session data.
  delete session.v6AppointmentTypes
  delete session.v6AppointmentDetails
  if (!session.data) session.data = {}
  return session.data
}

function getCaseProfile(crn) {
  const caseDetails = [...openCases, ...closedCases].find(item => item.crn === crn)
  if (!caseDetails) return null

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

  return { caseDetails, firstName, breadcrumbName, formattedDateOfBirth, age }
}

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
    const profile = getCaseProfile(request.params.crn)
    if (!profile) return response.status(404).send('Case not found')
    const currentTab = profileTabs.find(tab => tab.slug === (request.params.section || ''))
    if (!currentTab) return response.status(404).send('Page not found')

    const { caseDetails } = profile
    response.render(`v6/cases/${currentTab.template}`, {
      ...profile,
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

  router.get('/referral-details/:crn/appointments/book', (request, response) => {
    const profile = getCaseProfile(request.params.crn)
    if (!profile) return response.status(404).send('Case not found')
    const data = bookingData(request.session)

    response.render('v6/appointments/type', {
      ...profile,
      appointmentTypeItems,
      selectedType: data.v6AppointmentTypes?.[profile.caseDetails.crn],
      backUrl: `/referral-details/${encodeURIComponent(profile.caseDetails.crn)}/appointments`
    })
  })

  router.post('/referral-details/:crn/appointments/book', (request, response) => {
    const profile = getCaseProfile(request.params.crn)
    if (!profile) return response.status(404).send('Case not found')
    const data = bookingData(request.session)

    const selectedType = request.body._appointmentType
    if (!appointmentTypes.includes(selectedType)) {
      return response.status(400).render('v6/appointments/type', {
        ...profile,
        appointmentTypeItems,
        error: 'Select an appointment type',
        backUrl: `/referral-details/${encodeURIComponent(profile.caseDetails.crn)}/appointments`
      })
    }

    if (!data.v6AppointmentTypes) data.v6AppointmentTypes = {}
    if (data.v6AppointmentTypes[profile.caseDetails.crn] !== selectedType && data.v6AppointmentDetails) {
      delete data.v6AppointmentDetails[profile.caseDetails.crn]
    }
    data.v6AppointmentTypes[profile.caseDetails.crn] = selectedType
    response.redirect(`/referral-details/${encodeURIComponent(profile.caseDetails.crn)}/appointments/book/next`)
  })

  router.get('/referral-details/:crn/appointments/book/next', (request, response) => {
    const profile = getCaseProfile(request.params.crn)
    if (!profile) return response.status(404).send('Case not found')
    const data = bookingData(request.session)

    const backUrl = `/referral-details/${encodeURIComponent(profile.caseDetails.crn)}/appointments/book`
    const selectedType = data.v6AppointmentTypes?.[profile.caseDetails.crn]
    if (!appointmentTypes.includes(selectedType)) return response.redirect(backUrl)

    response.render('v6/appointments/next', {
      ...profile,
      selectedType,
      backUrl,
      probationOffices,
      details: displaySessionDetails(data.v6AppointmentDetails?.[profile.caseDetails.crn])
    })
  })

  router.post('/referral-details/:crn/appointments/book/next', (request, response) => {
    const profile = getCaseProfile(request.params.crn)
    if (!profile) return response.status(404).send('Case not found')
    const data = bookingData(request.session)
    const baseUrl = `/referral-details/${encodeURIComponent(profile.caseDetails.crn)}/appointments/book`
    const selectedType = data.v6AppointmentTypes?.[profile.caseDetails.crn]
    if (!appointmentTypes.includes(selectedType)) return response.redirect(baseUrl)

    const details = sessionDetailsFromBody(request.body)
    if (!data.v6AppointmentDetails) data.v6AppointmentDetails = {}
    data.v6AppointmentDetails[profile.caseDetails.crn] = {
      ...details,
      date: parseSessionDate(details.date) || details.date,
      office: details.method === 'office' ? details.office : '',
      addressLine1: details.method === 'address' ? details.addressLine1 : '',
      addressLine2: details.method === 'address' ? details.addressLine2 : '',
      town: details.method === 'address' ? details.town : '',
      county: details.method === 'address' ? details.county : '',
      postcode: details.method === 'address' ? details.postcode : '',
      phoneReason: details.method === 'phone' ? details.phoneReason : '',
      videoReason: details.method === 'video' ? details.videoReason : '',
      otherContact: details.informed.includes('Other') ? details.otherContact : ''
    }
    response.redirect(`${baseUrl}/review`)
  })

  router.get('/referral-details/:crn/appointments/book/review', (request, response) => {
    const profile = getCaseProfile(request.params.crn)
    if (!profile) return response.status(404).send('Case not found')
    const data = bookingData(request.session)
    const baseUrl = `/referral-details/${encodeURIComponent(profile.caseDetails.crn)}/appointments/book`
    const selectedType = data.v6AppointmentTypes?.[profile.caseDetails.crn]
    if (!appointmentTypes.includes(selectedType)) return response.redirect(baseUrl)
    const savedDetails = data.v6AppointmentDetails?.[profile.caseDetails.crn]
    if (!savedDetails) return response.redirect(`${baseUrl}/next`)

    const details = displaySessionDetails(savedDetails)
    const isoDate = parseSessionDate(details.date || '')
    const date = isoDate
      ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${isoDate}T00:00:00Z`))
      : details.date
    let time
    if (details.hour && details.minute) {
      const minutes = /^\d{1,2}$/.test(details.minute) ? details.minute.padStart(2, '0') : details.minute
      time = `${details.hour}${minutes === '00' ? '' : `:${minutes}`}${details.period || ''}`
    } else {
      time = [
        details.hour && `Hours: ${details.hour}`,
        details.minute && `Minutes: ${details.minute}`,
        details.period && `am or pm: ${details.period}`
      ].filter(Boolean).join(', ')
    }
    const methods = {
      office: 'In person: probation office',
      address: 'In person: another address',
      phone: 'Remote: phone call',
      video: 'Remote: video call'
    }
    const informed = (details.informed || []).map(method =>
      method === 'Other' && details.otherContact ? `Other: ${details.otherContact}` : method
    ).join(', ')

    response.render('v6/appointments/review', {
      ...profile,
      selectedType,
      details,
      date,
      time,
      method: methods[details.method],
      informed,
      addressLines: [details.addressLine1, details.addressLine2, details.town, details.county, details.postcode].filter(Boolean),
      backUrl: `${baseUrl}/next`,
      continueUrl: `${baseUrl}/review/next`
    })
  })

  router.get('/referral-details/:crn/appointments/book/review/next', (request, response) => {
    const profile = getCaseProfile(request.params.crn)
    if (!profile) return response.status(404).send('Case not found')
    const data = bookingData(request.session)
    const baseUrl = `/referral-details/${encodeURIComponent(profile.caseDetails.crn)}/appointments/book`
    if (!appointmentTypes.includes(data.v6AppointmentTypes?.[profile.caseDetails.crn])) return response.redirect(baseUrl)
    if (!data.v6AppointmentDetails?.[profile.caseDetails.crn]) return response.redirect(`${baseUrl}/next`)
    response.render('v6/appointments/review-next', { ...profile, backUrl: `${baseUrl}/review` })
  })
}
