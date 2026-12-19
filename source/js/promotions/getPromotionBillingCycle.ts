import {NO_VALUE} from '../tools/telemetry';

/**
 * The cycle chosen on the account page is unknown to the extension,
 * unless the promotion URL locks it.
 */
export const getPromotionBillingCycle = (url: string): string => {
	try {
		const params = new URL(url).searchParams;
		const cycle = params.get('cycle');

		return params.get('disableCycleSelector') === '1' &&
			cycle !== null &&
			/^\d+$/.test(cycle)
			? cycle
			: NO_VALUE;
	} catch {
		return NO_VALUE;
	}
};
