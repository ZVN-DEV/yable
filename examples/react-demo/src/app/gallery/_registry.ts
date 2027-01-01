export interface DemoMeta {
  slug: string
  title: string
  feature: string
  blurb: string
  ember?: boolean
}

export const examples: DemoMeta[] = [
  {
    slug: 'orders',
    title: 'Approve held orders',
    feature: 'Order exception queue',
    blurb:
      'Select the ready orders on the first page and approve them together. Order 4813 needs a retry. Assign an owner to release an unassigned order.',
  },
  {
    slug: 'budget',
    title: 'Revise the Q1 forecast',
    feature: 'Budget vs. forecast',
    blurb:
      'January is closed. Edit February and March or paste two columns of whole dollar amounts into February. Review the difference before saving.',
  },
  {
    slug: 'invoices',
    title: 'Reconcile vendor invoices',
    feature: 'Server-side grouping',
    blurb:
      'Open Quarry Press, then Mill Paper. Find the invoice that put paper costs $120 over the purchase order and check the reason for the charge.',
  },
  {
    slug: 'receiving',
    title: 'Check a delivery',
    feature: 'Mobile receiving list',
    blurb:
      'Count the cartons on delivery 804. Save the paper count twice to retry a dropped connection, then check which items arrived short or over.',
  },
  {
    slug: 'audit-log',
    title: 'Trace order changes',
    feature: 'Read-only audit log',
    blurb:
      'Find the rejected change to order 4813 and compare it with the successful retry. Filter by date and result before exporting the records.',
  },
  {
    slug: 'virtualized',
    title: 'Search 34,891 electricity records',
    feature: 'Row virtualization',
    blurb:
      'Search for France and choose Wind to see 25 years of output. As you scroll, Yable renders only the visible rows and a small buffer.',
    ember: true,
  },
  {
    slug: 'pivot',
    title: 'Compare five years of output',
    feature: 'Pivot tables',
    blurb:
      'Switch the source from Solar to Hydro and watch Brazil move up the list. Select a year to sort by that year’s output.',
    ember: true,
  },
  {
    slug: 'grouping',
    title: 'Trace $270 in extra freight costs',
    feature: 'Grouped subtotals',
    blurb:
      'Select “Only adjustments” and find waybill 3322. Two hours of waiting time account for $170 of the difference.',
  },
  {
    slug: 'spreadsheet',
    title: 'Price a print run',
    feature: 'Spreadsheet formulas',
    blurb:
      'A larger run spreads the setup fee across more copies. Try 2,500 copies and check the cost per catalog.',
  },
  {
    slug: 'adaptive',
    title: 'Review upcoming renewals',
    feature: 'Mobile layouts',
    blurb:
      'Find the two accounts marked “Watch” or “At risk.” On a phone, open either account to check the renewal date.',
  },
]

// Still routable from old links and the sitemap. The gallery only lists the working set.
export const DEMOS: DemoMeta[] = [
  ...examples,
  {
    slug: 'contacts',
    title: 'Find a teammate',
    feature: 'Column search',
    blurb:
      'Search by role, department or name. Select an email address to open a message in your mail app.',
  },
  {
    slug: 'pricing',
    title: 'Compare subscription plans',
    feature: 'Custom cells',
    blurb: 'Checkmarks show what each sample plan includes. Numbers show usage limits.',
  },
  {
    slug: 'leaderboard',
    title: 'Compare players by win rate',
    feature: 'In-cell charts',
    blurb:
      'The highest score and the best win rate can belong to different players. Sort the Win rate column to compare them.',
  },
  {
    slug: 'crm',
    title: 'Update a sales forecast',
    feature: 'Saving edits',
    blurb:
      'Change a deal’s value or probability. The table shows the edit while the simulated server checks it.',
  },
  {
    slug: 'server-data',
    title: 'Approve an account change',
    feature: 'Server updates',
    blurb:
      'Approve Atlas to see a successful save. Try the Delta update to see Yable restore the previous value after a rejection.',
  },
  {
    slug: 'org',
    title: 'Trace a team’s budget',
    feature: 'Expandable rows',
    blurb:
      'Expand a manager’s row to compare the budgets and headcounts of the teams that report to them.',
  },
  {
    slug: 'trading',
    title: 'Track changing prices',
    feature: 'Pinned columns',
    blurb:
      'Scroll across a row to compare the latest price with the day’s change. The stock symbol stays in view.',
  },
  {
    slug: 'projects',
    title: 'Check a project’s budget',
    feature: 'Row details',
    blurb:
      'Open a project to see how much of its budget it has spent and who owns the remaining tasks.',
  },
  {
    slug: 'themes',
    title: 'Preview eight table themes',
    feature: 'CSS variables',
    blurb:
      'Switch themes on the same set of rows. Try a denser layout or add borders to compare how much fits on screen.',
  },
]
export const getDemo = (slug: string) => DEMOS.find((item) => item.slug === slug)
