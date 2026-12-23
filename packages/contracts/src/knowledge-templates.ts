import { z } from 'zod';
import { KhDocSchema, emptyKhDoc, type KhDoc, type KhNode } from './knowledge.js';

/**
 * Knowledge Hub templates (docs/knowledge-hub.md → Templates): the built-in library, shared by
 * the API, the web app and the phone, and the shape of the ones people make themselves.
 */

export const KH_TEMPLATE_CATEGORIES = [
  { id: 'business', name: 'Business & corporate', icon: '💼' },
  { id: 'personal', name: 'Personal productivity', icon: '🌱' },
  { id: 'sales', name: 'Sales & business development', icon: '📈' },
  { id: 'project', name: 'Project & team', icon: '📌' },
  { id: 'study', name: 'Study & reference', icon: '🎓' },
] as const;
export type KhTemplateCategory = (typeof KH_TEMPLATE_CATEGORIES)[number]['id'];

export interface KhTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  category: KhTemplateCategory;
  /** Extra words search finds it by. */
  tags?: string;
  content: () => KhDoc;
}

// ── Building blocks ──

/** `**bold**` works in every text below. */
const inline = (text: string): KhNode[] =>
  text
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((t) =>
      t.startsWith('**')
        ? { type: 'text', text: t.slice(2, -2), marks: [{ type: 'bold' }] }
        : { type: 'text', text: t },
    );
const p = (text = ''): KhNode =>
  text ? { type: 'paragraph', content: inline(text) } : { type: 'paragraph' };
const h1 = (text: string): KhNode => ({
  type: 'heading',
  attrs: { level: 1 },
  content: inline(text),
});
const h2 = (text: string): KhNode => ({
  type: 'heading',
  attrs: { level: 2 },
  content: inline(text),
});
const ul = (...items: string[]): KhNode => ({
  type: 'bulletList',
  content: (items.length ? items : ['']).map((t) => ({ type: 'listItem', content: [p(t)] })),
});
const ol = (...items: string[]): KhNode => ({
  type: 'orderedList',
  attrs: { start: 1 },
  content: (items.length ? items : ['', '', '']).map((t) => ({
    type: 'listItem',
    content: [p(t)],
  })),
});
const todo = (...items: string[]): KhNode => ({
  type: 'taskList',
  content: (items.length ? items : ['', '', '']).map((t) => ({
    type: 'taskItem',
    attrs: { checked: false },
    content: [p(t)],
  })),
});
const quote = (text = ''): KhNode => ({ type: 'blockquote', content: [p(text)] });
const line: KhNode = { type: 'horizontalRule' };
/** A table with a header row; each row is its cells, or a number of empty rows. */
const table = (head: string[], rows: string[][] | number = 3): KhNode => ({
  type: 'table',
  content: [
    {
      type: 'tableRow',
      content: head.map((t) => ({ type: 'tableHeader', content: [p(t)] })),
    },
    ...(typeof rows === 'number' ? Array.from({ length: rows }, () => [] as string[]) : rows).map(
      (r) => ({
        type: 'tableRow',
        content: head.map((_, i) => ({ type: 'tableCell', content: [p(r[i] ?? '')] })),
      }),
    ),
  ],
});
/** A two-column table of labels and blanks: the facts at the top of a document. */
const facts = (...labels: string[]): KhNode => ({
  type: 'table',
  content: labels.map((t) => ({
    type: 'tableRow',
    content: [
      { type: 'tableHeader', attrs: { colwidth: [180] }, content: [p(t)] },
      { type: 'tableCell', content: [p()] },
    ],
  })),
});
const cols = (...parts: KhNode[][]): KhNode => ({
  type: 'columns',
  content: parts.map((content) => ({ type: 'column', content })),
});

