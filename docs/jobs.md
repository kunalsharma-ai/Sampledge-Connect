# Jobs

One section with two sides, for the same account: **Find a job** and **I am hiring**. It is the same in SampConnect's own app
and in the dashboards of MADP's panels (Kunal, 2026-12-30; it replaces the three simple screens of 2026-12-29).

**Nobody uploads a CV, a paper or any other file.** The only picture is a company's logo, 1 MB at most.

| Side        | Tabs                                         |
| ----------- | -------------------------------------------- |
| Find a job  | Discover · For you · Saved · My applications |
| I am hiring | My jobs · Post a job · Applicants            |

Code: `packages/contracts/src/{jobs,job-company,job-text}.ts`, `apps/api/src/jobs/`, `apps/web/components/jobs/`,
`apps/web/app/jobs.css`. Tests: `apps/api/test/jobs.test.ts`, "Jobs:" in `apps/web/e2e/connect.spec.ts`.

## Post a job

Seven steps: company, job, description, pay, questions, settings, preview. What is written is saved by itself as a draft
(20 at most) and is only for its writer. A step goes on when what it needs is there. A job is open for 180 days at most.

- **Company**: written once, used for every next job. Or "Myself, no company".
- **Logo**: with a website given, the server looks for the logo on that website only, shows it, and the person keeps, replaces or
  removes it. Without one the first letters stand there; nothing is made up or taken from elsewhere. The server opens public
  addresses only (`company-look.ts` on `safe-fetch`), reads the type from the bytes and stores a copy.
- **Description**: headings, bold, lists and links, kept as data (`JobText`) and never as HTML.
- **Questions**: which details are asked, and up to 15 of one's own.

After that a job can be edited, paused, opened again, closed, copied and deleted. Deleting a job somebody applied to puts it in the
archive, so the applications stay.

## Find and apply

Search, a place, categories and filters that work together; each filter in use is a chip that can be taken away. The lists on
Discover hold real jobs only, and a list with one or two jobs is left out.

**For you** needs no guessing: each job says why it is there ("Matches React", "You chose IT and software"). It uses the skills and
trade of the profile and what the person chose under "What I look for". Answers from surveys and anything about health are never used.

Applying is a form in steps with a look at everything before it is sent. It gets a number (`SC-…`), can be sent once per job, and can
be taken back, which deletes the words in it. "Viewed" stands there only after the application was really opened.

## Applicants

Status, private notes and tags, answers to many at once, messages about this job, and interviews: a day, a time and a text. The
other side accepts, declines or asks for another time. No calls. Notes and tags never leave the hiring side.

## Who sees what

| What                                        | Who                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------- |
| An open job                                 | Every adult in SampConnect. Never teens, never the open internet          |
| A paused, closed or expired job             | Whoever posted it, and people who applied. Not in lists or search         |
| A job that waits for a check or was removed | Only whoever posted it, with the reason                                   |
| An application                              | The person who posted that job, and the one who applied. Stored encrypted |
| Notes and tags                              | Only the person who posted the job                                        |
| How many applied                            | Everybody who sees the job, and MADP, as a number                         |
| A comment                                   | Everybody who sees the job                                                |

People who blocked each other don't meet here either. There is no filter for gender or age.

## Comments

Text only, with answers, likes and "I'm interested". Whoever posted the job can pin, hide, remove and close them. Comments and jobs can
be reported and come to the same queue as other reports ([network](network.md)).

## Sharing

A job goes to one's own connections as a notice, 60 a day at most. SampConnect's own app also has a link and other apps; the link
opens after signing in. The panels have neither.

## Safety

Plain rules, the same for everybody (`jobMarks`): a job that asks for money, bank details or identity papers, that is online already, or
whose pay is far above what is usual, waits for a person of our team. The writer reads why. The verified tick of a company is given by
hand in MADP only.

## Notifications

Category **Jobs** in the settings: `job_match`, `job_application`, `job_answer`, `job_comment`, `job_interview`, `job_sent`, `job_share`.
An application, an answer, a comment and an interview are heard; a matching job, a shared job and the receipt of an own application
wait in the bell ([notifications](notifications.md)).

`job_match` goes to members whose status badge says that they look for work ([profiles](profiles.md) → Status badge) when the job fits.
Three a day at most; MADP can change the number or switch it off.

## What MADP runs

`/v1/panel-network/admin/jobs`: `GET` (open, review, closed, removed, reported), `GET, PATCH settings`, `POST :id/release`,
`POST :id/feature`, `POST :id/remove` with a reason, `POST :id/restore`, `GET companies`, `POST companies/:id/verify`. The settings hold
the switches, which new jobs are checked first, the limits, how long applications stay, and the choices that are off. Everything is
checked on the server and written to the audit log. MADP never gets who applied or what they wrote.

## From before 2026-12-30

Migration `207-recruitment` keeps every job, application and comment and gives them the new fields. CVs and papers that were uploaded
before are not shown or read any more; they are still stored in `job_files` until the owner decides to delete them.

## Not there yet

The phone app has no Jobs screen: it shows the notifications in Activity only.
