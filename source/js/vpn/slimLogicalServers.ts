import type {Logical} from './Logical';
import type {Server} from './Server';

const slimServer = (server: Server): Server => ({
	Domain: server.Domain,
	ExitIP: server.ExitIP,
	Status: server.Status,
	...(server.Label ? {Label: server.Label} : {}),
	...(server.ServicesDown ? {ServicesDown: server.ServicesDown} : {}),
});

/**
 * Drop server properties we never read to reduce memory and storage size
 * (logicals-servers is one of the biggest items in storage).
 * Mutate the given logical.
 */
export const slimLogicalServers = <T extends Logical>(logical: T): T => {
	if (logical.Servers) {
		logical.Servers = logical.Servers.map(slimServer);
	}

	return logical;
};
