import { withSection } from '../ui/section';
import { Insights } from './insights';

/** Your own work figures, goals and reports: the Work side of Insights (docs/insights.md). */
function WorkInsights() {
  return <Insights side="work" />;
}

export default withSection('analytics', WorkInsights);
