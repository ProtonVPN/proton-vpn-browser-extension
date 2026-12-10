'use background';
import {Event} from '../tools/telemetry';
import {recordUpsellEvent} from './recordUpsellEvent';
import {hasTrackedPromotion, addTrackedPromotion} from './promotionState';
import type {PromotionDisplayData} from './promotionTelemetry';

// Display of the same promotion can be reported again while the storage is being read
const pendingDisplays = new Set<string>();

export const handlePromotionDisplay = async ({
	notification,
	surface,
	vpnStatus,
	userId,
}: PromotionDisplayData) => {
	const id = notification.NotificationID;

	if (pendingDisplays.has(id)) {
		return;
	}

	pendingDisplays.add(id);

	try {
		// Without a user, the display cannot be deduplicated, so it is not recorded
		if (!userId || (await hasTrackedPromotion(userId, id))) {
			return;
		}

		// A display not sent (e.g. before opt-in) stays untracked so it can be sent later
		if (
			await recordUpsellEvent(
				Event.UPSELL_DISPLAY,
				notification,
				surface,
				vpnStatus,
			)
		) {
			await addTrackedPromotion(userId, id);
		}
	} finally {
		pendingDisplays.delete(id);
	}
};
