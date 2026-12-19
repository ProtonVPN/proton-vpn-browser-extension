import type {LogicalLoad} from './Logical';
import {getCacheAge} from '../tools/getCacheAge';
import {milliSeconds} from '../tools/milliSeconds';
import {fetchWithUserInfo} from '../account/fetchWithUserInfo';
import {RequestPriority, withPriority} from '../api/RequestPriority';
import {extractLoadsAndStatuses} from './extractLoadsAndStatuses';
import {getLoadsMaxAge} from './getLoadsMaxAge';
import {readCachedLoads, storeCachedLoads} from './serverStatusCache';

export type Loads = {
	loads: LogicalLoad[];
	time: number;
};

export const getLoads = async (
	statusId: string,
	priority = RequestPriority.NORMAL,
): Promise<Loads> => {
	const cache = await readCachedLoads(statusId);

	if (
		cache &&
		getCacheAge(cache) < (await getLoadsMaxAge()) - milliSeconds.fromMinutes(1)
	) {
		return cache;
	}

	const binaryData = await fetchWithUserInfo<ArrayBuffer>(
		`vpn/v2/status/${encodeURIComponent(statusId)}/binary`,
		withPriority(priority),
	);
	const loads = extractLoadsAndStatuses(binaryData);
	const time = Date.now();

	await storeCachedLoads(statusId, binaryData, time);

	return {loads, time};
};
