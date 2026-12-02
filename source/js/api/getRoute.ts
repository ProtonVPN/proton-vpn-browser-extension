import {routes} from '../config';

const routeRegExps = Object.values(routes).reduce(
	(regExps, route) => {
		regExps[route] = new RegExp(`^${route.replace(/\{[^}]+}/g, '[^/]+')}$`);

		return regExps;
	},
	{} as Record<string, RegExp>,
);

/**
 * Identify the route (method + URL pattern) a request belongs to,
 * so throttling applies to every URL matching the same route.
 */
export const getRoute = (method: string, url: string) => {
	const upperMethod = method.toUpperCase();
	const path = url.split('?')[0] as string;

	for (const route of routes) {
		if (routeRegExps[route]!.test(path)) {
			return `${upperMethod} ${route}`;
		}
	}

	return `${upperMethod} ${path}`;
};
