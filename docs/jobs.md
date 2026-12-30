# Jobs

Somebody posts a job, others apply or write under it. It is the same section in SampConnect's own app and in the
dashboards of MADP's panels, and simple on purpose (Kunal, 2026-12-29): three screens, no boards, no stages to set up.

- **Jobs**: the newest first, one search box, five quick filters and the rest behind **Filters**.
- **Post a job**: one form. Title, description, type, place of work, country, state, city (not for remote work), experience,
  how many people and the last day are needed. The pay may stay "Not disclosed". Open for 180 days at most.
- **My jobs**: who applied to yours, and where you applied.

Code: `packages/contracts/src/jobs.ts`, `apps/api/src/jobs/`, `apps/web/components/jobs/`, tests `apps/api/test/jobs.test.ts`.

## Who sees what

| What                                          | Who                                                                              |
| --------------------------------------------- | -------------------------------------------------------------------------------- |
| An open job                                   | Every adult in SampConnect. Never teens, never the open internet                 |
| A closed or expired job                       | Whoever posted it, and people who applied. Not in lists or search                |
| A job that was taken down                     | Only whoever posted it, with the reason                                          |
| An application and its CV                     | The person who posted that job, and the one who applied                          |
| How many applied                              | The person who posted it, and MADP as a number                                   |
| A phone number or e-mail address in a comment | Not accepted any more. In an older comment only the writer and the poster see it |
| Documents of a job                            | Whoever sees the job, on the screen only. There is no download or pass-on button |

People who blocked each other don't meet here either. There is no filter for gender or age.

## Files

- **CV**: PDF or Word, up to 3 MB, only with an application. Taking the application back deletes it. A Word file has
  to be saved to be read, because a browser can't show it.
- **Documents of a job**: up to three, PDF or pictures, 3 MB each, added and removed by the person who posted it, nobody else.
- The type is read from the bytes; programs are refused. Files are opened through the signed-in member's own request, so an
  address that is passed on opens nothing. What a screen shows can still be photographed.

## Comments and messages

Text only, without links to unknown websites, numbers or codes ([safety](safety.md) → Links, numbers and codes); an application
may hold a phone number and an e-mail address. **I'm interested** marks a comment; the person who posted the job can answer. Under an application the two write to
each other about that job; it opens no chat and makes no connection. Comments and jobs can be reported and come to
the same queue as other reports ([network](network.md)).

## Notifications

Category **Jobs** in the settings: `job_match`, `job_application`, `job_answer`, `job_comment`.

`job_match` goes to members whose status badge says that they look for work ([profiles](profiles.md) → Status badge) when the kind of
work, the country (or remote) and a word of what they do fit. Three a day at most; MADP can change the number or switch it off.

"Hiring" on a profile is only a status. **View jobs** stands on a card only when that person has an open job.

## Search

The search of the Network has the tabs All, People, Jobs, Hiring and Services & Freelancers ([discovery](discovery.md)).

## What MADP runs

`GET /v1/panel-network/admin/jobs` (open, closed, removed, reported), `GET, PATCH …/jobs/settings`, `POST …/jobs/:id/remove` with a
reason, `POST …/jobs/:id/restore`. The settings: the section, posting, applying, CV, documents, comments, notifications, and the
limits per day or hour. Everything is checked on the server and written to the audit log.

## Not there yet

The phone app has no Jobs screen: it shows the notifications in Activity only.
