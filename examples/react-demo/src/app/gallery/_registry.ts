export interface DemoMeta {
  slug: string
  title: string
  feature: string
  blurb: string
  ember?: boolean
}

export const examples: DemoMeta[] = [
  {
    slug: 'virtualized',
    title: 'Power generation archive',
    feature: 'Row virtualization',
    blurb:
      'Find a country and scroll through its annual readings by energy source. Only the rows near the viewport are mounted.',
    ember: true,
  },
  {
    slug: 'pivot',
    title: 'Output by year',
    feature: 'Pivot tables',
    blurb:
      'Compare annual generation across countries. Change the energy source to see which rankings hold.',
    ember: true,
  },
  {
    slug: 'grouping',
    title: 'Freight reconciliation',
    feature: 'Grouping and subtotals',
    blurb:
      'Compare invoices with quotes. Expand a carrier or a route to find the shipments behind a variance.',
  },
  {
    slug: 'spreadsheet',
    title: 'Print job estimate',
    feature: 'Cell formulas',
    blurb: 'Change the print run or a supplier rate to recalculate the cost of a catalogue.',
  },
  {
    slug: 'adaptive',
    title: 'Renewal queue',
    feature: 'Adaptive layout',
    blurb:
      'Review upcoming renewals at a desk or on a phone. The same rows become a list with expandable account notes.',
  },
]

// Still routable from old links and the sitemap. The gallery only lists the working set.
export const DEMOS: DemoMeta[] = [
  ...examples,
  {
    slug: 'contacts',
    title: 'Contact directory',
    feature: 'Search',
    blurb: 'Find a colleague by name, department or email.',
  },
  {
    slug: 'pricing',
    title: 'Plan comparison',
    feature: 'Custom cells',
    blurb: 'Compare the features included in three sample plans.',
  },
  {
    slug: 'leaderboard',
    title: 'Player standings',
    feature: 'Rank columns',
    blurb: 'Compare ratings and win rates across the field.',
  },
  {
    slug: 'crm',
    title: 'Sales pipeline',
    feature: 'Async edits',
    blurb: 'Update the owner or probability of a deal.',
  },
  {
    slug: 'server-data',
    title: 'Account approvals',
    feature: 'Server state',
    blurb: 'Review an approval while a simulated server confirms or rejects the change.',
  },
  {
    slug: 'org',
    title: 'Staffing plan',
    feature: 'Tree data',
    blurb: 'Expand teams to compare headcount and budget by manager.',
  },
  {
    slug: 'trading',
    title: 'Market watch',
    feature: 'Pinned columns',
    blurb: 'Keep symbols in view as the simulated quotes change.',
  },
  {
    slug: 'projects',
    title: 'Project tracker',
    feature: 'Row details',
    blurb: 'Open a project to see its tasks and owners.',
  },
  {
    slug: 'themes',
    title: 'Table themes',
    feature: 'CSS tokens',
    blurb: 'Compare the same rows across the eight packaged themes.',
  },
]
export const getDemo = (slug: string) => DEMOS.find((item) => item.slug === slug)
