/**
 * Whose picture each ball wears (docs/solar-system.md → Pictures). A body that is missing here is
 * drawn from its measured colours, and its page says so.
 */
export interface MapCredit {
  by: string;
  free: 'Public domain' | 'CC BY 4.0';
  url: string;
  /** What is not a plain photo. */
  note?: string;
}
const SCOPE = { by: 'Solar System Scope, from NASA data', free: 'CC BY 4.0', url: 'https://www.solarsystemscope.com/textures/' } as const; // prettier-ignore
const usgs = (by: string, page: string, note?: string): MapCredit => ({
  by, free: 'Public domain', url: `https://astrogeology.usgs.gov/search/map/${page}`, note,
}); // prettier-ignore
const commons = (by: string, file: string, note?: string): MapCredit => ({
  by, free: 'Public domain', url: `https://commons.wikimedia.org/wiki/File:${file}`, note,
}); // prettier-ignore
const FILLED =
  'Ground that no spacecraft photographed sharply is painted in by software to match its surroundings.';
export const SOLAR_MAPS: Record<string, MapCredit> = {
  sun: { ...SCOPE, note: 'Spots, flares and loops on it are drawn.' },
  mercury: SCOPE,
  'venus-surface': commons('NASA / JPL, Magellan radar', 'Cylindrical_Map_of_Venus.jpg', 'Measured by radar through the clouds. Bright means rough ground; the colour is added.'),
  earth: { by: 'NASA Earth Observatory, Blue Marble', free: 'Public domain', url: 'https://visibleearth.nasa.gov/collection/1484/blue-marble', note: 'Clouds are drawn. They are not today’s weather.' },
  'earth-night': { by: 'NASA Earth Observatory, Black Marble', free: 'Public domain', url: 'https://earthobservatory.nasa.gov/features/NightLights' },
  moon: { by: 'NASA Scientific Visualization Studio, Lunar Reconnaissance Orbiter', free: 'Public domain', url: 'https://svs.gsfc.nasa.gov/4720' },
  mars: { ...SCOPE, note: 'Its red is toned down a little. The drifting dust is drawn.' },
  jupiter: { ...SCOPE, note: 'The movement of the clouds is drawn.' },
  saturn: { ...SCOPE, note: 'The movement of the clouds is drawn.' },
  'saturn-rings': commons('NASA / JPL / Space Science Institute, Cassini', "Saturn's_rings_in_visible_light_and_radio.jpg"),
  uranus: SCOPE,
  neptune: { ...SCOPE, note: 'This picture shows a deeper blue than the real one.' },
  pluto: commons('NASA / Johns Hopkins APL / SwRI, New Horizons', 'Pluto_color_mapmosaic.jpg', FILLED),
  charon: usgs('NASA / Johns Hopkins APL / SwRI / USGS, New Horizons', 'charon_new_horizons_lorri_mvic_global_mosaic_300m', 'The plain grey south was in the dark when New Horizons flew by.'),
  ceres: { by: 'NASA / JPL-Caltech / UCLA / MPS / DLR / IDA, Dawn', free: 'Public domain', url: 'https://dawngis.dlr.de/data/Ceres/mosaic_ceres.php' },
  vesta: commons('NASA / JPL-Caltech / UCLA / MPS / DLR / IDA, Dawn', 'Vesta_map_for_GeoHack.png', 'The plain far north was in the dark when it was photographed.'),
  io: usgs('NASA / JPL / USGS, Voyager 1 and Galileo', 'io_galileo_ssi_voyager_color_merged_global_mosaic_1km', FILLED),
  europa: usgs('NASA / JPL / USGS, Voyager and Galileo', 'europa_voyager_galileo_ssi_global_mosaic_500m', FILLED),
  ganymede: usgs('NASA / JPL / USGS, Voyager and Galileo', 'ganymede_voyager_galileo_ssi_global_mosaic_1km', FILLED),
  callisto: usgs('NASA / JPL / USGS, Voyager and Galileo', 'callisto_galileo_voyager_global_mosaic_1km', FILLED),
  titan: { by: 'NASA / JPL-Caltech / Space Science Institute / USGS, Cassini', free: 'Public domain', url: 'https://science.nasa.gov/resource/titan-mosaic-the-surface-under-the-haze/', note: `Seen in infrared: to the eye, haze hides the ground. ${FILLED}` },
  enceladus: commons('NASA / JPL-Caltech / Space Science Institute / LPI, Cassini', 'Enceladus_Color_Map.jpg', 'Its enhanced colours are toned down.'),
  mimas: commons('NASA / JPL / Space Science Institute, Cassini', 'Map_of_Mimas_2010-02_PIA12780.jpg'),
  miranda: { by: 'NASA / JPL / USGS, Voyager 2', free: 'Public domain', url: 'https://space.jpl.nasa.gov/tmaps/uranus.html', note: FILLED },
  titania: { by: 'NASA / JPL / USGS, Voyager 2', free: 'Public domain', url: 'https://space.jpl.nasa.gov/tmaps/uranus.html', note: FILLED },
  triton: { by: 'NASA / JPL-Caltech / LPI, Voyager 2', free: 'Public domain', url: 'https://science.nasa.gov/resource/map-of-triton/', note: 'The plain far north was in the dark when Voyager 2 flew by.' },
  phobos: usgs('USGS / P. Stooke, from NASA Viking pictures', 'phobos_viking_global_mosaic_5m'),
  deimos: { by: 'USGS / P. Stooke, from NASA Viking pictures', free: 'Public domain', url: 'https://planetarymaps.usgs.gov/' },
}; // prettier-ignore
/** The packages the maps were taken from, already turned to one common middle. */
export const MAPS_FROM = ['@johnmorrisdotca/wakusei-planets 1.5.2', 'astraeus 0.15.3'];

