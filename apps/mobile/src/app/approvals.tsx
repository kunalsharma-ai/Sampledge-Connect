import { withSection } from '../ui/section';
import { Tasks } from './tasks';

/** Approvals as its own Work entry (docs/navigation.md → "Work and Social"). */
function Approvals() {
  return <Tasks mode="approvals" />;
}

export default withSection('approvals', Approvals);
