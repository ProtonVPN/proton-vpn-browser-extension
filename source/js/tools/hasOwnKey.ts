import {isObject} from './isObject';

export const hasOwnKey = <K extends string>(
	value: unknown,
	key: K,
): value is Record<K, unknown> =>
	isObject(value) && Object.prototype.hasOwnProperty.call(value, key);
