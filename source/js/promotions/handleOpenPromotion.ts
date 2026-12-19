'use background';
import {openTab} from '../tools/openTab';
import {catchPromise} from '../tools/triggerPromise';
import {Event} from '../tools/telemetry';
import {recordUpsellEvent} from './recordUpsellEvent';
import type {OpenPromotionData} from './promotionTelemetry';
import {setPendingUpgradeAttempt} from './promotionState';
import {getPromotionBillingCycle} from './getPromotionBillingCycle';
import {EXTERNAL_FLOW_TYPE} from './handleUpgradeSuccess';

export const handleOpenPromotion = ({
	url,
	notification,
	surface,
	vpnStatus,
	userId,
}: OpenPromotionData) => {
	const billingCycle = getPromotionBillingCycle(url);

	recordUpsellEvent(
		Event.UPSELL_UPGRADE_ATTEMPT,
		notification,
		surface,
		vpnStatus,
		{billing_cycle: billingCycle, flow_type: EXTERNAL_FLOW_TYPE},
	);

	if (userId) {
		catchPromise(
			setPendingUpgradeAttempt(userId, {
				reference: notification.Reference || '',
				surface,
				vpnStatus,
				billingCycle,
				time: Date.now(),
			}),
		);
	}

	catchPromise(openTab(url));
};