const make = (
  category: KhTemplateCategory,
  color: string,
  id: string,
  icon: string,
  name: string,
  description: string,
  content: () => KhNode[],
  tags?: string,
): KhTemplate => ({
  id,
  name,
  description,
  icon,
  color,
  category,
  ...(tags ? { tags } : {}),
  // A fresh copy each time, so an editor can never change the template itself.
  content: () => structuredClone({ type: 'doc', content: content() }) as KhDoc,
});

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const KH_NOTE_TEMPLATES: KhTemplate[] = [
  {
    id: 'blank',
    name: 'Blank note',
    description: 'Start with an empty page',
    icon: '📝',
    color: '#64748b',
    category: 'personal',
    content: emptyKhDoc,
  },

  // ── Business & corporate ──
  make(
    'business',
    '#6366f1',
    'mom',
    '🗂️',
    'Minutes of meeting',
    'Attendance, discussion, decisions and actions',
    () => [
      h1('Minutes of meeting'),
      facts('Subject', 'Date and time', 'Place or link', 'Chaired by', 'Minutes by'),
      h2('Attendance'),
      table(['Name', 'Role', 'Present'], 4),
      h2('Agenda'),
      ol(),
      h2('Discussion'),
      table(['Topic', 'Key points', 'Outcome']),
      h2('Decisions'),
      ul('', ''),
      h2('Action items'),
      table(['Action', 'Owner', 'Due', 'Status'], 4),
      h2('Next meeting'),
      p('Date, time and topics: '),
    ],
    'mom record',
  ),
  make(
    'business',
    '#0ea5e9',
    'meeting-agenda',
    '📋',
    'Meeting agenda',
    'Purpose, timed topics and preparation',
    () => [
      h1('Meeting agenda'),
      facts('Subject', 'Date and time', 'Place or link', 'Organizer'),
      h2('Purpose'),
      p('By the end of this meeting we will have: '),
      h2('Topics'),
      table(
        ['Time', 'Topic', 'Led by', 'Outcome wanted'],
        [
          ['5 min', 'Welcome and last actions'],
          ['', ''],
          ['', ''],
          ['5 min', 'Decisions and next steps'],
        ],
      ),
      h2('Please prepare'),
      todo('', ''),
    ],
  ),
  make(
    'business',
    '#14b8a6',
    'meeting-summary',
    '🧾',
    'Meeting summary',
    'One-page recap to share after a meeting',
    () => [
      h1('Meeting summary'),
      p('**Date:**   **With:** '),
      h2('In short'),
      quote('Two or three sentences anyone can read in a minute.'),
      h2('What we agreed'),
      ul('', '', ''),
      h2('Who does what'),
      table(['Action', 'Owner', 'Due']),
      h2('Still open'),
      ul(''),
    ],
    'recap',
  ),
  make(
    'business',
    '#f97316',
    'project-planning',
    '🗺️',
    'Project planning',
    'Goals, milestones, resources and budget',
    () => [
      h1('Project plan'),
      facts('Project', 'Sponsor', 'Project manager', 'Start and end'),
      h2('Objectives'),
      ul('', ''),
      h2('Scope'),
      cols([p('**In scope**'), ul('')], [p('**Out of scope**'), ul('')]),
      h2('Milestones'),
      table(['Milestone', 'Owner', 'Due', 'Done when'], 4),
      h2('Team and resources'),
      table(['Name', 'Role', 'Time needed']),
      h2('Budget'),
      table(['Item', 'Planned', 'Actual']),
      h2('Risks'),
      ul(''),
    ],
  ),
  make(
    'business',
    '#22c55e',
    'project-status',
    '🚦',
    'Project status report',
    'Health, progress, blockers and next steps',
    () => [
      h1('Project status report'),
      facts('Project', 'Period', 'Prepared by'),
      h2('Overall health'),
      table(
        ['Area', 'Status (green / amber / red)', 'Comment'],
        [['Schedule'], ['Budget'], ['Scope'], ['Quality']],
      ),
      h2('Done this period'),
      ul('', ''),
      h2('Planned next'),
      ul('', ''),
      h2('Blockers and help needed'),
      table(['Blocker', 'Impact', 'Needed from']),
    ],
  ),
  make(
    'business',
    '#a855f7',
    'business-proposal',
    '🤝',
    'Business proposal',
    'Problem, solution, price and terms',
    () => [
      h1('Business proposal'),
      p('**Prepared for:** '),
      p('**Prepared by:** '),
      p('**Valid until:** '),
      line,
      h2('Summary'),
      p(),
      h2('Your situation'),
      p('What we understood about your need: '),
      h2('What we propose'),
      ul('', '', ''),
      h2('Deliverables and timeline'),
      table(['Deliverable', 'Description', 'Delivery']),
      h2('Investment'),
      table(['Item', 'Quantity', 'Price', 'Total']),
      h2('Why us'),
      ul(''),
      h2('Terms'),
      p(),
      h2('Acceptance'),
      facts('Name and title', 'Signature', 'Date'),
    ],
    'quote offer',
  ),
  make(
    'business',
    '#0ea5e9',
    'brd',
    '📐',
    'Business requirements document',
    'What the business needs, and how it is accepted',
    () => [
      h1('Business requirements document'),
      facts('Project', 'Version', 'Author', 'Approved by'),
      h2('Background'),
      p(),
      h2('Business objectives'),
      ol(),
      h2('Stakeholders'),
      table(['Name', 'Role', 'Interest']),
      h2('Requirements'),
      table(
        ['ID', 'Requirement', 'Priority', 'Accepted when'],
        [['BR-1'], ['BR-2'], ['BR-3'], ['BR-4']],
      ),
      h2('Assumptions and constraints'),
      ul('', ''),
      h2('Open questions'),
      ul(''),
    ],
    'brd requirement',
  ),
  make(
    'business',
    '#ef4444',
    'sop',
    '🧭',
    'Standard operating procedure',
    'Who does what, step by step',
    () => [
      h1('Standard operating procedure'),
      facts('Title', 'Number and version', 'Owner', 'Effective from', 'Review by'),
      h2('Purpose'),
      p(),
      h2('Applies to'),
      p(),
      h2('Responsibilities'),
      table(['Role', 'Responsible for'], 2),
      h2('Procedure'),
      ol('', '', '', ''),
      h2('Records to keep'),
      ul(''),
      h2('Changes'),
      table(['Version', 'Date', 'What changed', 'By'], 1),
    ],
    'sop process',
  ),
  make(
    'business',
    '#ef4444',
    'bcp',
    '🛟',
    'Business continuity plan',
    'Keep critical work running in a disruption',
    () => [
      h1('Business continuity plan'),
      facts('Business unit', 'Plan owner', 'Last tested'),
      h2('Critical activities'),
      table(['Activity', 'Longest acceptable stop', 'Minimum needed to run']),
      h2('What could happen'),
      table(['Event', 'Effect', 'First response']),
      h2('Emergency contacts'),
      table(['Name', 'Role', 'Phone', 'Backup']),
      h2('Recovery steps'),
      ol('', '', ''),
      h2('Telling people'),
      ul('Staff: ', 'Clients: ', 'Suppliers: '),
      h2('Tests'),
      table(['Date', 'What was tested', 'Result'], 2),
    ],
    'bcp disaster',
  ),
  make(
    'business',
    '#eab308',
    'risk-assessment',
    '⚠️',
    'Risk assessment',
    'Likelihood, impact and controls',
    () => [
      h1('Risk assessment'),
      facts('Activity or area', 'Assessed by', 'Date'),
      p('Score = likelihood (1–5) × impact (1–5). 15 and above needs action now.'),
      table(
        ['Risk', 'Who or what is affected', 'Likelihood', 'Impact', 'Score', 'Controls', 'Owner'],
        5,
      ),
      h2('Actions'),
      todo('', ''),
      h2('Review'),
      p('Next review on: '),
    ],
  ),
  make(
    'business',
    '#64748b',
    'decision-log',
    '⚖️',
    'Decision log',
    'What was decided, why and by whom',
    () => [
      h1('Decision log'),
      table(['No.', 'Date', 'Decision', 'Why', 'Options turned down', 'Decided by'], 6),
    ],
  ),
  make(
    'business',
    '#0ea5e9',
    'daily-report',
    '🗓️',
    'Daily work report',
    'Done today, planned tomorrow, blockers',
    () => [
      h1('Daily work report'),
      p('**Date:**   **Name:** '),
      h2('Done today'),
      table(['Task', 'Time spent', 'Status']),
      h2('Planned for tomorrow'),
      todo('', ''),
      h2('Blockers'),
      ul(''),
    ],
  ),
  make(
    'business',
    '#14b8a6',
    'weekly-report',
    '📆',
    'Weekly progress report',
    'Highlights, numbers and next week',
    () => [
      h1('Weekly progress report'),
      p('**Week:**   **Prepared by:** '),
      h2('Highlights'),
      ul('', ''),
      h2('Progress'),
      table(['Goal', 'Planned', 'Done', 'Comment']),
      h2('Issues'),
      table(['Issue', 'Action', 'Owner'], 2),
      h2('Next week'),
      todo('', '', ''),
    ],
  ),
  make(
    'business',
    '#22c55e',
    'monthly-report',
    '📊',
    'Monthly performance report',
    'Targets against results, with learnings',
    () => [
      h1('Monthly performance report'),
      facts('Month', 'Team', 'Prepared by'),
      h2('Summary'),
      p(),
      h2('Results'),
      table(['Measure', 'Target', 'Actual', 'Last month', 'Comment'], 5),
      h2('What went well'),
      ul(''),
      h2('What to improve'),
      ul(''),
      h2('Plan for next month'),
      ol(),
    ],
    'kpi',
  ),

  // ── Personal productivity ──
  make(
    'personal',
    '#eab308',
    'daily',
    '☀️',
    'Daily planner',
    'Top three, schedule and notes for today',
    () => [
      h2('Today’s focus'),
      todo('', '', ''),
      h2('Schedule'),
      table(
        ['Time', 'Plan'],
        [['Morning'], ['Midday'], ['Afternoon'], ['Evening']],
      ),
      h2('Notes'),
      p(),
      h2('Remember'),
      ul(''),
    ],
    'daily notes',
  ),
  make(
    'personal',
    '#0ea5e9',
    'weekly-planner',
    '🗓️',
    'Weekly planner',
    'Goals for the week and a plan for each day',
    () => [
      h1('Week of '),
      h2('Goals this week'),
      todo('', '', ''),
      table(
        ['Day', 'Plan', 'Done'],
        DAYS.map((d) => [d]),
      ),
      h2('Look back'),
      p('What went well, and what to change: '),
    ],
  ),
  make(
    'personal',
    '#6366f1',
    'monthly-planner',
    '📅',
    'Monthly planner',
    'Priorities, dates and a week-by-week plan',
    () => [
      h1('Month: '),
      h2('Priorities'),
      ol('', '', ''),
      h2('Important dates'),
      table(['Date', 'What'], 4),
      h2('Week by week'),
      table(['Week', 'Focus'], [['Week 1'], ['Week 2'], ['Week 3'], ['Week 4']]),
      h2('Look back'),
      p(),
    ],
  ),
  make(
    'personal',
    '#ec4899',
    'journal',
    '📔',
    'Personal journal',
    'Mood, moments and gratitude',
    () => [
      h2('Date: '),
      p('**Mood:** '),
      h2('What happened'),
      p(),
      h2('Three things I’m grateful for'),
      ol('', '', ''),
      h2('What I learned'),
      p(),
    ],
    'diary',
  ),
  make(
    'personal',
    '#22c55e',
    'goal-tracker',
    '🎯',
    'Goal tracker',
    'A goal, why it matters and the steps',
    () => [
      h1('Goal: '),
      facts('Why it matters', 'I’ll know it’s done when', 'Target date'),
      h2('Steps'),
      table(['Step', 'By when', 'Done']),
      h2('Progress'),
      table(['Date', 'Update']),
      h2('What could get in the way'),
      ul(''),
    ],
  ),
  make(
    'personal',
    '#14b8a6',
    'habit-tracker',
    '🔁',
    'Habit tracker',
    'Tick habits off, day by day',
    () => [
      h1('Habit tracker'),
      p('**Week of:** '),
      table(['Habit', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], 5),
      h2('Reward when I keep it up'),
      p(),
    ],
  ),
  make(
    'personal',
    '#22c55e',
    'checklist',
    '✅',
    'To-do list',
    'Items to tick off (not assigned tasks)',
    () => [todo('', '', '')],
    'todo checklist',
  ),
  make(
    'personal',
    '#ec4899',
    'ideas',
    '💡',
    'Brainstorming notes',
    'Ideas first, sort them after',
    () => [
      h1('Brainstorm: '),
      p('**Question:** '),
      h2('Ideas'),
      ul('', '', '', ''),
      h2('Best three'),
      table(['Idea', 'Why it matters', 'First step']),
      h2('Open questions'),
      ul(''),
    ],
    'ideas',
  ),
  make(
    'personal',
    '#14b8a6',
    'reading',
    '📚',
    'Reading notes',
    'Source, key points and quotes',
    () => [
      h1('Reading notes'),
      p('**Title:** '),
      p('**Author:** '),
      h2('Key points'),
      ul(''),
      h2('Quotes'),
      quote(),
      h2('My thoughts'),
      p(),
    ],
    'book',
  ),
  make(
    'personal',
    '#ef4444',
    'important-info',
    '📌',
    'Important information',
    'References, contacts and renewals in one place',
    () => [
      h1('Important information'),
      p('Keep reference numbers here, not passwords or PINs.'),
      h2('References'),
      table(['What', 'Number or link', 'Notes']),
      h2('Contacts'),
      table(['Name', 'For', 'Phone or email']),
      h2('Renewals'),
      table(['What', 'Renew by', 'Done']),
    ],
  ),

  // ── Sales & business development ──
  make(
    'sales',
    '#0ea5e9',
    'client-meeting',
    '🤝',
    'Client meeting notes',
    'Needs, concerns and agreed next steps',
    () => [
      h1('Client meeting notes'),
      facts('Client', 'Date', 'People present', 'Purpose'),
      h2('What they need'),
      ul('', ''),
      h2('Concerns raised'),
      ul(''),
      h2('What we promised'),
      todo('', ''),
      h2('Next step'),
      p('What, who and when: '),
    ],
  ),
  make(
    'sales',
    '#6366f1',
    'sales-call',
    '📞',
    'Sales call summary',
    'Need, budget, authority, timing',
    () => [
      h1('Sales call summary'),
      facts('Company', 'Contact', 'Date', 'Stage'),
      table(['Question', 'Answer'], [['Need'], ['Budget'], ['Who decides'], ['Timing']]),
      h2('Objections'),
      table(['They said', 'We answered'], 2),
      h2('Follow up'),
      todo('Send a summary by email', ''),
    ],
  ),
  make(
    'sales',
    '#22c55e',
    'lead-tracking',
    '🧲',
    'Lead tracking notes',
    'Every lead, its stage and next action',
    () => [
      h1('Lead tracking'),
      table(['Lead', 'Source', 'Interest', 'Stage', 'Value', 'Next action', 'When'], 6),
      h2('Notes'),
      p(),
    ],
  ),
  make(
    'sales',
    '#f97316',
    'follow-up',
    '⏰',
    'Follow-up planner',
    'Who to contact, when and about what',
    () => [
      h1('Follow-up planner'),
      table(['Client', 'Last contact', 'Next contact', 'How', 'About', 'Done'], 6),
      h2('This week'),
      todo('', '', ''),
    ],
  ),
  make(
    'sales',
    '#14b8a6',
    'client-requirements',
    '📝',
    'Client requirements',
    'What the client asked for, by priority',
    () => [
      h1('Client requirements'),
      facts('Client', 'Contact', 'Date'),
      h2('Goal in the client’s words'),
      quote(),
      h2('Requirements'),
      table(['Requirement', 'Must / should / could', 'Comment'], 5),
      h2('Limits'),
      ul('Budget: ', 'Deadline: ', 'Other: '),
      h2('To clarify'),
      todo('', ''),
    ],
  ),
  make(
    'sales',
    '#a855f7',
    'proposal-notes',
    '🖋️',
    'Proposal notes',
    'Collect what goes into a proposal',
    () => [
      h1('Proposal notes'),
      facts('Client', 'Due', 'Decision by'),
      h2('Key message'),
      p(),
      h2('What to include'),
      todo('Problem', 'Solution', 'Price', 'Timeline', 'References'),
      h2('Pricing ideas'),
      table(['Option', 'What’s in it', 'Price']),
      h2('Competitors'),
      table(['Name', 'Strong at', 'Our answer'], 2),
    ],
  ),
  make(
    'sales',
    '#eab308',
    'negotiation',
    '⚖️',
    'Negotiation tracker',
    'Positions, limits and concessions',
    () => [
      h1('Negotiation tracker'),
      facts('With', 'About', 'Our best alternative'),
      h2('Positions'),
      table(
        ['Point', 'We want', 'Our limit', 'They want', 'Agreed'],
        [['Price'], ['Payment terms'], ['Delivery'], ['']],
      ),
      h2('Rounds'),
      table(['Date', 'What was offered', 'Reply']),
      h2('Final terms'),
      p(),
    ],
  ),

  // ── Project & team ──
  make(
    'project',
    '#f97316',
    'project-brief',
    '📌',
    'Project brief',
    'Goal, scope, people and references',
    () => [
      h1('Project brief'),
      h2('Goal'),
      p(),
      h2('Scope'),
      ul('In scope: ', 'Out of scope: '),
      h2('People'),
      table(['Name', 'Role', 'Contact'], 2),
      h2('References'),
      ul(''),
    ],
  ),
  make(
    'project',
    '#0ea5e9',
    'task-planning',
    '🧩',
    'Task planning',
    'Break work into parts with effort and order',
    () => [
      h1('Task planning'),
      p('**Result wanted:** '),
      table(['Task', 'Depends on', 'Effort', 'Who', 'Due'], 6),
      p('To assign and follow these, create them in Tasks.'),
      h2('Risks'),
      ul(''),
    ],
  ),
  make(
    'project',
    '#6366f1',
    'sprint-planning',
    '🏃',
    'Sprint planning',
    'Sprint goal, capacity and backlog',
    () => [
      h1('Sprint planning'),
      facts('Sprint', 'Dates', 'Sprint goal'),
      h2('Capacity'),
      table(['Person', 'Days available', 'Notes']),
      h2('Selected work'),
      table(['Item', 'Points', 'Owner', 'Done when'], 5),
      h2('Risks and dependencies'),
      ul(''),
    ],
    'agile scrum',
  ),
  make(
    'project',
    '#ec4899',
    'retrospective',
    '🔄',
    'Retrospective',
    'Keep, change and try',
    () => [
      h1('Retrospective'),
      p('**Period:**   **Team:** '),
      cols(
        [h2('Went well'), ul('', '')],
        [h2('Didn’t go well'), ul('', '')],
        [h2('Try next'), ul('', '')],
      ),
      h2('Actions'),
      table(['Action', 'Owner', 'By when']),
    ],
    'agile scrum retro',
  ),
  make(
    'project',
    '#ef4444',
    'risk-register',
    '🛡️',
    'Project risk register',
    'Every risk with its response and owner',
    () => [
      h1('Project risk register'),
      table(
        ['ID', 'Risk', 'Likelihood', 'Impact', 'Response', 'Owner', 'Status'],
        [['R-1'], ['R-2'], ['R-3'], ['R-4'], ['R-5']],
      ),
      h2('Closed risks'),
      ul(''),
    ],
  ),
  make(
    'project',
    '#14b8a6',
    'team-meeting',
    '👥',
    'Team meeting notes',
    'Updates, topics and actions',
    () => [
      h1('Team meeting'),
      p('**Date:**   **Notes by:** '),
      h2('Round of updates'),
      table(['Name', 'Update', 'Needs help with'], 4),
      h2('Topics'),
      ol(),
      h2('Actions'),
      todo('', ''),
    ],
    'standup',
  ),
  make(
    'project',
    '#a855f7',
    'employee-feedback',
    '🌟',
    'Employee feedback',
    'Strengths, growth and agreed goals',
    () => [
      h1('Employee feedback'),
      facts('Name', 'Role', 'Period', 'Conversation date'),
      h2('Strengths, with examples'),
      ul('', ''),
      h2('To develop'),
      ul(''),
      h2('Their view'),
      p(),
      h2('Goals agreed'),
      table(['Goal', 'Support needed', 'Review on']),
    ],
    'review appraisal 1:1',
  ),
  make(
    'project',
    '#eab308',
    'training-notes',
    '🎓',
    'Training notes',
    'What was taught and how to use it',
    () => [
      h1('Training notes'),
      facts('Topic', 'Trainer', 'Date'),
      h2('Main points'),
      ul('', '', ''),
      h2('Try it yourself'),
      ol('', ''),
      h2('Questions to ask'),
      ul(''),
      h2('I’ll use this for'),
      p(),
    ],
    'learning course',
  ),

  // ── Study & reference ──
  make(
    'study',
    '#6366f1',
    'cornell',
    '🎓',
    'Study notes (Cornell)',
    'Cues, notes and a summary',
    () => [
      {
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              { type: 'tableHeader', attrs: { colwidth: [180] }, content: [p('Cues')] },
              { type: 'tableHeader', content: [p('Notes')] },
            ],
          },
          {
            type: 'tableRow',
            content: [
              { type: 'tableCell', attrs: { colwidth: [180] }, content: [p()] },
              { type: 'tableCell', content: [p()] },
            ],
          },
        ],
      },
      h2('Summary'),
      p(),
    ],
  ),
  make(
    'study',
    '#ef4444',
    'instructions',
    '🧭',
    'How-to / instructions',
    'Steps someone can follow',
    () => [
      h1('How to …'),
      p('Purpose: '),
      h2('Before you start'),
      ul(''),
      h2('Steps'),
      ol(),
      h2('Notes'),
      p(),
    ],
  ),
];

