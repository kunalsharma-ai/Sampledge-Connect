import { ScrollView } from 'react-native';
import { Screen } from '../../components/Screen';
import { space } from '../../theme/themes';
import { AppHeader } from '../../ui/AppHeader';
import { CreateGrid } from '../../ui/CreateGrid';

/**
 * The Create tab. Tapping the + button opens the Create sheet over whatever you are doing;
 * this page is what a link to /create (or a long press on +) shows.
 */
export default function CreateTab() {
  return (
    <Screen>
      <AppHeader title="Create" />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 120 }}>
        <CreateGrid />
      </ScrollView>
    </Screen>
  );
}
