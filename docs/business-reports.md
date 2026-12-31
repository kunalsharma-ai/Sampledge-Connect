# Analytics & Reports (Business)

Module `business.analytics`. Code `apps/api/src/business/reports/`, rules and metrics in
`packages/contracts/src/business-reports.ts`, migration `237-business-reports`, tests
`apps/api/test/business-reports.test.ts`. Console limit `maxReports` (saved reports, 50 unless changed).

- **Overview:** what waits for somebody (late conversations, new orders, bookings today, unhappy
  customers, late tickets) and the main numbers of the last 30 days.
- **Reports:** choose the period, what it is compared with, the channel and the numbers. Parts:
  customers and sales, orders, bookings, messages, support, loyalty.
- **Only what a person may see:** a number of a section somebody does not have is left out, also from
  files and emails. It is worked out for each reader, never for whoever saved the report.
- A number without anything to count shows a dash, not 0. Days are those of the time zone of the business.
- **Files:** Excel, PDF and CSV. Text starting with `=`, `+`, `-` or `@` is made harmless.
- **Saved and by email:** every day, week or month to people of the team who have the module. Whoever lost
  Business gets nothing more. If an email does not go out, the report says why.
- Phone: numbers, saved reports, sharing PDF and Excel. Setting up saved reports is on the web.
- **Activity** (managers): see [business-roles.md](business-roles.md).