export const khTemplate = (id: string | undefined) =>
  KH_NOTE_TEMPLATES.find((t) => t.id === id) ?? null;

// ── Templates people make ──

export const KH_MAX_MY_TEMPLATES = 200;

/** A template someone saved, listed next to the built-in ones. */
export interface KhMyTemplate {
  templateId: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  category: KhTemplateCategory;
  content: KhDoc;
  /** `workspace`: everyone in the workspace can use it. */
  audience: 'private' | 'workspace';
  ownerId: string;
  ownerName: string;
  mine: boolean;
  updatedAt: string;
}

export const SaveKhTemplateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(300).default(''),
  icon: z.string().min(1).max(16).default('📄'),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .default('#6366f1'),
  category: z
    .enum(KH_TEMPLATE_CATEGORIES.map((c) => c.id) as [KhTemplateCategory, ...KhTemplateCategory[]])
    .default('business'),
  audience: z.enum(['private', 'workspace']).default('private'),
  /** Left out when only the name, look or audience changes. */
  content: KhDocSchema.optional(),
});
export type SaveKhTemplateRequest = z.input<typeof SaveKhTemplateSchema>;

/** GET /v1/knowledge/templates: yours and your workspace's, with your favourites and recents. */
export interface KhTemplateLibrary {
  mine: KhMyTemplate[];
  /** Built-in ids and `templateId`s. */
  favorites: string[];
  recent: string[];
}
