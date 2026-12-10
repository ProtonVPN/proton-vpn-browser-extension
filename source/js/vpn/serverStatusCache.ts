import {type CacheWrappedValue, storage} from '../tools/storage';
import {
	arrayToBinaryString,
	binaryStringToArray,
	decodeBase64,
	encodeBase64,
} from '../encoding';
import type {LogicalLoad} from './Logical';
import {extractLoadsAndStatuses} from './extractLoadsAndStatuses';
import {logicalServers} from './logicalServers';

export type CachedLoads = {
	loads: LogicalLoad[];
	time: number;
};

/**
 * The binary status file is stored as base64 (~12 times smaller than the
 * decoded loads and faster to read, even with the decoding).
 * Previous versions stored the decoded loads as JSON in "server-status-*",
 * so a different key ensures they are never decoded as base64.
 */
const getKey = (statusId: string) => 'binary-server-status-' + statusId;

export const readCachedLoads = async (
	statusId: string,
): Promise<CachedLoads | undefined> => {
	const cache = await storage.getItem<CacheWrappedValue<string>>(
		getKey(statusId),
	);

	if (typeof cache?.value !== 'string' || typeof cache.time !== 'number') {
		return undefined;
	}

	try {
		return {
			loads: extractLoadsAndStatuses(
				binaryStringToArray(decodeBase64(cache.value)).buffer,
			),
			time: cache.time,
		};
	} catch {
		return undefined;
	}
};

export const storeCachedLoads = (
	statusId: string,
	binaryData: ArrayBuffer,
	time: number,
) =>
	storage.setItem(getKey(statusId), {
		value: encodeBase64(arrayToBinaryString(new Uint8Array(binaryData))),
		time,
	});

/** One-off cleanup of the JSON cache from previous versions (statusId never changed so far) */
export const removeLegacyCachedLoads = async () => {
	const statusId = (await logicalServers.get())?.statusId;

	if (statusId) {
		await storage.removeItem('server-status-' + statusId);
	}
};
