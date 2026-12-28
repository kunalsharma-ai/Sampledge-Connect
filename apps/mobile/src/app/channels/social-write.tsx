import { SocialCompose } from '../../components/publishing/SocialCompose';
import { SocialSpaceProvider } from '../../lib/socialPublishing';
import { withSection } from '../../ui/section';

/** A post for the company's accounts (docs/company-social.md). */
function CompanyPost() {
  return (
    <SocialSpaceProvider value="company">
      <SocialCompose />
    </SocialSpaceProvider>
  );
}
export default withSection('channels', CompanyPost);
