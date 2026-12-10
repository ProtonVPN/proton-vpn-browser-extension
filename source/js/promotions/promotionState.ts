import {storage} from '../tools/storage';
import type {PromotionSurface, VpnStatus} from './promotionTelemetry';

/**
 * Promotion state (seen banners, tracked displays) must be scoped per user,
 * otherwise it is shared between accounts logging in to the same browser
 * (see VPNPLG-179).
 *
 * The PM user ID is used as it is stable across logins, unlike the session UID.
 * Callers are responsible for resolving it, and should skip promotions entirely
 * when no user is available rather than reading or writing unscoped state.
 */
const getScopedKey = (key: string, userId: string) => `${key}-${userId}`;

const getList = async (key: string) =>
	(await storage.getItem<string[]>(key, [])) || [];

const addToList = async (key: string, id: string) => {
	const list = await getList(key);

	if (!list.includes(id)) {
		await storage.setItem(key, [...list, id]);
	}
};

export const getSeenPromotions = (userId: string) =>
	getList(getScopedKey('seenPromotions', userId));

export const addSeenPromotion = (userId: string, id: string) =>
	addToList(getScopedKey('seenPromotions', userId), id);

export const hasTrackedPromotion = async (userId: string, id: string) =>
	(await getList(getScopedKey('trackedPromotions', userId))).includes(id);

export const addTrackedPromotion = (userId: string, id: string) =>
	addToList(getScopedKey('trackedPromotions', userId), id);

export type PendingUpgradeAttempt = {
	reference: string;
	surface: PromotionSurface;
	vpnStatus: VpnStatus;
	billingCycle: string;
	time: number;
};

const getPendingUpgradeAttemptKey = (userId: string) =>
	getScopedKey('pendingUpgradeAttempt', userId);

export const setPendingUpgradeAttempt = (
	userId: string,
	attempt: PendingUpgradeAttempt,
) => storage.setItem(getPendingUpgradeAttemptKey(userId), attempt);

/**
 * Consumes the last upgrade attempt, so a plan change is attributed at most once.
 */
export const takePendingUpgradeAttempt = async (
	userId: string,
	maxAge: number,
): Promise<PendingUpgradeAttempt | undefined> => {
	const key = getPendingUpgradeAttemptKey(userId);
	const attempt = await storage.getItem<PendingUpgradeAttempt>(key);

	if (!attempt) {
		return undefined;
	}

	await storage.removeItem(key);

	return Date.now() - attempt.time <= maxAge ? attempt : undefined;
};
