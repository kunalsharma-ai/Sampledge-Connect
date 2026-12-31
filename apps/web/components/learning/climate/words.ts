import {
  CLIMATE_FROM, CLIMATE_ICE, CLIMATE_ICE_FROM, CLIMATE_MONTHS, CLIMATE_WARMER, climateMetres, climateSeaStep,
  type ClimateSourceId, type ClimateThing,
} from '@sampledge/contracts'; // prettier-ignore

/** What Climate Explorer says at each place on a slider. */
export const warmText = (year: number) => {
  const d = CLIMATE_WARMER[year - CLIMATE_FROM]!;
  return `${year}: ${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d).toFixed(2)} °C`;
};
export const iceText = (year: number) =>
  `${year}: ${CLIMATE_ICE[year - CLIMATE_ICE_FROM]!.toFixed(1)} million km²`;
export const monthText = (m: number) => `${CLIMATE_MONTHS[m]!} 2024`;
export const metresText = (m: number) => m < 0.05 ? 'Today' : `+${m < 10 ? m.toFixed(1) : Math.round(m)} m`; // prettier-ignore

/** Which step a drawn model shows. */
export const stepAt = (t: ClimateThing, part: number) =>
  t.steps ? Math.min(t.steps.length - 1, Math.floor(part * t.steps.length)) : 0;
export const middleOf = (t: ClimateThing, i: number) => (i + 0.5) / t.steps!.length;

const YEAR_WORDS: Record<string, readonly string[]> = {
  year: [
    'January: snow covers much of Asia and North America, while the south is green.',
    'February: the sea ice of the Arctic is close to its largest.',
    'March: day and night are equally long, and the snow begins to go back.',
    'April: spring moves north through Europe, China and the United States.',
    'May: the green reaches the forests of Siberia and Canada.',
    'June: the north is at its greenest, only the far Arctic is still white.',
    'July: the sea ice breaks up along the coasts of the north.',
    'August: the Sahel and India are green after the rain.',
    'September: the sea ice is at its smallest.',
    'October: the first snow falls on Siberia.',
    'November: the white comes south, and the north turns brown.',
    'December: the north sleeps under snow, and the rain is back in southern Africa.',
  ],
  monsoon: [
    'January: winter crops keep the plains of the north green.',
    'February: the fields of the Ganges are still green.',
    'March: the harvest begins and the land turns brown.',
    'April: heat dries the middle of India.',
    'May: the driest view of the year.',
    'June: the monsoon reaches the south and the west coast.',
    'July: the rain spreads over the country and the green follows.',
    'August: nearly all of India is green.',
    'September: the deepest green of the year.',
    'October: the rain leaves, the plants stay green.',
    'November: slowly the middle dries, and new crops are sown in the north.',
    'December: the winter crops grow in the north.',
  ],
  sahel: [
    'January: dry season. The green lies far south.',
    'February: still no rain in the Sahel.',
    'March: brown down to the edge of the forest.',
    'April: the first rain comes to the south.',
    'May: the green starts to move north.',
    'June: the rainy season of the Sahel begins.',
    'July: grass grows further north every week.',
    'August: the green edge reaches high up to the desert.',
    'September: the Sahel at its greenest.',
    'October: the rain goes back south and the edge follows.',
    'November: the grass dries.',
    'December: the land is tan again.',
  ],
  polar: [
    'January: deep winter, white from Scandinavia to Japan.',
    'February: the ice on the Arctic Ocean is still growing.',
    'March: about now there is the most sea ice.',
    'April: the snow goes back in the south.',
    'May: the south of Siberia is free of snow.',
    'June: the last snow melts along the Arctic coast.',
    'July: the ice opens along Siberia.',
    'August: the ice shrinks fast.',
    'September: the least ice of the year.',
    'October: the sea freezes again.',
    'November: snow covers Siberia.',
    'December: the white has nearly closed again.',
  ],
};
/** The sentence on the card, and where it comes from if it is a fact of its own. */
export function sayAt(t: ClimateThing, part: number): { text: string; src?: ClimateSourceId } {
  if (t.steps) return { text: t.steps[stepAt(t, part)]! };
  if (t.mode === 'sea') {
    const s = climateSeaStep(climateMetres(part));
    return s[0] === 0 ? { text: t.text } : { text: s[1], src: s[2] };
  }
  const months = YEAR_WORDS[t.id];
  if (months) return { text: months[Math.round(part * 11)]! };
  return { text: t.text };
}
export { YEAR_WORDS as MONTH_WORDS };
