'use popup';
import type {Logical} from './Logical';
import {
	logicalServers,
	type LogicalServersCacheMetadata,
} from './logicalServers';
import {readCachedLoads} from './serverStatusCache';

export const getLatestCachedStatuses = async (
	statusId?: LogicalServersCacheMetadata['statusId'],
): Promise<Partial<Logical>[]> => {
	statusId ||= (await logicalServers.get())?.statusId;

	if (!statusId) {
		return [];
	}

	return (await readCachedLoads(statusId))?.loads ?? [];
};
