import type { ImageSourcePropType } from 'react-native';
import type { GroupPictureId } from '@sampledge/contracts';

/** Built-in group pictures (copied from apps/web/public/group-pictures, scripts/group-pictures.py). */
export const GROUP_PICTURE_SOURCES: Record<GroupPictureId, ImageSourcePropType> = {
  sunset: require('../../assets/group-pictures/sunset.jpg'),
  beach: require('../../assets/group-pictures/beach.jpg'),
  mountains: require('../../assets/group-pictures/mountains.jpg'),
  snow_peaks: require('../../assets/group-pictures/snow_peaks.jpg'),
  forest: require('../../assets/group-pictures/forest.jpg'),
  ocean: require('../../assets/group-pictures/ocean.jpg'),
  sunrise_field: require('../../assets/group-pictures/sunrise_field.jpg'),
  desert: require('../../assets/group-pictures/desert.jpg'),
  city: require('../../assets/group-pictures/city.jpg'),
  night_sky: require('../../assets/group-pictures/night_sky.jpg'),
  aurora: require('../../assets/group-pictures/aurora.jpg'),
  galaxy: require('../../assets/group-pictures/galaxy.jpg'),
  confetti: require('../../assets/group-pictures/confetti.jpg'),
  hearts: require('../../assets/group-pictures/hearts.jpg'),
  bokeh: require('../../assets/group-pictures/bokeh.jpg'),
  waves: require('../../assets/group-pictures/waves.jpg'),
};
