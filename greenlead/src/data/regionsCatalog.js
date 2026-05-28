import { US_STATES, US_REGIONS, regionsForUi } from '../../data/usStates.js';

export { US_STATES, US_REGIONS, regionsForUi };

export function getBuiltinScrapeRegions() {
  return {
    states: US_STATES,
    regions: regionsForUi(),
  };
}
