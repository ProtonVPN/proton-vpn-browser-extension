'use background';
import type {User} from '../account/user/User';
import {loadPmCachedUser} from '../account/user/getPmUser';
import {milliSeconds} from '../tools/milliSeconds';
import {Event, NO_VALUE} from '../tools/telemetry';
import {recordUpsellEvent} from './recordUpsellEvent';
import {takePendingUpgradeAttempt} from './promotionState';

/** Payment happens on the account page, outside the extension (same value as Android) */
export const EXTERNAL_FLOW_TYPE = 'external';

const ATTRIBUTION_WINDOW = milliSeconds.fromHours(24);

/**
 * Called when the user goes from free to paid. Reports it as a success
 * of the last promotion clicked by this user, if recent enough.
 */
export const handleUpgradeSuccess = async (user: User): Promise<void> => {
	const userId = (await loadPmCachedUser()).user?.ID;

	if (!userId) {
		return;
	}

	const attempt = await takePendingUpgradeAttempt(userId, ATTRIBUTION_WINDOW);

	if (!attempt) {
		return;
	}

	await recordUpsellEvent(
		Event.UPSELL_SUCCESS,
		{Reference: attempt.reference},
		attempt.surface,
		attempt.vpnStatus,
		{
			upgraded_user_plan: user.VPN?.PlanName || NO_VALUE,
			billing_cycle: attempt.billingCycle,
			flow_type: EXTERNAL_FLOW_TYPE,
		},
	);
};