/** Photos the Learning Hub already has, by body or mission. */
export const PHOTOS: Record<string, string> = {
  moon: 'Q405', pluto: 'Q339', ceres: 'Q596', titan: 'Q2565', phobos: 'Q7547', deimos: 'Q7548',
  europa: 'Q3143', io: 'Q3123', ganymede: 'Q3169', callisto: 'Q3134', triton: 'Q3359',
  charon: 'Q6604', andromeda: 'Q2469', hubble: 'Q2513', webb: 'Q186447',
}; // prettier-ignore

/** A picture from NASA's own library (images.nasa.gov) on the page of a place or a mission. */
export interface SpacePhoto {
  /** The file, when it is not named like the page. */
  file?: string;
  by: string;
  /** Its number in the library. */
  nasa: string;
  /** What it shows, and how: a photo, false colour or a painting. */
  shows: string;
  /** Painted, not photographed. */
  art?: true;
  /** Width by height; 3 by 2 when left out. */
  shape?: number;
}
const VOYAGER: SpacePhoto = { file: 'voyager', by: 'NASA/JPL-Caltech', nasa: 'PIA17049', art: true, shows: 'A Voyager probe among the stars. Voyager 1 and 2 are built alike.' }; // prettier-ignore
export const SPACE_PHOTOS: Record<string, SpacePhoto> = {
  'orion-nebula': { by: 'NASA and the Hubble Heritage Team (STScI/AURA)', nasa: 'PIA04227', shows: 'A small part of the nebula, seen by Hubble. The curved wave is gas pushed by a very young star.' },
  'crab-nebula': { by: 'NASA/ESA/JPL/Arizona State University', nasa: 'PIA03606', shows: 'Put together from 24 Hubble pictures. The colours show different gases.' },
  'eagle-nebula': { by: 'NASA/JPL-Caltech', nasa: 'PIA25433', shows: 'Infrared light seen by the WISE telescope, turned into colours that eyes can see.' },
  pillars: { by: 'NASA, J. Hester and P. Scowen (Arizona State University)', nasa: '9514774', shape: 1325 / 1300, shows: 'Hubble’s picture of 1995. The colours show different gases. The empty corner was not photographed.' },
  sombrero: { by: 'NASA/STScI/AURA', nasa: 'PIA15226', shows: 'Seen by Hubble.' },
  sunspots: { by: 'NASA/SDO', nasa: 'GSFC_20171208_Archive_e000923', shape: 1024 / 1000, shows: 'The Sun in October 2014, with the largest spot group of that solar cycle. The orange is added.' },
  flares: { by: 'NASA/GSFC/Solar Dynamics Observatory', nasa: 'PIA21949', shows: 'The strong flare of 6 September 2017 in ultraviolet light. The straight bright line comes from the camera, not from the Sun.' },
  voyager1: VOYAGER,
  voyager2: VOYAGER,
  cassini: { by: 'NASA/JPL', nasa: 'PIA03883', art: true, shows: 'Cassini arriving at Saturn.' },
  juno: { by: 'NASA/JPL-Caltech', nasa: 'PIA19639', art: true, shows: 'Juno passing close over Jupiter.' },
  newhorizons: { by: 'NASA/Johns Hopkins APL/Southwest Research Institute/Steve Gribben', nasa: 'PIA22190', art: true, shows: 'New Horizons, small in front of the Sun, at the Kuiper Belt object Arrokoth. Painted before the visit; the real one is flatter.' },
  perseverance: { by: 'NASA/JPL-Caltech/MSSS', nasa: 'PIA26344', shows: 'The rover on Mars on 23 July 2024, put together from 62 pictures taken by the camera on its arm.' },
  curiosity: { by: 'NASA/JPL-Caltech/MSSS', nasa: 'PIA20602', shows: 'The rover on Mars in May 2016, put together from pictures taken by the camera on its arm.' },
  parker: { by: 'NASA/Kim Shiflett', nasa: 'KSC-20180419-PH_KLS01_0054', shape: 1280 / 1500, shows: 'The probe during tests in Florida, four months before launch.' },
  galileo: { by: 'NASA', nasa: 'PIA18176', art: true, shows: 'Galileo flying past the moon Io, with Jupiter behind. Its large antenna is shown open; on the real flight it never opened fully.' },
  clipper: { by: 'NASA/JPL-Caltech', nasa: 'PIA26433', art: true, shows: 'Europa Clipper with its panels open, on a basketball court to show its size.' },
  messenger: { by: 'NASA/Johns Hopkins APL/Carnegie Institution of Washington', nasa: 'PIA18145', art: true, shows: 'MESSENGER at Mercury.' },
  magellan: { by: 'NASA', nasa: 's30-71-063', shows: 'Magellan drifting away from the Space Shuttle Atlantis on 4 May 1989.' },
  dawn: { by: 'NASA/JPL', nasa: 'PIA12033', art: true, shows: 'Dawn with Vesta and Ceres. In truth the two are far apart.' },
  apollo11: { by: 'NASA/Neil Armstrong', nasa: 'as11-40-5903', shows: 'Buzz Aldrin on the Moon on 20 July 1969.' },
}; // prettier-ignore
