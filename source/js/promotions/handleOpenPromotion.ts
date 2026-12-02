'use background';
import {openTab} from '../tools/openTab';
import {catchPromise} from '../tools/triggerPromise';
import {Event} from '../tools/telemetry';
import {recordUpsellEvent} from './recordUpsellEvent';
import type {OpenPromotionData} from './promotionTelemetry';

export const handleOpenPromotion = ({
	url,
	notification,
	surface,
	vpnStatus,
}: OpenPromotionData) => {
	recordUpsellEvent(
		Event.UPSELL_UPGRADE_ATTEMPT,
		notification,
		surface,
		vpnStatus,
	);
	catchPromise(openTab(url));
};
